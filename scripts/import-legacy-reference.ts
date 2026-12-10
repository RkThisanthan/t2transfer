// Imports reference data (location types, locations, phone country codes, rates) from a legacy SQL dump.
// Customer data is NOT read. Safe to re-run: rows are matched on legacy id / code.
// Usage: npm run db:import-reference -- "E:\T2Transfer\u220359069_t2transfer.sql"
import { readFileSync } from "node:fs";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "../src/server/db/client";
import { locationTypes, locations, phoneCountryCodes, ratePrices, rates } from "../src/server/db/schema";

// Legacy rates_new columns → passenger tier (pax_max). "1to3" is the 1–3 passenger price.
const TIER_COLUMNS: Array<[string, number]> = [
  ["1to3", 3], ["four", 4], ["five", 5], ["six", 6], ["seven", 7], ["eight", 8],
  ...Array.from({ length: 16 }, (_, i) => [`p${i + 9}`, i + 9] as [string, number]),
];

type Value = string | number | null;

/** Returns the rows of the first `INSERT INTO \`table\` ... VALUES (...),(...);` block. */
function readInsert(sql: string, table: string): Value[][] {
  const start = sql.indexOf(`INSERT INTO \`${table}\``);
  if (start < 0) throw new Error(`No INSERT for ${table} in dump`);
  let i = sql.indexOf("VALUES", start) + "VALUES".length;
  const rows: Value[][] = [];
  let row: Value[] | null = null;
  let token = "";
  let inString = false;
  let quoted = false;
  const push = () => {
    if (!row) return;
    if (quoted) row.push(token);
    else if (token.trim().toUpperCase() === "NULL") row.push(null);
    else if (token.trim() !== "") row.push(Number(token.trim()));
    token = "";
    quoted = false;
  };
  for (; i < sql.length; i++) {
    const c = sql[i];
    if (inString) {
      if (c === "\\") { token += sql[++i]; continue; }
      if (c === "'") { if (sql[i + 1] === "'") { token += "'"; i++; continue; } inString = false; continue; }
      token += c;
      continue;
    }
    if (c === "'") { inString = true; quoted = true; token = ""; continue; }
    if (c === "(") { row = []; token = ""; continue; }
    if (c === ",") { if (row) push(); continue; }
    if (c === ")") { push(); if (row) rows.push(row); row = null; continue; }
    if (c === ";") break;
    if (row) token += c;
  }
  return rows;
}

/**
 * Legacy rates_new → rates + rate_prices (spec P1-RAT-01).
 * - pickfrom/dest hold legacy location ids; rows whose places no longer exist are skipped.
 * - trip "2" = round trip, anything else = one way. A price of 0 means "not offered" and is not stored.
 * - The legacy table has duplicate routes: rows are processed by id, so the newest row wins.
 */
async function importRates(sql: string, locationIdByLegacy: Map<number, number>) {
  const start = sql.indexOf("INSERT INTO `rates_new`");
  const header = sql.slice(start, sql.indexOf("VALUES", start));
  const cols = [...header.matchAll(/`([^`]+)`/g)].map((m) => m[1]).slice(1); // first match is the table name
  const rows = readInsert(sql, "rates_new").map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
  rows.sort((a, b) => Number(a.id) - Number(b.id));

  // Staff edit one-way rates only, so a route with just a round-trip price also gets a one-way rate at half.
  const isRound = (r: Record<string, Value>) => String(r.trip).trim() === "2";
  const routeKey = (r: Record<string, Value>) => `${Number(r.pickfrom)}-${Number(r.dest)}`;
  const oneWayRoutes = new Set(rows.filter((r) => !isRound(r)).map(routeKey));
  const jobs = rows.flatMap((r) => {
    const own = { r, tripType: isRound(r) ? ("round_trip" as const) : ("one_way" as const), factor: 1, legacy: true };
    return isRound(r) && !oneWayRoutes.has(routeKey(r)) ? [own, { r, tripType: "one_way" as const, factor: 0.5, legacy: false }] : [own];
  });

  let imported = 0;
  const skipped: number[] = [];
  for (const { r, tripType, factor, legacy } of jobs) {
    const pickup = locationIdByLegacy.get(Number(r.pickfrom));
    const drop = locationIdByLegacy.get(Number(r.dest));
    if (!pickup || !drop) { if (legacy) skipped.push(Number(r.id)); continue; }
    const half = (n: number) => Math.round(n * factor * 100) / 100;
    const businessSurcharge = half(Math.max(0, Number(r.business) || 0));
    const legacyId = legacy ? Number(r.id) : null;

    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: rates.id })
        .from(rates)
        .where(and(eq(rates.pickupLocationId, pickup), eq(rates.dropLocationId, drop), eq(rates.tripType, tripType)));
      let rateId = existing?.id;
      if (rateId) {
        await tx.update(rates).set(legacy ? { businessSurcharge, legacyId } : { businessSurcharge }).where(eq(rates.id, rateId));
        await tx.delete(ratePrices).where(eq(ratePrices.rateId, rateId));
      } else {
        const [res] = await tx.insert(rates).values({ pickupLocationId: pickup, dropLocationId: drop, tripType, businessSurcharge, legacyId });
        rateId = res.insertId;
      }
      const prices = TIER_COLUMNS.map(([col, paxMax]) => ({ rateId: rateId!, paxMax, price: half(Number(r[col]) || 0) })).filter((p) => p.price > 0);
      if (prices.length) await tx.insert(ratePrices).values(prices);
    });
    if (legacy) imported++;
  }
  return { imported, skipped };
}

async function main() {
  const dumpPath = process.argv[2];
  if (!dumpPath) throw new Error("Pass the path to the legacy SQL dump");
  const sql = readFileSync(dumpPath, "utf8");

  const typeIdByLegacy = new Map<number, number>();
  for (const [legacyId, name, rank] of readInsert(sql, "location_types")) {
    const [found] = await db.select().from(locationTypes).where(eq(locationTypes.legacyId, Number(legacyId)));
    if (found) {
      await db.update(locationTypes).set({ name: String(name), sortOrder: Number(rank ?? 100) }).where(eq(locationTypes.id, found.id));
      typeIdByLegacy.set(Number(legacyId), found.id);
    } else {
      const [res] = await db.insert(locationTypes).values({ name: String(name), sortOrder: Number(rank ?? 100), legacyId: Number(legacyId) });
      typeIdByLegacy.set(Number(legacyId), res.insertId);
    }
  }

  let locCount = 0;
  for (const [legacyId, name, type, rank] of readInsert(sql, "locations")) {
    const typeId = typeIdByLegacy.get(Number(type));
    if (!typeId) { console.warn(`Skipping location ${legacyId}: unknown type ${type}`); continue; }
    await db
      .insert(locations)
      .values({ name: String(name), locationTypeId: typeId, sortOrder: Number(rank ?? 10000), legacyId: Number(legacyId) })
      .onDuplicateKeyUpdate({ set: { name: String(name), locationTypeId: typeId } });
    locCount++;
  }

  const existingCodes = await db.select({ id: phoneCountryCodes.id }).from(phoneCountryCodes).limit(1);
  let codeCount = 0;
  if (existingCodes.length === 0) {
    const rows = readInsert(sql, "phone_country_codes").map(([, country, code, priority]) => ({
      country: String(country),
      code: String(code),
      priority: Number(priority ?? 0),
    }));
    for (let i = 0; i < rows.length; i += 200) await db.insert(phoneCountryCodes).values(rows.slice(i, i + 200));
    codeCount = rows.length;
  }

  const locationIdByLegacy = new Map(
    (await db.select({ id: locations.id, legacyId: locations.legacyId }).from(locations).where(isNotNull(locations.legacyId))).map((l) => [l.legacyId!, l.id]),
  );
  const rateResult = await importRates(sql, locationIdByLegacy);

  console.log(`Location types: ${typeIdByLegacy.size}, locations: ${locCount}, phone codes added: ${codeCount}`);
  console.log(`Rates imported: ${rateResult.imported}, skipped (place no longer exists): ${rateResult.skipped.length}${rateResult.skipped.length ? ` [legacy ids ${rateResult.skipped.join(", ")}]` : ""}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
