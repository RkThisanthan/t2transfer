"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createRole, deleteRole, RoleError, roleInput, updateRole } from "@/server/accounts/roles";
import { createUser, setUserStatus, updateUser, userCreateInput, UserError, userUpdateInput } from "@/server/accounts/users";
import { requirePermission } from "@/server/auth/permissions";
import { getRequestMeta } from "@/server/auth/request-meta";

export type AccountFormState = {
  errors?: Record<string, string>;
  formError?: string;
  values?: Record<string, string>;
  /** Ticked roles / permissions, kept when the form comes back with errors. */
  checked?: string[];
  done?: boolean;
  notice?: string;
};

const actor = async (userId: number) => ({ userId, apiClientId: null, meta: await getRequestMeta() });

function readForm(formData: FormData, listField: string) {
  const values: Record<string, string> = {};
  const checked: string[] = [];
  for (const [k, v] of formData.entries()) {
    if (k.startsWith("$") || typeof v !== "string") continue;
    if (k === listField) checked.push(v);
    else values[k] = v;
  }
  // Passwords are never sent back to the browser.
  delete values.password;
  return { values, checked, raw: (k: string) => String(formData.get(k) ?? "") };
}

function issues(error: { issues: Array<{ path: PropertyKey[]; message: string }> }) {
  const errors: Record<string, string> = {};
  for (const i of error.issues) errors[String(i.path[0])] ??= i.message;
  return errors;
}

function fail(err: unknown, state: Pick<AccountFormState, "values" | "checked">): AccountFormState {
  if (err instanceof UserError || err instanceof RoleError) {
    return err.field === "_" ? { ...state, formError: err.message } : { ...state, errors: { [err.field]: err.message }, formError: "Check the highlighted fields." };
  }
  throw err;
}

// --- Users (P1-USR-01 / 02 / 07) ---------------------------------------------------

export async function saveUserAction(id: number | null, _prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const user = await requirePermission("users.manage");
  const { values, checked, raw } = readForm(formData, "roleIds");
  const data = { ...values, password: raw("password"), roleIds: checked };
  const parsed = id ? userUpdateInput.safeParse(data) : userCreateInput.safeParse(data);
  if (!parsed.success) return { errors: issues(parsed.error), values, checked, formError: "Check the highlighted fields." };
  try {
    if (id) await updateUser(id, parsed.data as Parameters<typeof updateUser>[1], await actor(user.id));
    else await createUser(parsed.data as Parameters<typeof createUser>[0], await actor(user.id));
  } catch (err) {
    return fail(err, { values, checked });
  }
  revalidatePath("/users");
  return { done: true, notice: id ? "saved" : "created" };
}

export async function setUserStatusAction(id: number, status: "active" | "disabled") {
  const user = await requirePermission("users.manage");
  try {
    await setUserStatus(id, status, await actor(user.id));
  } catch (err) {
    if (err instanceof UserError) redirect(`/users?error=${encodeURIComponent(err.message)}`);
    throw err;
  }
  revalidatePath("/users");
  redirect(`/users?notice=${status === "active" ? "enabled" : "disabled"}`);
}

// --- Roles (P1-USR-03) ------------------------------------------------------------------

export async function saveRoleAction(id: number | null, _prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const user = await requirePermission("roles.manage");
  const { values, checked } = readForm(formData, "permissionKeys");
  const parsed = roleInput.safeParse({ ...values, permissionKeys: checked });
  if (!parsed.success) return { errors: issues(parsed.error), values, checked, formError: "Check the highlighted fields." };
  try {
    if (id) await updateRole(id, parsed.data, await actor(user.id));
    else await createRole(parsed.data, await actor(user.id));
  } catch (err) {
    return fail(err, { values, checked });
  }
  revalidatePath("/roles");
  revalidatePath("/users");
  return { done: true, notice: id ? "saved" : "created" };
}

export async function deleteRoleAction(id: number) {
  const user = await requirePermission("roles.manage");
  try {
    await deleteRole(id, await actor(user.id));
  } catch (err) {
    if (err instanceof RoleError) redirect(`/roles?error=${encodeURIComponent(err.message)}`);
    throw err;
  }
  revalidatePath("/roles");
  redirect("/roles?notice=deleted");
}
