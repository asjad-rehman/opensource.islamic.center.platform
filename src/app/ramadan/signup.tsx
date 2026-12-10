"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Check, CalendarDays } from "lucide-react";
import { formatIftarDate } from "@/lib/ramadan";
import styles from "./ramadan.module.css";

type Availability = { date: string; remaining: number };

export default function Signup({ initialDates }: { initialDates: Availability[] | null }) {
  const [dates, setDates] = useState(initialDates ?? []);
  const [date, setDate] = useState("");
  const [spots, setSpots] = useState(1);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<{ date: string; spots: number }>();
  const request = useRef<{ id: string; signature: string } | null>(null);
  const sending = useRef(false);
  const available = dates.find(day => day.date === date)?.remaining ?? 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current || spots > available) return;
    const fields = new FormData(event.currentTarget);
    const details = { date, spots, name: fields.get("name"), contact: fields.get("contact") };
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
          setDate("");
          setSpots(1);
        }
        setError(data.error);
        return;
      }
      setDates(previous => previous.map(day => day.date === date
        ? { ...day, remaining: Math.max(0, day.remaining - spots) } : day));
      setReceipt({ date, spots });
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
        <h2 id="iftar-signup">Choose an evening</h2>
        {dates.length > 0 ? (
          <div className={styles.calendar} role="group" aria-label="Iftar dates">
            {dates.map(day => (
              <button key={day.date} type="button" aria-pressed={date === day.date}
                disabled={!day.remaining || pending || Boolean(receipt)}
                onClick={() => { setDate(day.date); setSpots(1); setError(""); }}>
                <strong>{formatIftarDate(day.date)}</strong>
                <span>{day.remaining ? `${day.remaining} ${day.remaining === 1 ? "spot" : "spots"} left` : "Fully booked"}</span>
              </button>
            ))}
          </div>
        ) : (
          <p>{initialDates === null ? "Availability is temporarily unavailable." : "There are no upcoming dates open for sponsorship right now."} <Link href="/contact">Contact ICH</Link> for details.</p>
        )}
      </div>
      <div className={styles.card}>
        {receipt ? (
          <div role="status">
            <Check size={30} aria-hidden />
            <h3>Thank you for sponsoring.</h3>
            <p>{receipt.spots} {receipt.spots === 1 ? "spot reserved" : "spots reserved"} for {formatIftarDate(receipt.date)}. ICH will use the contact details you provided to coordinate the meal.</p>
            <button className={styles.secondary} type="button" onClick={() => {
              request.current = null;
              setReceipt(undefined);
              setDate("");
              setSpots(1);
            }}>Book another evening</button>
          </div>
        ) : (
          <form onSubmit={submit}>
            <h3>Your sponsorship</h3>
            <p>{date ? formatIftarDate(date) : "Select a date to see available spots."}</p>
            <fieldset disabled={pending || !available}>
              <label>Sponsorship spots
                <select value={spots} onChange={event => setSpots(Number(event.target.value))}>
                  {Array.from({ length: Math.max(1, available) }, (_, index) => index + 1)
                    .map(count => <option key={count} value={count}>{count}</option>)}
                </select>
              </label>
              <label>Full name<input name="name" autoComplete="name" maxLength={100} required /></label>
              <label>Email or phone<input name="contact" maxLength={160} required /></label>
              <small>Only ICH staff can see your contact details. Staff will reach out to coordinate the meal.</small>
              <button className={styles.submit} type="submit">{pending ? "Reserving…" : "Reserve sponsorship"} <ArrowRight size={18} aria-hidden /></button>
            </fieldset>
            {error && <p className={styles.error} role="alert">{error}</p>}
          </form>
        )}
      </div>
    </section>
  );
}
