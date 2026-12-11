"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { formatIftarDate, iftarDates, type IftarBooking, type RamadanSchedule } from "@/lib/ramadan";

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
  const taraweeh = schedule.taraweeh ?? [];
  const [bookings, setBookings] = useState<IftarBooking[]>([]);
  const [published, setPublished] = useState<RamadanSchedule>();
  const [cancelTarget, setCancelTarget] = useState<IftarBooking>();
  const [evening, setEvening] = useState("");
  const nights = published ? iftarDates(published) : [];
  const dates = [...new Set([...nights, ...bookings.map(booking => booking.date)])].sort();
  const spotsByDate = new Map<string, number>();
  for (const booking of bookings) {
    spotsByDate.set(booking.date, (spotsByDate.get(booking.date) ?? 0) + booking.spots);
  }
  const selected = dates.includes(evening) ? evening : "";
  const roster = selected ? bookings.filter(booking => booking.date === selected) : bookings;
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const apply = useCallback((data: Awaited<ReturnType<typeof fetchRamadanAdmin>>) => {
    setConfigured(data.configured);
    setPublished(data.schedule);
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
      setCancelTarget(undefined);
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
        <h2 className="text-2xl font-semibold">Ramadan schedule and sponsorship</h2>
        <Link className="underline" href="/ramadan">View public signup</Link>
      </div>
      {!configured && !busy && !error && <p className="mb-4">Connect the Cloudflare Ramadan reservations binding to configure and publish the signup.</p>}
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
          <div className="grid gap-3 sm:col-span-3">
            <h3 className="text-lg font-semibold">Public Taraweeh roster</h3>
            {taraweeh.map((entry, index) => (
              <div key={index} className="grid gap-2 rounded border border-slate-200 p-3 sm:grid-cols-2">
                <label>Date<input className="block w-full rounded border p-2" type="date" required value={entry.date}
                  onChange={event => setSchedule({ ...schedule, taraweeh: taraweeh.map((row, i) => i === index ? { ...row, date: event.target.value } : row) })} /></label>
                <label>Start time<input className="block w-full rounded border p-2" type="time" required value={entry.time}
                  onChange={event => setSchedule({ ...schedule, taraweeh: taraweeh.map((row, i) => i === index ? { ...row, time: event.target.value } : row) })} /></label>
                <label>Reciter(s)<input className="block w-full rounded border p-2" required maxLength={100} value={entry.reciter}
                  onChange={event => setSchedule({ ...schedule, taraweeh: taraweeh.map((row, i) => i === index ? { ...row, reciter: event.target.value } : row) })} /></label>
                <button type="button" className="self-end rounded border border-red-300 px-3 py-2 text-red-800"
                  onClick={() => setSchedule({ ...schedule, taraweeh: taraweeh.filter((_, i) => i !== index) })}>Remove evening</button>
              </div>
            ))}
            <button type="button" disabled={taraweeh.length >= 30} className="justify-self-start rounded border px-3 py-2"
              onClick={() => setSchedule({ ...schedule, taraweeh: [...taraweeh, { date: "", time: "", reciter: "" }] })}>Add Taraweeh evening</button>
          </div>
          <button className="rounded bg-teal-900 px-4 py-2 text-white disabled:opacity-60" type="submit">Save schedule</button>
        </fieldset>
      </form>
      {message && <p className="mt-4" role="status">{message}</p>}
      {error && <p className="mt-4 text-red-800" role="alert">{error}</p>}
      <h3 className="mb-3 mt-8 text-xl font-semibold">Reservations ({roster.length})</h3>
      {dates.length > 0 && (
        <label className="mb-4 grid max-w-md gap-1">Iftar evening
          <select className="rounded border border-slate-400 p-2" value={selected}
            onChange={event => setEvening(event.target.value)}>
            <option value="">All evenings</option>
            {dates.map(date => {
              const reserved = spotsByDate.get(date) ?? 0;
              const capacity = published && nights.includes(date)
                ? ` · ${Math.max(0, published.capacity - reserved)} unreserved` : "";
              return <option key={date} value={date}>{formatIftarDate(date)}, {date.slice(0, 4)} · {reserved} reserved{capacity}</option>;
            })}
          </select>
        </label>
      )}
      {cancelTarget && (
        <section className="my-4 rounded border border-red-300 bg-red-50 p-4" aria-label="Confirm cancellation">
          <p className="font-semibold">{cancelTarget.name} · {formatIftarDate(cancelTarget.date)}</p>
          <p className="mt-1 text-sm">Cancellation makes the reserved spots available again.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} className="rounded bg-red-800 px-3 py-2 text-white"
              onClick={() => void mutate(`${endpoint}?id=${cancelTarget.id}`, { method: "DELETE" }, "Evening canceled.")}>Cancel this evening</button>
            {cancelTarget.id.length > 36 && bookings.filter(booking => booking.id.slice(0, 36) === cancelTarget.id.slice(0, 36)).length > 1 && (
              <button type="button" disabled={busy} className="rounded border border-red-800 px-3 py-2 text-red-800"
                onClick={() => void mutate(`${endpoint}?id=${cancelTarget.id}&scope=batch`, { method: "DELETE" }, "All evenings in this reservation canceled.")}>Cancel all evenings in this reservation</button>
            )}
            <button type="button" disabled={busy} className="rounded border border-slate-400 px-3 py-2"
              onClick={() => setCancelTarget(undefined)}>Keep reservation</button>
          </div>
        </section>
      )}
      {roster.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[550px] text-left text-sm">
            <thead><tr className="border-b border-slate-300">
              <th scope="col">Iftar date</th><th scope="col">Sponsor</th><th scope="col">Phone / prior contact</th>
              <th scope="col">Spots</th><th scope="col">Action</th>
            </tr></thead>
            <tbody>{roster.map(booking => (
              <tr className="border-b border-slate-200" key={booking.id}>
                <td className="py-2 pr-3"><time dateTime={booking.date}>{formatIftarDate(booking.date)}, {booking.date.slice(0, 4)}</time></td>
                <td className="pr-3">{booking.name}</td>
                <td className="pr-3">{/^[+0-9(). -]+$/.test(booking.contact)
                  ? <a className="underline" href={`tel:${booking.contact.replace(/[^+0-9]/g, "")}`}>{booking.contact}</a>
                  : booking.contact}</td>
                <td className="pr-3">{booking.spots}</td>
                <td><button type="button" className="my-1 min-h-11 rounded border border-red-300 px-3 text-red-800 hover:bg-red-50" disabled={busy}
                  aria-label={`Cancel reservation for ${booking.name} on ${formatIftarDate(booking.date)}`}
                  onClick={() => setCancelTarget(booking)}>Cancel reservation</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p>{busy ? "Loading reservations…" : selected ? "No sponsors for this evening yet." : "No reservations yet."}</p>}
    </section>
  );
}
