"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { formatIftarDate, type IftarBooking, type RamadanSchedule } from "@/lib/ramadan";

const emptySchedule: RamadanSchedule = { start: "", nights: 30, capacity: 3, open: false };
const endpoint = "/api/admin/ramadan";

async function fetchRamadanAdmin(): Promise<{
  configured: boolean; schedule?: RamadanSchedule; bookings: IftarBooking[];
}> {
  const response = await fetch(endpoint, { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

export default function RamadanTab() {
  const [schedule, setSchedule] = useState(emptySchedule);
  const [bookings, setBookings] = useState<IftarBooking[]>([]);
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const apply = useCallback((data: Awaited<ReturnType<typeof fetchRamadanAdmin>>) => {
    setConfigured(data.configured);
    setSchedule(data.schedule ?? emptySchedule);
    setBookings(data.bookings);
  }, []);

  useEffect(() => {
    let active = true;
    void fetchRamadanAdmin()
      .then(data => { if (active) apply(data); })
      .catch(() => { if (active) setError("Could not load Ramadan settings or reservations."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [apply]);

  async function mutate(url: string, options: RequestInit, success: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(url, options);
      const data = await response.json();
      if (!response.ok) {
        setError(data.error);
        return;
      }
      setMessage(success);
      apply(await fetchRamadanAdmin());
    } catch {
      setError("Could not refresh the dashboard. Reload before making another change.");
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void mutate(endpoint, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(schedule) }, "Ramadan schedule saved.");
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold">Ramadan iftar sponsorship</h2>
        <Link className="underline" href="/ramadan">View public signup</Link>
      </div>
      {!configured && !busy && !error && <p className="mb-4">Connect durable Redis storage to configure and publish the signup.</p>}
      <form onSubmit={save}>
        <fieldset disabled={busy || !configured} className="grid max-w-3xl gap-4 sm:grid-cols-3">
          <label className="grid gap-1">First iftar date
            <input className="rounded border border-slate-400 p-2" type="date" required value={schedule.start}
              onChange={event => setSchedule({ ...schedule, start: event.target.value })} />
          </label>
          <label className="grid gap-1">Number of nights
            <input className="rounded border border-slate-400 p-2" type="number" min={1} max={30} required value={schedule.nights || ""}
              onChange={event => setSchedule({ ...schedule, nights: Number(event.target.value) })} />
          </label>
          <label className="grid gap-1">Spots per night
            <input className="rounded border border-slate-400 p-2" type="number" min={1} max={30} required value={schedule.capacity || ""}
              onChange={event => setSchedule({ ...schedule, capacity: Number(event.target.value) })} />
          </label>
          <label className="flex items-center gap-2 sm:col-span-3">
            <input type="checkbox" checked={schedule.open}
              onChange={event => setSchedule({ ...schedule, open: event.target.checked })} />
            Accept public bookings
          </label>
          <button className="rounded bg-teal-900 px-4 py-2 text-white disabled:opacity-60" type="submit">Save schedule</button>
        </fieldset>
      </form>
      {message && <p className="mt-4" role="status">{message}</p>}
      {error && <p className="mt-4 text-red-800" role="alert">{error}</p>}
      <h3 className="mb-3 mt-8 text-xl font-semibold">Reservations ({bookings.length})</h3>
      {bookings.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[550px] text-left text-sm">
            <thead><tr className="border-b border-slate-300">
              <th scope="col">Iftar date</th><th scope="col">Sponsor</th><th scope="col">Contact</th>
              <th scope="col">Spots</th><th scope="col">Action</th>
            </tr></thead>
            <tbody>{bookings.map(booking => (
              <tr className="border-b border-slate-200" key={booking.id}>
                <td className="py-2 pr-3"><time dateTime={booking.date}>{formatIftarDate(booking.date)}, {booking.date.slice(0, 4)}</time></td>
                <td className="pr-3">{booking.name}</td>
                <td className="pr-3">{booking.contact}</td>
                <td className="pr-3">{booking.spots}</td>
                <td><button type="button" className="min-h-11 text-red-800 underline" disabled={busy}
                  aria-label={`Cancel reservation for ${booking.name} on ${formatIftarDate(booking.date)}`}
                  onClick={() => {
                    if (!window.confirm("Cancel this reservation and release its spots?")) return;
                    void mutate(`${endpoint}?id=${booking.id}`, { method: "DELETE" }, "Reservation canceled.");
                  }}>Cancel</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p>{busy ? "Loading reservations…" : "No reservations yet."}</p>}
    </section>
  );
}
