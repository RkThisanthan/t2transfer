"use server";

import { revalidatePath } from "next/cache";
import { changePassword, passwordInput, profileInput, updateProfile } from "@/server/accounts/profile";
import { UserError } from "@/server/accounts/users";
import { requireUser } from "@/server/auth/guard";
import { getRequestMeta } from "@/server/auth/request-meta";

export type ProfileFormState = { errors?: Record<string, string>; formError?: string; values?: Record<string, string>; done?: number };

const actor = async (userId: number) => ({ userId, apiClientId: null, meta: await getRequestMeta() });

function issues(error: { issues: Array<{ path: PropertyKey[]; message: string }> }) {
  const errors: Record<string, string> = {};
  for (const i of error.issues) errors[String(i.path[0])] ??= i.message;
  return errors;
}

// P1-USR-06: any signed-in user, for their own account only.
export async function saveProfileAction(_prev: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const user = await requireUser();
  const values = Object.fromEntries(["name", "email", "phone"].map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = profileInput.safeParse(values);
  if (!parsed.success) return { errors: issues(parsed.error), values, formError: "Check the highlighted fields." };
  try {
    await updateProfile(user.id, parsed.data, await actor(user.id));
  } catch (err) {
    if (err instanceof UserError) return { values, errors: err.field === "_" ? undefined : { [err.field]: err.message }, formError: err.field === "_" ? err.message : "Check the highlighted fields." };
    throw err;
  }
  revalidatePath("/", "layout");
  return { values, done: Date.now() };
}

export async function changePasswordAction(_prev: ProfileFormState, formData: FormData): Promise<ProfileFormState> {
  const user = await requireUser();
  const data = Object.fromEntries(["currentPassword", "newPassword", "confirmPassword"].map((k) => [k, String(formData.get(k) ?? "")]));
  const parsed = passwordInput.safeParse(data);
  if (!parsed.success) return { errors: issues(parsed.error), formError: "Check the highlighted fields." };
  try {
    await changePassword(user.id, parsed.data, await actor(user.id));
  } catch (err) {
    if (err instanceof UserError) return { errors: { [err.field]: err.message }, formError: "Check the highlighted fields." };
    throw err;
  }
  return { done: Date.now() };
}
