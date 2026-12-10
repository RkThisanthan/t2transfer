import type { NextRequest } from "next/server";
import { z } from "zod";
import { guardApi, json } from "@/server/api/http";
import { priceBooking } from "@/server/rates/pricing";
import { LEGS_FOR_TRIP } from "@/server/reservations/input";
import { TRIP_TYPES, VEHICLE_CLASSES } from "@/server/db/schema";

// Times are optional Paris wall-clock times ("2026-12-05T22:30"); with them the night charge is included.
const localTime = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?$/, "Use date and time, e.g. 2026-12-05T22:30");
const leg = z.object({
  pickupLocationId: z.coerce.number().int().positive(),
  dropLocationId: z.coerce.number().int().positive(),
  pickupAt: localTime.optional(),
  flightAt: localTime.optional(),
});
const quoteSchema = z.object({
  tripType: z.enum(TRIP_TYPES, { error: `Trip type must be one of: ${TRIP_TYPES.join(", ")}` }),
  adults: z.coerce.number().int().min(1, "At least 1 adult").max(60),
  children: z.coerce.number().int().min(0).max(60).default(0),
  babies: z.coerce.number().int().min(0).max(60).default(0),
  vehicleClass: z.enum(VEHICLE_CLASSES).default("economy"),
  arrival: leg.optional(),
  departure: leg.optional(),
  single: leg.optional(),
});

// POST /api/public/v1/quote — price for a route before booking (spec Section 6.1, P1-RAT-05).
// Uses exactly the same calculation as POST /bookings, so the quote matches the booked total.
export async function POST(req: NextRequest) {
  const client = await guardApi(req);
  if (client instanceof Response) return client;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "invalid_json", message: "The request body must be JSON." });
  }
  const parsed = quoteSchema.safeParse(body);
  if (!parsed.success) {
    const errors: Record<string, string[]> = {};
    for (const i of parsed.error.issues) (errors[i.path.map(String).join(".") || "_"] ??= []).push(i.message);
    return json(422, { error: "validation_failed", errors });
  }
  const q = parsed.data;
  const legs = Object.fromEntries(LEGS_FOR_TRIP[q.tripType].map((k) => [k, q[k]]));
  const missingLeg = LEGS_FOR_TRIP[q.tripType].find((k) => !q[k]);
  if (missingLeg) return json(422, { error: "validation_failed", errors: { [missingLeg]: [`Enter the ${missingLeg} pickup and drop location`] } });

  const pricing = await priceBooking({ ...q, legs });
  const sum = (o: Partial<Record<string, number>>) => Object.values(o).reduce<number>((s, n) => s + (n ?? 0), 0);
  const transfers = sum(pricing.legRates);
  const night = sum(pricing.nightCharges);
  return json(200, {
    available: pricing.complete,
    currency: "EUR",
    transfers: pricing.legRates,
    businessSurcharge: pricing.upgradeCost,
    nightCharges: pricing.nightCharges,
    total: Math.round((transfers + pricing.upgradeCost + night) * 100) / 100,
    messages: pricing.missing,
  });
}
