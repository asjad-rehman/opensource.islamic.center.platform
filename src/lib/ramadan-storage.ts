import { Redis } from "@upstash/redis";
import { masjid } from "@/config/masjid";
import { todayISOInTZ } from "@/lib/time";
import { iftarDates, type IftarBooking, type RamadanSchedule } from "@/lib/ramadan";

const url = process.env.RAMADAN_REDIS_REST_URL || process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.RAMADAN_REDIS_REST_URL
  ? process.env.RAMADAN_REDIS_REST_TOKEN
  : process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const redis = url && token ? new Redis({ url, token, cache: "no-store" }) : null;
const key = "ichattiesburg:ramadan:sponsorship:v1";

interface State {
  schedule?: RamadanSchedule;
  allowed?: Record<string, boolean>;
  bookings?: Record<string, IftarBooking | false>;
}

export const ramadanStorageConfigured = Boolean(redis);
export const todayAtICH = () => todayISOInTZ(masjid.timezone);

async function getState() {
  return (await redis?.get<State>(key)) ?? {};
}

export async function getRamadanAdmin() {
  const { schedule, bookings = {} } = await getState();
  return {
    configured: ramadanStorageConfigured,
    schedule,
    bookings: Object.values(bookings).filter((booking): booking is IftarBooking => Boolean(booking))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export async function getIftarAvailability() {
  const { schedule, bookings } = await getState();
  if (!schedule?.open) return [];
  const counts = new Map<string, number>();
  for (const booking of Object.values(bookings ?? {})) {
    if (booking) counts.set(booking.date, (counts.get(booking.date) ?? 0) + booking.spots);
  }
  const today = todayAtICH();
  return iftarDates(schedule).filter(date => date >= today).map(date => ({
    date, remaining: schedule.capacity - (counts.get(date) ?? 0),
  }));
}

// All mutations serialize in Redis. One SET commits the entire change, so a
// failed write cannot leave a reservation and its capacity out of sync.
const mutate = `
local stored = redis.call("GET", KEYS[1])
local state = stored and cjson.decode(stored) or { bookings = {} }
local command, today = ARGV[1], ARGV[2]
local value = cjson.decode(ARGV[3])
local bookings = state.bookings
if command == "book" then
  local previous = bookings[value.id]
  if previous ~= nil then
    if previous and previous.date == value.date and previous.spots == value.spots
       and previous.name == value.name and previous.contact == value.contact then return "ok" end
    return "conflict"
  end
  if not state.schedule or not state.schedule.open or not state.allowed[value.date]
     or value.date < today then return "closed" end
  local used = 0
  for _, booking in pairs(bookings) do
    if booking and booking.date == value.date then used = used + booking.spots end
  end
  if used + value.spots > state.schedule.capacity then return "full" end
  bookings[value.id] = value
elseif command == "cancel" then
  if bookings[value] == nil then return "missing" end
  bookings[value] = false
else
  local used = {}
  for _, booking in pairs(bookings) do
    if booking and booking.date >= today then
      if not value.allowed[booking.date] then return "conflict" end
      used[booking.date] = (used[booking.date] or 0) + booking.spots
      if used[booking.date] > value.schedule.capacity then return "conflict" end
    end
  end
  state.schedule, state.allowed = value.schedule, value.allowed
end
redis.call("SET", KEYS[1], cjson.encode(state))
return "ok"
`;

function update(command: "book" | "cancel" | "schedule", value: unknown) {
  if (!redis) throw new Error("Ramadan storage is not configured.");
  return redis.eval<string[], string>(mutate, [key], [command, todayAtICH(), JSON.stringify(value)]);
}

export const reserveIftar = (booking: IftarBooking) => update("book", booking);
export const cancelIftar = (id: string) => update("cancel", id);
export const saveRamadanSchedule = (schedule: RamadanSchedule) => update("schedule", {
  schedule,
  allowed: Object.fromEntries(iftarDates(schedule).map(date => [date, true])),
});
