import { unstable_cache } from "next/cache";
import { getJamaatTimes } from "@/lib/jamaat";
import { fetchPrayerTimes } from "@/lib/prayer-times";
import { store } from "@/lib/store";

// Cache the staff-published schedule independently of the current local date.
export const getCachedJamaat = unstable_cache(() => getJamaatTimes(true), ["jamaat"], {
  revalidate: 43200,
  tags: ["ich:jamaat"],
});

export async function getCachedPrayerTimes() {
  return fetchPrayerTimes(await getCachedJamaat());
}

export const getCachedSettings = unstable_cache(() => store.getSettings(true), ["site-settings"], {
  revalidate: 43200, tags: ["ich:settings"],
});

export const getCachedBoard = unstable_cache(() => store.getBoard(true), ["board"], { revalidate: 3600, tags: ["ich:board"] });
export const getCachedPrograms = unstable_cache(() => store.getPrograms(true), ["programs"], { revalidate: 3600, tags: ["ich:programs"] });
export const getCachedImpact = unstable_cache(() => store.getImpact(true), ["impact"], { revalidate: 3600, tags: ["ich:impact"] });
export const getCachedEvents = unstable_cache(() => store.getEvents(true), ["events"], { revalidate: 43200, tags: ["ich:events"] });
