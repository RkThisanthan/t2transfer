"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/server/auth/guard";
import { can, requirePermission } from "@/server/auth/permissions";
import { getRequestMeta } from "@/server/auth/request-meta";
import { priceBooking } from "@/server/rates/pricing";
import { adminReservationSchema, LEGS_FOR_TRIP, pastTimeErrors } from "@/server/reservations/input";
import {
  createReservation,
  getReservation,
  restoreReservation,
  softDeleteReservation,
  updateReservation,
} from "@/server/reservations/service";

export type ReservationFormState = {
  errors?: Record<string, string>;
  formError?: string;
  values?: Record<string, string>;
};

/** Turns flat form fields ("arrival.pickupAt") into the nested object the schema expects. */
function formToObject(formData: FormData) {
  const out: Record<string, unknown> = {};
  const values: Record<string, string> = {};
  for (const [key, raw] of formData.entries()) {
    if (key.startsWith("$")) continue; // React's internal action fields
    const value = typeof raw === "string" ? raw : "";
    values[key] = value;
    const [head, tail] = key.split(".");
    if (tail) {
      const leg = (out[head] ??= {}) as Record<string, unknown>;
      if (value !== "") leg[tail] = value;
    } else if (value !== "") {
      out[head] = value;
    }
  }
  return { out, values };
}

function errorMap(error: z.ZodError): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    map[key] ??= issue.message;
  }
  return map;
}

async function actor(userId: number) {
  return { userId, apiClientId: null, meta: await getRequestMeta() };
}

export async function createReservationAction(_prev: ReservationFormState, formData: FormData): Promise<ReservationFormState> {
  const user = await requirePermission("reservations.create");
  const { out, values } = formToObject(formData);
  const parsed = adminReservationSchema.safeParse(out);
  if (!parsed.success) return { errors: errorMap(parsed.error), values, formError: "Check the highlighted fields." };
  const past = pastTimeErrors(parsed.data);
  if (Object.keys(past).length) return { errors: past, values, formError: "Journey times must be in the future." };

  const { id } = await createReservation(parsed.data, await actor(user.id));
  revalidatePath("/reservations");
  redirect(`/reservations/${id}?created=1`);
}

export async function updateReservationAction(id: number, _prev: ReservationFormState, formData: FormData): Promise<ReservationFormState> {
  const user = await requirePermission("reservations.edit");
  const { out, values } = formToObject(formData);
  const parsed = adminReservationSchema.safeParse(out);
  if (!parsed.success) return { errors: errorMap(parsed.error), values, formError: "Check the highlighted fields." };
  // Times already saved may stay in the past; only new or changed times must be in the future.
  const saved = await getReservation(id);
  const previous = Object.fromEntries((saved?.legs ?? []).flatMap((l) => [[`${l.kind}.pickupAt`, l.pickupAt], [`${l.kind}.flightAt`, l.flightAt]]));
  const past = pastTimeErrors(parsed.data, previous);
  if (Object.keys(past).length) return { errors: past, values, formError: "Journey times must be in the future." };

  const ok = await updateReservation(id, parsed.data, await actor(user.id));
  if (!ok) return { values, formError: "This reservation no longer exists or was deleted." };
  revalidatePath("/reservations");
  redirect(`/reservations/${id}?saved=1`);
}

export async function deleteReservationAction(id: number) {
  const user = await requirePermission("reservations.delete");
  await softDeleteReservation(id, await actor(user.id));
  revalidatePath("/reservations");
  redirect("/reservations?deletedOk=1");
}

export async function restoreReservationAction(id: number) {
  const user = await requirePermission("reservations.delete");
  await restoreReservation(id, await actor(user.id));
  revalidatePath("/reservations");
  redirect(`/reservations/${id}?restored=1`);
}

export type RateQuoteResult = {
  ok: boolean;
  /** Transfer rates per leg ("arrival", "departure", "single"); missing legs could not be priced. */
  legRates: Record<string, number>;
  upgradeCost: number;
  /** Night charge per leg; 0 when the transfer is outside the night window or has no time yet. */
  nightCharges: Record<string, number>;
  messages: string[];
};

const quoteLeg = z.object({
  pickupLocationId: z.coerce.number().int().nonnegative().nullable(),
  dropLocationId: z.coerce.number().int().nonnegative().nullable(),
  pickupAt: z.string().nullable(),
  flightAt: z.string().nullable(),
});
const quoteRequest = z.object({
  tripType: z.enum(["arrival", "departure", "arrival_departure", "single"]),
  adults: z.coerce.number().int().min(0).max(99),
  children: z.coerce.number().int().min(0).max(99),
  babies: z.coerce.number().int().min(0).max(99),
  vehicleClass: z.enum(["economy", "business"]),
  legs: z.partialRecord(z.enum(["arrival", "departure", "single"]), quoteLeg),
});

/** "Calculate from rates" in the reservation form (P1-RAT-05). Same rules as the Booking API; saves nothing. */
export async function quoteReservationAction(request: z.input<typeof quoteRequest>): Promise<RateQuoteResult> {
  const user = await requireUser();
  if (!(await can(user, "reservations.create")) && !(await can(user, "reservations.edit"))) redirect("/forbidden");

  const parsed = quoteRequest.safeParse(request);
  if (!parsed.success) return { ok: false, legRates: {}, upgradeCost: 0, nightCharges: {}, messages: ["Check the trip type, passengers and vehicle."] };
  const q = parsed.data;
  if (q.adults + q.children + q.babies < 1) return { ok: false, legRates: {}, upgradeCost: 0, nightCharges: {}, messages: ["Enter the number of passengers first."] };

  const legs = Object.fromEntries(LEGS_FOR_TRIP[q.tripType].map((k) => [k, q.legs[k] ?? { pickupLocationId: null, dropLocationId: null, pickupAt: null, flightAt: null }]));
  const pricing = await priceBooking({ ...q, legs });
  const nightCharges = Object.fromEntries(LEGS_FOR_TRIP[q.tripType].map((k) => [k, pricing.nightCharges[k] ?? 0]));
  return { ok: pricing.complete, legRates: pricing.legRates as Record<string, number>, upgradeCost: pricing.upgradeCost, nightCharges, messages: pricing.missing };
}
