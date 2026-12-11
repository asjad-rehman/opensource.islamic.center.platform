import { DurableObject } from "cloudflare:workers";
import { iftarDates, type IftarBooking, type RamadanSchedule } from "../src/lib/ramadan";

type State = {
  schedule?: RamadanSchedule;
  batches?: Record<string, string>;
  bookings: Record<string, IftarBooking | false>;
};

export class RamadanReservations extends DurableObject {
  private read(): State {
    return this.ctx.storage.kv.get<State>("reservations") ?? { bookings: {} };
  }

  getAdmin() {
    const { schedule, bookings } = this.read();
    return {
      configured: true,
      schedule,
      bookings: Object.values(bookings).filter((booking): booking is IftarBooking => Boolean(booking))
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  getPublic(today: string) {
    const { schedule, bookings } = this.read();
    const taraweeh = (schedule?.taraweeh ?? []).filter(entry => entry.date >= today);
    if (!schedule?.open) return { taraweeh, dates: [] };
    const counts = new Map<string, number>();
    for (const booking of Object.values(bookings)) {
      if (booking) counts.set(booking.date, (counts.get(booking.date) ?? 0) + booking.spots);
    }
    const dates = iftarDates(schedule).filter(date => date >= today).map(date => ({
      date, remaining: schedule.capacity - (counts.get(date) ?? 0),
    }));
    return { taraweeh, dates };
  }

  getAvailability(today: string) {
    return this.getPublic(today).dates;
  }

  reserve(booking: IftarBooking, today: string, dates: string[] = [booking.date]) {
    return this.ctx.storage.transactionSync(() => {
      const state = this.read();
      const dateKey = [...dates].sort().join(",");
      const previousBatch = state.batches?.[booking.id];
      if ((previousBatch && previousBatch !== dateKey) ||
          (dates.length > 1 && state.bookings[booking.id] !== undefined)) return "conflict";
      const reservations = dates.map(date => ({
        ...booking, date, id: dates.length === 1 ? booking.id : `${booking.id}-${date}`,
      }));
      const existing = reservations.map(item => state.bookings[item.id]);
      if (existing.some(item => item !== undefined)) {
        return existing.every((item, index) => item && item.date === reservations[index].date &&
          item.spots === booking.spots && item.name === booking.name && item.contact === booking.contact)
          ? "ok" : "conflict";
      }
      const { schedule } = state;
      if (!schedule?.open || dates.some(date => date < today || !iftarDates(schedule).includes(date))) return "closed";

      const used = new Map<string, number>();
      for (const existing of Object.values(state.bookings)) {
        if (existing) used.set(existing.date, (used.get(existing.date) ?? 0) + existing.spots);
      }
      if (dates.some(date => (used.get(date) ?? 0) + booking.spots > schedule.capacity)) return "full";

      if (dates.length > 1) (state.batches ??= {})[booking.id] = dateKey;
      for (const item of reservations) state.bookings[item.id] = item;
      this.ctx.storage.kv.put("reservations", state);
      return "ok";
    });
  }

  cancel(id: string, allEvenings = false) {
    return this.ctx.storage.transactionSync(() => {
      const state = this.read();
      if (state.bookings[id] === undefined) return "missing";
      const batch = id.slice(0, 36);
      const batchDates = allEvenings ? state.batches?.[batch] : undefined;
      const ids = batchDates ? batchDates.split(",").map(date => `${batch}-${date}`) : [id];
      // Keep the ID to prevent a retry from recreating a canceled reservation.
      for (const reservationId of ids) state.bookings[reservationId] = false;
      this.ctx.storage.kv.put("reservations", state);
      return "ok";
    });
  }

  setSchedule(schedule: RamadanSchedule, today: string) {
    return this.ctx.storage.transactionSync(() => {
      const state = this.read();
      const allowed = new Set(iftarDates(schedule));
      const used = new Map<string, number>();
      for (const booking of Object.values(state.bookings)) {
        if (!booking || booking.date < today) continue;
        const count = (used.get(booking.date) ?? 0) + booking.spots;
        if (!allowed.has(booking.date) || count > schedule.capacity) return "conflict";
        used.set(booking.date, count);
      }
      state.schedule = { ...schedule, taraweeh: schedule.taraweeh ?? state.schedule?.taraweeh };
      this.ctx.storage.kv.put("reservations", state);
      return "ok";
    });
  }
}
