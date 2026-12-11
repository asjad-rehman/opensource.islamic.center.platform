import { getCloudflareContext, type CloudflareContext } from "@opennextjs/cloudflare";
import type { DurableObjectNamespace } from "@cloudflare/workers-types";
import { masjid } from "@/config/masjid";
import { todayISOInTZ } from "@/lib/time";
import type { IftarBooking, RamadanSchedule } from "@/lib/ramadan";
import type { RamadanReservations } from "../../cloudflare/ramadan-reservations";

function reservationStore() {
  let context: CloudflareContext;
  try {
    context = getCloudflareContext();
  } catch {
    // Plain Next.js can run without Cloudflare, with signup closed.
    return;
  }
  const env = context.env as CloudflareEnv & {
    RAMADAN_RESERVATIONS?: DurableObjectNamespace<RamadanReservations>;
  };
  return env.RAMADAN_RESERVATIONS?.getByName("iftar");
}

function requireStore() {
  const store = reservationStore();
  if (!store) throw new Error("Ramadan storage is not configured.");
  return store;
}

const todayAtICH = () => todayISOInTZ(masjid.timezone);

export async function getRamadanAdmin() {
  const store = reservationStore();
  return store ? store.getAdmin() : { configured: false, bookings: [] };
}

export async function getPublicRamadan() {
  return (await reservationStore()?.getPublic(todayAtICH())) ?? { dates: [], taraweeh: [] };
}

export async function getIftarAvailability() {
  return (await reservationStore()?.getAvailability(todayAtICH())) ?? [];
}

export const reserveIftar = (booking: IftarBooking, dates: string[]) => requireStore().reserve(booking, todayAtICH(), dates);
export const cancelIftar = (id: string, allEvenings = false) => requireStore().cancel(id, allEvenings);
export const saveRamadanSchedule = (schedule: RamadanSchedule) => requireStore().setSchedule(schedule, todayAtICH());
