import { NextRequest } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { validDate, validSpots } from "@/lib/ramadan";
import { getIftarAvailability, reserveIftar } from "@/lib/ramadan-storage";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const dates: unknown[] = Array.isArray(body?.dates) ? body.dates : [body?.date];
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const contact = typeof body?.contact === "string" ? body.contact.trim() : "";
  const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact);
  const phone = /^[+0-9().\s-]+$/.test(contact) && contact.replace(/\D/g, "").length >= 7;
  if (!name || name.length > 100 || contact.length > 160 || !(email || phone)
    || dates.length < 1 || dates.length > 30 || !dates.every(validDate) || new Set(dates).size !== dates.length || !validSpots(body?.spots)
    || typeof body?.id !== "string" || !/^[a-f0-9-]{36}$/.test(body.id)) {
    return Response.json({ error: "Enter a name, valid email or phone, and a date and number of spots." }, { status: 400 });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const limit = await rateLimit(`ramadan:${ip}`, 10, 600);
  if (!limit.ok) {
    return Response.json({ error: "Too many attempts. Please try again shortly." }, {
      status: 429, headers: { "Retry-After": String(limit.retryAfter) },
    });
  }

  try {
    const result = await reserveIftar({ id: body.id, date: dates[0], spots: body.spots, name, contact }, dates);
    if (result === "ok") return Response.json({ success: true }, { status: 201 });
    return Response.json({
      error: result === "full" ? "There are fewer spots available now. Please choose again."
        : "This request can no longer be booked. Please choose an available date.",
      dates: await getIftarAvailability(),
    }, { status: 409 });
  } catch {
    return Response.json({ error: "We couldn't confirm your reservation. Please retry the same request." }, { status: 503 });
  }
}
