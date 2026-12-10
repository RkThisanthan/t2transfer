// Night charge (spec P1-RAT-04): a fixed amount per transfer whose time falls in the night window.
// One setting for all routes, edited on the Rates page. The window may pass midnight (21:00 → 06:00).
import { eq } from "drizzle-orm";
import { z } from "zod";
import { writeAudit, type Actor } from "@/server/audit";
import { db } from "@/server/db/client";
import { settings } from "@/server/db/schema";

const KEY = "night_charge";
const time = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 21:00");

export const nightChargeInput = z
  .object({
    amount: z.coerce.number({ error: "Enter an amount" }).min(0, "Cannot be negative").max(1000).multipleOf(0.01, "At most 2 decimals"),
    start: time,
    end: time,
  })
  .refine((n) => n.start !== n.end, { path: ["end"], message: "End must differ from start" });
export type NightCharge = z.infer<typeof nightChargeInput>;

/** Used until the setting is saved for the first time: no night charge. */
const NONE: NightCharge = { amount: 0, start: "21:00", end: "06:00" };

export async function getNightCharge(): Promise<NightCharge> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, KEY)).limit(1);
  if (!row) return NONE;
  const parsed = nightChargeInput.safeParse(JSON.parse(row.value));
  return parsed.success ? parsed.data : NONE;
}

export async function saveNightCharge(input: NightCharge, actor: Actor): Promise<void> {
  const before = await getNightCharge();
  await db.transaction(async (tx) => {
    await tx.insert(settings).values({ key: KEY, value: JSON.stringify(input) }).onDuplicateKeyUpdate({ set: { value: JSON.stringify(input) } });
    await writeAudit(tx, actor, { action: "update", type: "setting", id: KEY, old: before, new: input });
  });
}

/**
 * Night charge for a transfer at a Paris wall-clock time ("2026-12-05 22:30:00").
 * The start time is included, the end time is not: with 21:00 → 06:00, 21:00 and 05:59 are night, 06:00 is not.
 */
export function nightChargeFor(at: string | null | undefined, n: NightCharge): number {
  const hhmm = at?.match(/[T ](\d{2}:\d{2})/)?.[1];
  if (!hhmm || n.amount <= 0) return 0;
  const inWindow = n.start < n.end ? hhmm >= n.start && hhmm < n.end : hhmm >= n.start || hhmm < n.end;
  return inWindow ? n.amount : 0;
}
