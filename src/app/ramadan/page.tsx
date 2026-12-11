import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Clock, MapPin, MoonStar, Utensils } from "lucide-react";
import { getCachedPrograms, getCachedSettings } from "@/lib/cached-content";
import { formatIftarDate } from "@/lib/ramadan";
import { getPublicRamadan } from "@/lib/ramadan-storage";
import { fmt12From24 } from "@/lib/time";
import Signup from "./signup";
import styles from "./ramadan.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ramadan at ICH",
  description: "Find Taraweeh, community iftars, and activities at the Islamic Center of Hattiesburg.",
  alternates: { canonical: "/ramadan" },
};

export default async function RamadanPage() {
  const [ramadan, programs, settings] = await Promise.all([
    getPublicRamadan().catch(() => null),
    getCachedPrograms().catch(() => []),
    getCachedSettings().catch(() => null),
  ]);
  const activities = programs.filter(program => program.active);

  return (
    <div className={styles.page}>
      <header className={styles.hero}>
        <div className={styles.heroContent}>
          <p className={styles.eyebrow}><MoonStar size={19} aria-hidden /> Islamic Center of Hattiesburg</p>
          <p className="arabic-text" lang="ar" dir="rtl">رَمَضَان مُبَارَك</p>
          <h1>Ramadan at ICH</h1>
          <p>Join us in Hattiesburg for Taraweeh, community iftars, and time together at the masjid.</p>
          <nav className={styles.heroLinks} aria-label="Ramadan page sections">
            <a href="#taraweeh">Taraweeh roster</a>
            <a href="#iftar-signup">Sponsor an iftar</a>
            <a href="#activities">Activities</a>
          </nav>
        </div>
      </header>

      <section className={styles.hub} id="taraweeh" aria-labelledby="taraweeh-heading">
        <p className={styles.eyebrow}><MoonStar size={18} aria-hidden /> Night prayers</p>
        <h2 id="taraweeh-heading">Taraweeh roster</h2>
        {ramadan?.taraweeh.length ? (
          <ul className={styles.roster}>
            {ramadan.taraweeh.map(entry => (
              <li key={entry.date}>
                <time dateTime={entry.date}>{formatIftarDate(entry.date)}</time>
                <strong>{entry.reciter}</strong>
                <time dateTime={entry.time}>{fmt12From24(entry.time)}</time>
              </li>
            ))}
          </ul>
        ) : <p>{ramadan ? "The next Taraweeh roster will appear here when ICH publishes it." : "The roster is temporarily unavailable."}</p>}
        <Link className={styles.textLink} href="/prayer-times"><Clock size={16} aria-hidden /> View daily prayer times</Link>
      </section>

      <section className={styles.hub} id="activities" aria-labelledby="activities-heading">
        <p className={styles.eyebrow}><CalendarDays size={18} aria-hidden /> At the masjid</p>
        <h2 id="activities-heading">Our activities</h2>
        <div className={styles.activityGrid}>
          <article><Utensils size={22} aria-hidden /><h3>Community iftar</h3><p>Help provide a meal by sponsoring one or more evenings.</p><a href="#iftar-signup">See sponsorship availability</a></article>
          {activities.map(program => (
            <article key={program.id}><CalendarDays size={22} aria-hidden /><h3>{program.title}</h3><p>{program.description}</p><p>{program.schedule}</p></article>
          ))}
        </div>
        <Link className={styles.textLink} href="/events">View the ICH events calendar</Link>
      </section>

      <Signup initialDates={ramadan?.dates ?? null} />

      <section className={styles.hub} aria-labelledby="visit-heading">
        <p className={styles.eyebrow}><MapPin size={18} aria-hidden /> Visit the masjid</p>
        <h2 id="visit-heading">Join us at ICH</h2>
        <p>{settings?.address || "211 N 25th Avenue, Hattiesburg, MS"}</p>
        {settings?.addressUrl && <a className={styles.textLink} href={settings.addressUrl}>Get directions</a>}
        <Link className={styles.textLink} href="/contact">Contact ICH</Link>
      </section>
    </div>
  );
}
