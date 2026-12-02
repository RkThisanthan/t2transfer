// Rates (spec P1-RAT-01 … 05): route prices per passenger tier, plus a price lookup used for bookings.
import { and, asc, count, eq, inArray, or, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import { z } from "zod";
import { diff, writeAudit, type Actor } from "@/server/audit";
import { db } from "@/server/db/client";
import { locations, ratePrices, rates, RATE_TIERS, RATE_TRIP_TYPES, type Rate } from "@/server/db/schema";

export type Tier = (typeof RATE_TIERS)[number];
export type TripType = (typeof RATE_TRIP_TYPES)[number];
export const TIER_LABEL = (t: number) => (t === 3 ? "1to3" : `${t}P`);
export const TRIP_TYPE_LABELS: Record<TripType, string> = { one_way: "One way", round_trip: "Round trip" };

// ---------------------------------------------------------------------------
// Validation

const money = z.coerce.number({ error: "Enter an amount" }).min(0, "Cannot be negative").max(100000).multipleOf(0.01, "At most 2 decimals");

export const rateInput = z
  .object({
    pickupLocationId: z.coerce.number({ error: "Choose a pickup location" }).int().positive("Choose a pickup location"),
    dropLocationId: z.coerce.number({ error: "Choose a drop location" }).int().positive("Choose a drop location"),
    tripType: z.enum(RATE_TRIP_TYPES, { error: "Choose one way or round trip" }),
    businessSurcharge: money.default(0),
    /** tier → price; a missing or empty tier means "not offered" */
    prices: z.record(z.string(), money),
  })
  .refine((r) => r.pickupLocationId !== r.dropLocationId, { path: ["dropLocationId"], message: "Drop location must differ from pickup" })
  .refine((r) => Object.values(r.prices).some((p) => p > 0), { path: ["prices"], message: "Enter a price for at least one passenger tier" });
export type RateInput = z.infer<typeof rateInput>;

export class RateError extends Error {
  constructor(public field: string, message: string) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Read

export type RateRow = Rate & {
  pickupName: string;
  dropName: string;
  prices: Partial<Record<Tier, number>>;
};

export type RateFilters = { pickupId?: number; dropId?: number; tripType?: TripType; page?: number };
export const RATE_PAGE_SIZE = 20;

const pickupLoc = alias(locations, "pickup_loc");
const dropLoc = alias(locations, "drop_loc");

async function attachPrices<T extends Rate>(list: T[]): Promise<Array<T & { prices: Partial<Record<Tier, number>> }>> {
  const priceRows = list.length ? await db.select().from(ratePrices).where(inArray(ratePrices.rateId, list.map((r) => r.id))) : [];
  return list.map((r) => ({
    ...r,
    prices: Object.fromEntries(priceRows.filter((p) => p.rateId === r.id).map((p) => [p.paxMax, Number(p.price)])) as Partial<Record<Tier, number>>,
  }));
}

/** P1-RAT-03: list with search by pickup and/or drop, newest routes grouped by pickup name. */
export async function listRates(filters: RateFilters) {
  const where: SQL[] = [];
  if (filters.pickupId) where.push(eq(rates.pickupLocationId, filters.pickupId));
  if (filters.dropId) where.push(eq(rates.dropLocationId, filters.dropId));
  if (filters.tripType) where.push(eq(rates.tripType, filters.tripType));
  const condition = where.length ? and(...where) : undefined;

  const [{ total }] = await db.select({ total: count() }).from(rates).where(condition);
  const pageCount = Math.max(1, Math.ceil(total / RATE_PAGE_SIZE));
  const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);

  const rows = await db
    .select({ rate: rates, pickupName: pickupLoc.name, dropName: dropLoc.name })
    .from(rates)
    .innerJoin(pickupLoc, eq(pickupLoc.id, rates.pickupLocationId))
    .innerJoin(dropLoc, eq(dropLoc.id, rates.dropLocationId))
    .where(condition)
    .orderBy(asc(pickupLoc.name), asc(dropLoc.name), asc(rates.tripType))
    .limit(RATE_PAGE_SIZE)
    .offset((page - 1) * RATE_PAGE_SIZE);

  const items = await attachPrices(rows.map((r) => ({ ...r.rate, pickupName: r.pickupName, dropName: r.dropName })));
  return { items: items as RateRow[], total, page, pageCount };
}

export async function getRate(id: number): Promise<RateRow | null> {
  const [row] = await db
    .select({ rate: rates, pickupName: pickupLoc.name, dropName: dropLoc.name })
    .from(rates)
    .innerJoin(pickupLoc, eq(pickupLoc.id, rates.pickupLocationId))
    .innerJoin(dropLoc, eq(dropLoc.id, rates.dropLocationId))
    .where(eq(rates.id, id))
    .limit(1);
  if (!row) return null;
  const [withPrices] = await attachPrices([{ ...row.rate, pickupName: row.pickupName, dropName: row.dropName }]);
  return withPrices as RateRow;
}

// ---------------------------------------------------------------------------
// Write

function priceRows(rateId: number, prices: Record<string, number>) {
  return RATE_TIERS.map((tier) => ({ rateId, paxMax: tier, price: prices[String(tier)] ?? 0 })).filter((p) => p.price > 0);
}

const pricesForAudit = (prices: Record<string, number>) =>
  Object.fromEntries(RATE_TIERS.filter((t) => (prices[String(t)] ?? 0) > 0).map((t) => [TIER_LABEL(t), prices[String(t)]]));

async function assertUniqueRoute(input: RateInput, exceptId?: number) {
  const [dup] = await db
    .select({ id: rates.id })
    .from(rates)
    .where(and(eq(rates.pickupLocationId, input.pickupLocationId), eq(rates.dropLocationId, input.dropLocationId), eq(rates.tripType, input.tripType)))
    .limit(1);
  if (dup && dup.id !== exceptId) throw new RateError("_", "A rate for this route and trip type already exists. Edit that one instead.");
}

export async function createRate(input: RateInput, actor: Actor): Promise<number> {
  await assertUniqueRoute(input);
  return db.transaction(async (tx) => {
    const { prices, ...route } = input;
    const [res] = await tx.insert(rates).values(route);
    const rows = priceRows(res.insertId, prices);
    if (rows.length) await tx.insert(ratePrices).values(rows);
    await writeAudit(tx, actor, { action: "create", type: "rate", id: res.insertId, new: { ...route, prices: pricesForAudit(prices) } });
    return res.insertId;
  });
}

export async function updateRate(id: number, input: RateInput, actor: Actor): Promise<boolean> {
  const before = await getRate(id);
  if (!before) return false;
  await assertUniqueRoute(input, id);
  await db.transaction(async (tx) => {
    const { prices, ...route } = input;
    await tx.update(rates).set(route).where(eq(rates.id, id));
    await tx.delete(ratePrices).where(eq(ratePrices.rateId, id));
    const rows = priceRows(id, prices);
    if (rows.length) await tx.insert(ratePrices).values(rows);

    const beforePrices = Object.fromEntries(Object.entries(before.prices).map(([k, v]) => [k, v as number]));
    const changes = diff(
      { ...before, businessSurcharge: Number(before.businessSurcharge), prices: pricesForAudit(beforePrices) },
      { ...route, prices: pricesForAudit(prices) },
    );
    if (Object.keys(changes.new).length) await writeAudit(tx, actor, { action: "update", type: "rate", id, old: changes.old, new: changes.new });
  });
  return true;
}

export async function deleteRate(id: number, actor: Actor): Promise<void> {
  const before = await getRate(id);
  if (!before) return;
  await db.transaction(async (tx) => {
    await tx.delete(rates).where(eq(rates.id, id)); // prices are removed by the foreign key cascade
    await writeAudit(tx, actor, {
      action: "delete",
      type: "rate",
      id,
      old: { pickup: before.pickupName, drop: before.dropName, tripType: before.tripType, businessSurcharge: Number(before.businessSurcharge) },
    });
  });
}

// ---------------------------------------------------------------------------
// Price lookup (P1-RAT-05)

export type Quote = {
  rateId: number;
  tripType: TripType;
  tier: Tier;
  price: number; // base price for the passenger tier
  businessSurcharge: number;
  /** The rate is stored for the opposite direction (legacy routes are mostly stored one way). */
  reversed: boolean;
};

/** 1–3 passengers share one price; above that each count has its own price; more than 24 is not priced. */
export function tierFor(passengers: number): Tier | null {
  if (passengers < 1 || passengers > 24) return null;
  return (passengers <= 3 ? 3 : passengers) as Tier;
}

/**
 * Finds the price for a route. Tries the exact direction first, then the reverse
 * (most legacy rates exist only as airport → place). Returns null when not offered.
 */
export async function findQuote(pickupId: number, dropId: number, passengers: number, tripType: TripType): Promise<Quote | null> {
  const tier = tierFor(passengers);
  if (!tier) return null;
  const candidates = await db
    .select({ id: rates.id, pickup: rates.pickupLocationId, businessSurcharge: rates.businessSurcharge, price: ratePrices.price })
    .from(rates)
    .innerJoin(ratePrices, and(eq(ratePrices.rateId, rates.id), eq(ratePrices.paxMax, tier)))
    .where(
      and(
        eq(rates.tripType, tripType),
        or(
          and(eq(rates.pickupLocationId, pickupId), eq(rates.dropLocationId, dropId)),
          and(eq(rates.pickupLocationId, dropId), eq(rates.dropLocationId, pickupId)),
        ),
      ),
    );
  const best = candidates.find((c) => c.pickup === pickupId) ?? candidates[0];
  if (!best) return null;
  return {
    rateId: best.id,
    tripType,
    tier,
    price: Number(best.price),
    businessSurcharge: Number(best.businessSurcharge),
    reversed: best.pickup !== pickupId,
  };
}
