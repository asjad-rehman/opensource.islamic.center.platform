"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Check, CalendarDays } from "lucide-react";
import { formatIftarDate } from "@/lib/ramadan";
import styles from "./ramadan.module.css";

type Availability = { date: string; remaining: number };

export default function Signup({ initialDates }: { initialDates: Availability[] | null }) {
  const [dates, setDates] = useState(initialDates ?? []);
  const [selected, setSelected] = useState<string[]>([]);
  const [spots, setSpots] = useState(1);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<{ dates: string[]; spots: number }>();
  const request = useRef<{ id: string; signature: string } | null>(null);
  const sending = useRef(false);
  const openDates = dates.filter(day => day.remaining > 0).map(day => day.date);
  const available = selected.length ? Math.min(...dates.filter(day => selected.includes(day.date)).map(day => day.remaining)) : 0;
  const allSelected = openDates.length === selected.length;
  function select(next: string[]) {
    setSelected(next);
    setSpots(1);
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || !selected.length || spots > available) return;
    const fields = new FormData(event.currentTarget);
    const details = { dates: [...selected].sort(), spots, name: fields.get("name"), contact: fields.get("contact") };
    const signature = JSON.stringify(details);
    if (request.current?.signature !== signature) {
      request.current = { id: crypto.randomUUID(), signature };
    }
    sending.current = true;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/ramadan", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...details, id: request.current.id }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (Array.isArray(data.dates)) {
          setDates(data.dates);
          setSelected([]);
          setSpots(1);
        }
        setError(data.error);
        return;
      }
      setDates(previous => previous.map(day => selected.includes(day.date)
        ? { ...day, remaining: Math.max(0, day.remaining - spots) } : day));
      setReceipt({ dates: details.dates, spots });
    } catch {
      setError("We couldn't confirm the reservation. Please retry with the same details.");
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  return (
    <section className={styles.booking} aria-labelledby="iftar-signup">
      <div>
        <div className={styles.eyebrow}><CalendarDays size={18} aria-hidden /> Iftar calendar</div>
        <h2 id="iftar-signup">Choose your evenings</h2>
        {dates.length > 0 ? (
          <>
          {openDates.length > 0 && <button className={styles.selectAll} type="button" disabled={pending || Boolean(receipt)}
            onClick={() => select(allSelected ? [] : openDates)}>
            {allSelected ? "Clear selection" : "Select all available evenings"}
          </button>}
          <div className={styles.calendar} role="group" aria-label="Iftar dates">
            {dates.map(day => (
              <button key={day.date} type="button" aria-pressed={selected.includes(day.date)}
                disabled={!day.remaining || pending || Boolean(receipt)}
                onClick={() => select(selected.includes(day.date) ? selected.filter(date => date !== day.date) : [...selected, day.date])}>
                <strong>{formatIftarDate(day.date)}</strong>
                <span>{day.remaining ? `${day.remaining} ${day.remaining === 1 ? "spot" : "spots"} left` : "Fully booked"}</span>
              </button>
            ))}
          </div>
          </>
        ) : (
          <p>{initialDates === null ? "Availability is temporarily unavailable." : "There are no upcoming dates open for sponsorship right now."} <Link href="/contact">Contact ICH</Link> for details.</p>
        )}
      </div>
      {(dates.length > 0 || receipt || error) && <div className={styles.card}>
        {receipt ? (
          <div role="status">
            <Check size={30} aria-hidden />
            <h3>Thank you for sponsoring.</h3>
            <p>{receipt.spots} {receipt.spots === 1 ? "spot reserved" : "spots reserved"} per evening across {receipt.dates.length} {receipt.dates.length === 1 ? "evening" : "evenings"}. ICH will use the contact details you provided to coordinate the meal.</p>
            <p>{receipt.dates.map(formatIftarDate).join(" · ")}</p>
            <button className={styles.secondary} type="button" onClick={() => {
              request.current = null;
              setReceipt(undefined);
              setSelected([]);
              setSpots(1);
            }}>Book another evening</button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <h3>Your sponsorship</h3>
            <p>{selected.length ? `${selected.length} ${selected.length === 1 ? "evening" : "evenings"} selected` : "Select at least one evening."}</p>
            {selected.length > 0 && <p className={styles.summary}>
              {selected.slice().sort().map(formatIftarDate).join(" · ")}<br />
              <strong>{spots * selected.length} total {spots * selected.length === 1 ? "spot" : "spots"}</strong>
            </p>}
            <fieldset disabled={pending || !available}>
              <label>Spots per evening
                <select value={spots} onChange={event => setSpots(Number(event.target.value))}>
                  {Array.from({ length: Math.max(1, available) }, (_, index) => index + 1)
                    .map(count => <option key={count} value={count}>{count}</option>)}
                </select>
              </label>
              <label>Full name<input name="name" autoComplete="name" maxLength={100} required /></label>
              <label>Phone number<input name="contact" type="tel" autoComplete="tel" maxLength={32} placeholder="(601) 555-0123" required /></label>
              <small>ICH staff will use your phone number to coordinate the meal.</small>
              <button className={styles.submit} type="submit">{pending ? "Reserving…" : "Reserve sponsorship"} <ArrowRight size={18} aria-hidden /></button>
            </fieldset>
            {error && <p className={styles.error} role="alert">{error}</p>}
          </form>
        )}
      </div>}
    </section>
  );
}
