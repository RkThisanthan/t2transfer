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

// ---------------------------------------------------------------------------
// Validation

const money = z.coerce.number({ error: "Enter an amount" }).min(0, "Cannot be negative").max(100000).multipleOf(0.01, "At most 2 decimals");

export const rateInput = z
  .object({
    pickupLocationId: z.coerce.number({ error: "Choose a pickup location" }).int().positive("Choose a pickup location"),
    dropLocationId: z.coerce.number({ error: "Choose a drop location" }).int().positive("Choose a drop location"),
    businessSurcharge: money.default(0),
    /** Also save the round-trip rate for this route at 2 × the one-way prices. */
    twoWay: z.boolean().default(false),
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
  /** The route also has a round-trip rate. */
  hasTwoWay: boolean;
  /** That round-trip rate (list only), shown under the one-way row. */
  twoWayRate?: { businessSurcharge: number; prices: Partial<Record<Tier, number>> } | null;
};

export type RateFilters = { pickupId?: number; dropId?: number; page?: number };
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

/** P1-RAT-03: one-way rates (the ones staff edit), searchable by pickup and/or drop, sorted by route. */
export async function listRates(filters: RateFilters) {
  const where: SQL[] = [eq(rates.tripType, "one_way")];
  if (filters.pickupId) where.push(eq(rates.pickupLocationId, filters.pickupId));
  if (filters.dropId) where.push(eq(rates.dropLocationId, filters.dropId));
  const condition = and(...where);

  const [{ total }] = await db.select({ total: count() }).from(rates).where(condition);
  const pageCount = Math.max(1, Math.ceil(total / RATE_PAGE_SIZE));
  const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);

  const rows = await db
    .select({ rate: rates, pickupName: pickupLoc.name, dropName: dropLoc.name })
    .from(rates)
    .innerJoin(pickupLoc, eq(pickupLoc.id, rates.pickupLocationId))
    .innerJoin(dropLoc, eq(dropLoc.id, rates.dropLocationId))
    .where(condition)
    .orderBy(asc(pickupLoc.name), asc(dropLoc.name))
    .limit(RATE_PAGE_SIZE)
    .offset((page - 1) * RATE_PAGE_SIZE);

  const pickups = [...new Set(rows.map((r) => r.rate.pickupLocationId))];
  const returns = pickups.length
    ? await attachPrices(await db.select().from(rates).where(and(eq(rates.tripType, "round_trip"), inArray(rates.pickupLocationId, pickups))))
    : [];
  const returnByRoute = new Map(returns.map((r) => [`${r.pickupLocationId}-${r.dropLocationId}`, r]));
  const items = await attachPrices(
    rows.map((r) => {
      const back = returnByRoute.get(`${r.rate.pickupLocationId}-${r.rate.dropLocationId}`);
      return {
        ...r.rate,
        pickupName: r.pickupName,
        dropName: r.dropName,
        hasTwoWay: Boolean(back),
        twoWayRate: back ? { businessSurcharge: Number(back.businessSurcharge), prices: back.prices } : null,
      };
    }),
  );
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
  const hasTwoWay = (await findRateId(row.rate, "round_trip")) !== null;
  const [withPrices] = await attachPrices([{ ...row.rate, pickupName: row.pickupName, dropName: row.dropName, hasTwoWay }]);
  return withPrices as RateRow;
}

// ---------------------------------------------------------------------------
// Write
// Staff only enter one-way prices. With "Two way" ticked, the round-trip rate for the same route is saved
// automatically at double the prices and Business surcharge; unticked, the route's round-trip rate is removed.

function priceRows(rateId: number, prices: Record<string, number>, factor = 1) {
  return RATE_TIERS.map((tier) => ({ rateId, paxMax: tier, price: Math.round((prices[String(tier)] ?? 0) * factor * 100) / 100 })).filter((p) => p.price > 0);
}

const pricesForAudit = (prices: Record<string, number>) =>
  Object.fromEntries(RATE_TIERS.filter((t) => (prices[String(t)] ?? 0) > 0).map((t) => [TIER_LABEL(t), prices[String(t)]]));

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Route = { pickupLocationId: number; dropLocationId: number };

async function findRateId(route: Route, tripType: TripType, conn: Tx | typeof db = db) {
  const [row] = await conn
    .select({ id: rates.id })
    .from(rates)
    .where(and(eq(rates.pickupLocationId, route.pickupLocationId), eq(rates.dropLocationId, route.dropLocationId), eq(rates.tripType, tripType)))
    .limit(1);
  return row?.id ?? null;
}

async function assertUniqueRoute(input: RateInput, exceptId?: number) {
  const dup = await findRateId(input, "one_way");
  if (dup && dup !== exceptId) throw new RateError("_", "A rate for this route already exists. Edit that one instead.");
}

/** Creates, updates or removes the automatic round-trip rate (2 × one way) of a route. */
async function syncTwoWay(tx: Tx, actor: Actor, route: Route, input: Pick<RateInput, "businessSurcharge" | "prices"> | null) {
  const id = await findRateId(route, "round_trip", tx);
  if (!input) {
    if (!id) return;
    await tx.delete(ratePrices).where(eq(ratePrices.rateId, id));
    await tx.delete(rates).where(eq(rates.id, id));
    await writeAudit(tx, actor, { action: "delete", type: "rate", id, old: { ...route, tripType: "round_trip" } });
    return;
  }
  const values = { ...route, tripType: "round_trip" as const, businessSurcharge: Math.round(input.businessSurcharge * 200) / 100 };
  let rateId = id;
  if (rateId) {
    await tx.update(rates).set(values).where(eq(rates.id, rateId));
    await tx.delete(ratePrices).where(eq(ratePrices.rateId, rateId));
  } else {
    const [res] = await tx.insert(rates).values(values);
    rateId = res.insertId;
  }
  const rows = priceRows(rateId, input.prices, 2);
  if (rows.length) await tx.insert(ratePrices).values(rows);
  await writeAudit(tx, actor, {
    action: id ? "update" : "create",
    type: "rate",
    id: rateId,
    new: { ...values, prices: Object.fromEntries(rows.map((r) => [TIER_LABEL(r.paxMax), r.price])), source: "automatic (2 × one way)" },
  });
}

export async function createRate(input: RateInput, actor: Actor): Promise<number> {
  await assertUniqueRoute(input);
  return db.transaction(async (tx) => {
    const { prices, twoWay, ...rest } = input;
    const values = { ...rest, tripType: "one_way" as const };
    const [res] = await tx.insert(rates).values(values);
    const rows = priceRows(res.insertId, prices);
    if (rows.length) await tx.insert(ratePrices).values(rows);
    await writeAudit(tx, actor, { action: "create", type: "rate", id: res.insertId, new: { ...values, twoWay, prices: pricesForAudit(prices) } });
    await syncTwoWay(tx, actor, rest, twoWay ? input : null);
    return res.insertId;
  });
}

export async function updateRate(id: number, input: RateInput, actor: Actor): Promise<boolean> {
  const before = await getRate(id);
  if (!before) return false;
  await assertUniqueRoute(input, id);
  await db.transaction(async (tx) => {
    const { prices, twoWay, ...rest } = input;
    const values = { ...rest, tripType: "one_way" as const };
    await tx.update(rates).set(values).where(eq(rates.id, id));
    await tx.delete(ratePrices).where(eq(ratePrices.rateId, id));
    const rows = priceRows(id, prices);
    if (rows.length) await tx.insert(ratePrices).values(rows);

    const beforePrices = Object.fromEntries(Object.entries(before.prices).map(([k, v]) => [k, v as number]));
    const changes = diff(
      { ...before, businessSurcharge: Number(before.businessSurcharge), twoWay: before.hasTwoWay, prices: pricesForAudit(beforePrices) },
      { ...values, twoWay, prices: pricesForAudit(prices) },
    );
    if (Object.keys(changes.new).length) await writeAudit(tx, actor, { action: "update", type: "rate", id, old: changes.old, new: changes.new });

    // Route changed: the old route's round trip goes, the new route gets its own.
    const oldRoute = { pickupLocationId: before.pickupLocationId, dropLocationId: before.dropLocationId };
    if (oldRoute.pickupLocationId !== rest.pickupLocationId || oldRoute.dropLocationId !== rest.dropLocationId) await syncTwoWay(tx, actor, oldRoute, null);
    await syncTwoWay(tx, actor, rest, twoWay ? input : null);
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
    await syncTwoWay(tx, actor, { pickupLocationId: before.pickupLocationId, dropLocationId: before.dropLocationId }, null);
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
