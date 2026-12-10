import React from "react";
import { Metadata } from "next";
import { getCachedEvents, getCachedJamaat } from "@/lib/cached-content";
import EventsClient, { EventItem } from "@/components/events-client";
import { parseLocalDate } from "@/lib/utils";
import { addDays, fmt12From24, todayInMasjidTZ } from "@/lib/time";
import { masjid } from "@/config/masjid";

export const metadata: Metadata = {
  title: "Events",
  description: "Upcoming events at the Islamic Center of Hattiesburg including Jumuah, Eid prayers, halaqas, and community programs.",
};

export const dynamic = "force-dynamic";

async function getEvents(): Promise<EventItem[]> {
  const [rawEvents, jamaat] = await Promise.all([getCachedEvents(), getCachedJamaat()]);
  const events: EventItem[] = rawEvents.filter(e => !(e.recurring && e.category === "jumuah"))
    .map(e => ({ ...e }));
  // "Today" in Hattiesburg, not the server's UTC clock — otherwise today's
  // events disappear at 7pm Central.
  const today = todayInMasjidTZ(new Date(), masjid.timezone);

  for (const e of events) {
    if (e.recurring) {
      const d = parseLocalDate(e.date);
      // Auto-forward past recurring events to the next upcoming week
      while (d < today) {
        d.setDate(d.getDate() + 7);
      }
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      e.date = `${yyyy}-${mm}-${dd}`;
    }
  }

  const friday = addDays(today, (5 - today.getDay() + 7) % 7);
  const date = `${friday.getFullYear()}-${String(friday.getMonth() + 1).padStart(2, "0")}-${String(friday.getDate()).padStart(2, "0")}`;
  jamaat.jummah.forEach((slot, index) => events.push({
    id: `weekly-jumuah-${index}`,
    title: `Jumuah ${index + 1}`,
    description: `Khutbah at ${fmt12From24(slot.khutbah)}. Salah at ${fmt12From24(slot.salah)}.`,
    date,
    time: slot.khutbah,
    location: masjid.name,
    category: "jumuah",
    featured: true,
    recurring: true,
  }));

  // Sort events by date
  events.sort((a, b) => parseLocalDate(a.date).getTime() - parseLocalDate(b.date).getTime());

  // Filter out non-recurring past events
  return events.filter(e => parseLocalDate(e.date) >= today || e.recurring);
}

export default async function EventsPage() {
  const events = await getEvents();
  return <EventsClient events={events} />;
}
