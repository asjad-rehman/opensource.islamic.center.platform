export interface TaraweehEntry {
  date: string;
  reciter: string;
  time: string;
}

export interface RamadanSchedule {
  start: string;
  nights: number;
  capacity: number;
  open: boolean;
  taraweeh?: TaraweehEntry[];
}

export interface IftarBooking {
  id: string;
  date: string;
  spots: number;
  name: string;
  contact: string;
}

export function iftarDates(schedule: RamadanSchedule) {
  const start = Date.parse(schedule.start + "T00:00:00Z");
  return Array.from({ length: schedule.nights }, (_, index) =>
    new Date(start + index * 86_400_000).toISOString().slice(0, 10),
  );
}

export function formatIftarDate(date: string) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short", month: "short", day: "numeric", timeZone: "UTC",
  }).format(new Date(date + "T00:00:00Z"));
}

export function validDate(date: unknown): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const timestamp = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === date;
}

export function validSpots(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 30;
}
