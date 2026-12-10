import type { Metadata } from "next";
import Image from "next/image";
import { MapPin, MoonStar } from "lucide-react";
import { getIftarAvailability } from "@/lib/ramadan-storage";
import Signup from "./signup";
import styles from "./ramadan.module.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ramadan Iftar Sponsorship",
  description: "Reserve a spot to sponsor a community iftar at the Islamic Center of Hattiesburg.",
  alternates: { canonical: "/ramadan" },
};

export default async function RamadanPage() {
  const dates = await getIftarAvailability().catch(() => null);
  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <Image className={styles.photo} src="/ich.jpeg" alt="" fill sizes="100vw" preload />
        <div className={styles.heroContent}>
          <p className={styles.eyebrow}><MoonStar size={19} aria-hidden /> Ramadan at ICH</p>
          <h1>Sponsor a<br />community iftar</h1>
          <p>Help feed our Hattiesburg community this Ramadan. Share a sponsorship with others or reserve several spots on the same evening.</p>
          <p className={styles.location}><MapPin size={17} aria-hidden /> 211 N 25th Avenue, Hattiesburg</p>
        </div>
      </header>
      <Signup initialDates={dates} />
    </main>
  );
}
