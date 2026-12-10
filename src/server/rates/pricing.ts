// Prices a booking from the rates table (spec P1-RAT-05, used by the Booking API).
// Rules (to confirm with the client — see spec open questions):
// - Passenger count = adults + children + babies (everyone needs a seat).
// - Each transfer is priced with the one-way rate for its route (either direction).
// - Arrival + departure on the same route in opposite directions uses the round-trip rate when one exists,
//   split equally over the two transfers.
// - Business vehicle: the rate's Business surcharge is added as the vehicle upgrade cost.
// - Night charge: the amount set on the Rates page for every transfer whose time is in the night window
//   (arrival: flight landing time; departure / single: pickup time). It does not depend on the route.
import { getNightCharge, nightChargeFor } from "./night-charge";
import { findQuote, type Quote } from "./service";

type LegLike = {
  pickupLocationId?: number | null;
  dropLocationId?: number | null;
  /** Paris wall-clock times, used for the night charge. */
  pickupAt?: string | null;
  flightAt?: string | null;
};
type LegKind = "arrival" | "departure" | "single";

export type PriceResult = {
  legRates: Partial<Record<LegKind, number>>;
  upgradeCost: number;
  /** Night charge per transfer (only transfers in the night window). */
  nightCharges: Partial<Record<LegKind, number>>;
  /** True when every transfer got a price. */
  complete: boolean;
  /** Human-readable reasons for transfers that could not be priced. */
  missing: string[];
  quotes: Array<{ legs: LegKind[]; quote: Quote }>;
};

const round = (n: number) => Math.round(n * 100) / 100;

export async function priceBooking(input: {
  adults: number;
  children: number;
  babies: number;
  vehicleClass: "economy" | "business";
  legs: Partial<Record<LegKind, LegLike | undefined>>;
}): Promise<PriceResult> {
  const passengers = input.adults + input.children + input.babies;
  const business = input.vehicleClass === "business";
  const result: PriceResult = { legRates: {}, upgradeCost: 0, nightCharges: {}, complete: true, missing: [], quotes: [] };
  const kinds = (Object.keys(input.legs) as LegKind[]).filter((k) => input.legs[k]);

  const night = await getNightCharge();
  for (const kind of kinds) {
    const leg = input.legs[kind]!;
    const charge = nightChargeFor(kind === "arrival" ? leg.flightAt ?? leg.pickupAt : leg.pickupAt, night);
    if (charge > 0) result.nightCharges[kind] = charge;
  }

  if (passengers > 24) {
    return { ...result, complete: false, missing: ["More than 24 passengers: price on request"] };
  }

  // Round trip: arrival A→B and departure B→A.
  const arr = input.legs.arrival;
  const dep = input.legs.departure;
  const handled = new Set<LegKind>();
  if (
    arr?.pickupLocationId && arr.dropLocationId && dep?.pickupLocationId && dep.dropLocationId &&
    dep.pickupLocationId === arr.dropLocationId && dep.dropLocationId === arr.pickupLocationId
  ) {
    const q = await findQuote(arr.pickupLocationId, arr.dropLocationId, passengers, "round_trip");
    if (q) {
      const half = round(q.price / 2);
      result.legRates.arrival = half;
      result.legRates.departure = round(q.price - half);
      if (business) result.upgradeCost += q.businessSurcharge;
      result.quotes.push({ legs: ["arrival", "departure"], quote: q });
      handled.add("arrival").add("departure");
    }
  }

  for (const kind of kinds) {
    if (handled.has(kind)) continue;
    const leg = input.legs[kind]!;
    if (!leg.pickupLocationId || !leg.dropLocationId) {
      result.complete = false;
      result.missing.push(`${kind}: a place was entered as a free address, so it cannot be priced automatically`);
      continue;
    }
    const q = await findQuote(leg.pickupLocationId, leg.dropLocationId, passengers, "one_way");
    if (!q) {
      result.complete = false;
      result.missing.push(`${kind}: no rate for this route and ${passengers} passenger(s)`);
      continue;
    }
    result.legRates[kind] = q.price;
    if (business) result.upgradeCost += q.businessSurcharge;
    result.quotes.push({ legs: [kind], quote: q });
  }

  result.upgradeCost = round(result.upgradeCost);
  return result;
}
