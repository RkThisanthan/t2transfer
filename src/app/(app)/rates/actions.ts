"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requirePermission } from "@/server/auth/permissions";
import { getRequestMeta } from "@/server/auth/request-meta";
import { nightChargeInput, saveNightCharge } from "@/server/rates/night-charge";
import { createRate, deleteRate, RateError, rateInput, updateRate } from "@/server/rates/service";

export type RateFormState = {
  errors?: Record<string, string>;
  formError?: string;
  values?: Record<string, string>;
  /** Save succeeded: the modal closes and the list shows `notice`. */
  done?: boolean;
  notice?: string;
};

const actor = async (userId: number) => ({ userId, apiClientId: null, meta: await getRequestMeta() });

/** Form fields → schema shape. Tier inputs are named price_3, price_4 … price_24; empty = not offered. */
function readForm(formData: FormData) {
  const values: Record<string, string> = {};
  const prices: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (k.startsWith("$") || typeof v !== "string") continue;
    values[k] = v;
    if (k.startsWith("price_") && v.trim() !== "") prices[k.slice(6)] = v.trim();
  }
  return {
    values,
    input: {
      pickupLocationId: values.pickupLocationId,
      dropLocationId: values.dropLocationId,
      twoWay: values.twoWay === "on",
      businessSurcharge: values.businessSurcharge?.trim() || "0",
      prices,
    },
  };
}

export async function saveRateAction(id: number | null, _prev: RateFormState, formData: FormData): Promise<RateFormState> {
  const user = await requirePermission("rates.manage");
  const { values, input } = readForm(formData);
  const parsed = rateInput.safeParse(input);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) {
      const key = i.path[0] === "prices" && i.path[1] ? `price_${String(i.path[1])}` : String(i.path[0]);
      errors[key] ??= i.message;
    }
    return { errors, values, formError: "Check the highlighted fields." };
  }
  try {
    if (id) await updateRate(id, parsed.data, await actor(user.id));
    else await createRate(parsed.data, await actor(user.id));
  } catch (err) {
    if (err instanceof RateError) return err.field === "_" ? { formError: err.message, values } : { errors: { [err.field]: err.message }, values };
    throw err;
  }
  revalidatePath("/rates");
  return { done: true, notice: id ? "saved" : "created" };
}

export async function deleteRateAction(id: number) {
  const user = await requirePermission("rates.manage");
  await deleteRate(id, await actor(user.id));
  revalidatePath("/rates");
  redirect("/rates?notice=deleted");
}

/** Night charge setting on the Rates page (P1-RAT-04). Same state shape as the rate form. */
export async function saveNightChargeAction(_prev: RateFormState, formData: FormData): Promise<RateFormState> {
  const user = await requirePermission("rates.manage");
  const values = Object.fromEntries(["amount", "start", "end"].map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = nightChargeInput.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0])] ??= i.message;
    return { errors, values, formError: "Check the highlighted fields." };
  }
  await saveNightCharge(parsed.data, await actor(user.id));
  revalidatePath("/rates");
  return { done: true, notice: "night-saved" };
}
