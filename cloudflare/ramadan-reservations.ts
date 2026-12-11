import { DurableObject } from "cloudflare:workers";
import { iftarDates, type IftarBooking, type RamadanSchedule } from "../src/lib/ramadan";

type State = {
  schedule?: RamadanSchedule;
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

  getAvailability(today: string) {
    const { schedule, bookings } = this.read();
    if (!schedule?.open) return [];
    const counts = new Map<string, number>();
    for (const booking of Object.values(bookings)) {
      if (booking) counts.set(booking.date, (counts.get(booking.date) ?? 0) + booking.spots);
    }
    return iftarDates(schedule).filter(date => date >= today).map(date => ({
      date, remaining: schedule.capacity - (counts.get(date) ?? 0),
    }));
  }

  reserve(booking: IftarBooking, today: string) {
    return this.ctx.storage.transactionSync(() => {
      const state = this.read();
      const previous = state.bookings[booking.id];
      if (previous !== undefined) {
        return previous && previous.date === booking.date && previous.spots === booking.spots
          && previous.name === booking.name && previous.contact === booking.contact ? "ok" : "conflict";
      }
      const { schedule } = state;
      if (!schedule?.open || booking.date < today || !iftarDates(schedule).includes(booking.date)) return "closed";

      let used = 0;
      for (const existing of Object.values(state.bookings)) {
        if (existing && existing.date === booking.date) used += existing.spots;
      }
      if (used + booking.spots > schedule.capacity) return "full";

      state.bookings[booking.id] = booking;
      this.ctx.storage.kv.put("reservations", state);
      return "ok";
    });
  }

  cancel(id: string) {
    return this.ctx.storage.transactionSync(() => {
      const state = this.read();
      if (state.bookings[id] === undefined) return "missing";
      // Keep the ID to prevent a retry from recreating a canceled reservation.
      state.bookings[id] = false;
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
      state.schedule = schedule;
      this.ctx.storage.kv.put("reservations", state);
      return "ok";
    });
  }
}
