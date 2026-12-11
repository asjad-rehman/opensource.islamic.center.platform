import { NextRequest } from "next/server";
import { getAdminUser } from "@/lib/auth";
import { unauthorized } from "@/lib/admin-routes";
import { validDate, validSpots, type TaraweehEntry } from "@/lib/ramadan";
import { cancelIftar, getRamadanAdmin, saveRamadanSchedule } from "@/lib/ramadan-storage";

const unavailable = () => Response.json({ error: "Ramadan storage is unavailable." }, { status: 503 });

export async function GET(req: NextRequest) {
  if (!getAdminUser(req)) return unauthorized();
  try {
    return Response.json(await getRamadanAdmin(), { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return unavailable();
  }
}

export async function PUT(req: NextRequest) {
  if (!getAdminUser(req)) return unauthorized();
  const body = await req.json().catch(() => null);
  if (!validDate(body?.start) || !validSpots(body?.capacity) || !validSpots(body?.nights)
      || typeof body?.open !== "boolean") {
    return Response.json({ error: "Enter a valid start date, 1–30 nights, and 1–30 spots per night." }, { status: 400 });
  }
  const entries: unknown = body.taraweeh;
  let taraweeh: TaraweehEntry[] | undefined;
  if (entries !== undefined) {
    if (!Array.isArray(entries) || entries.length > 30 || !entries.every(entry =>
      validDate(entry?.date) && typeof entry.reciter === "string" &&
      entry.reciter.trim().length > 0 && entry.reciter.length <= 100 &&
      typeof entry.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(entry.time)
    ) || new Set(entries.map(entry => entry.date)).size !== entries.length) {
      return Response.json({ error: "Enter one Taraweeh listing per date with a reciter and start time." }, { status: 400 });
    }
    taraweeh = entries.map(({ date, reciter, time }) => ({ date, reciter: reciter.trim(), time }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  try {
    const result = await saveRamadanSchedule({
      start: body.start, nights: body.nights, capacity: body.capacity, open: body.open, taraweeh,
    });
    return result === "ok" ? Response.json({ success: true }) : Response.json({
      error: "The new schedule would remove a booked date or reduce capacity below existing reservations.",
    }, { status: 409 });
  } catch {
    return unavailable();
  }
}

export async function DELETE(req: NextRequest) {
  if (!getAdminUser(req)) return unauthorized();
  const id = req.nextUrl.searchParams.get("id");
  if (!id || !/^[a-f0-9-]{36}(?:-\d{4}-\d{2}-\d{2})?$/.test(id)) return Response.json({ error: "Invalid reservation." }, { status: 400 });
  try {
    return await cancelIftar(id, req.nextUrl.searchParams.get("scope") === "batch") === "ok" ? Response.json({ success: true })
      : Response.json({ error: "Reservation not found." }, { status: 404 });
  } catch {
    return unavailable();
  }
}
