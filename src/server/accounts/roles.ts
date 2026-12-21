import { asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { diff, writeAudit, type Actor } from "@/server/audit";
import { db } from "@/server/db/client";
import { permissionRole, permissions, roleUser, roles } from "@/server/db/schema";

// P1-USR-03: roles and the permissions ticked for each role. Permission changes are audited (P1-AUD-03).

export class RoleError extends Error {
  constructor(public field: string, message: string) {
    super(message);
  }
}

export const SUPER_ADMIN = "super_admin";

export const roleInput = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100, "At most 100 characters"),
  description: z
    .string()
    .trim()
    .max(255, "At most 255 characters")
    .transform((v) => v || null),
  permissionKeys: z.array(z.string()).default([]),
});
export type RoleInput = z.infer<typeof roleInput>;

export type RoleRow = {
  id: number;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  userCount: number;
  permissionKeys: string[];
};

export async function listRoles(): Promise<RoleRow[]> {
  const [rows, perms, counts] = await Promise.all([
    db.select().from(roles).orderBy(asc(roles.id)),
    db.select({ roleId: permissionRole.roleId, key: permissions.key }).from(permissionRole).innerJoin(permissions, eq(permissions.id, permissionRole.permissionId)),
    db.select({ roleId: roleUser.roleId, n: sql<number>`count(*)` }).from(roleUser).groupBy(roleUser.roleId),
  ]);
  const permMap = new Map<number, string[]>();
  for (const p of perms) permMap.set(p.roleId, [...(permMap.get(p.roleId) ?? []), p.key]);
  const countMap = new Map(counts.map((c) => [c.roleId, Number(c.n)]));
  return rows.map((r) => ({
    id: r.id,
    key: r.key,
    name: r.name,
    description: r.description,
    isSystem: r.isSystem,
    userCount: countMap.get(r.id) ?? 0,
    permissionKeys: (permMap.get(r.id) ?? []).sort(),
  }));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function permissionIds(tx: Tx, keys: string[]) {
  if (!keys.length) return [];
  const found = await tx.select({ id: permissions.id, key: permissions.key }).from(permissions).where(inArray(permissions.key, keys));
  if (found.length !== new Set(keys).size) throw new RoleError("permissionKeys", "Unknown permission ticked");
  return found;
}

async function assertNameFree(tx: Tx, name: string, exceptId?: number) {
  const clash = await tx.select({ id: roles.id }).from(roles).where(eq(roles.name, name));
  if (clash.some((c) => c.id !== exceptId)) throw new RoleError("name", "Another role already has this name");
}

function keyFrom(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "role"
  );
}

export async function createRole(input: RoleInput, actor: Actor) {
  return db.transaction(async (tx) => {
    await assertNameFree(tx, input.name);
    const perms = await permissionIds(tx, input.permissionKeys);
    // A unique technical key derived from the name (e.g. "Night planner" → night_planner, night_planner_2).
    const stem = keyFrom(input.name);
    const taken = new Set((await tx.select({ key: roles.key }).from(roles)).map((r) => r.key));
    let key = stem;
    for (let n = 2; taken.has(key); n++) key = `${stem}_${n}`;

    const [res] = await tx.insert(roles).values({ key, name: input.name, description: input.description, isSystem: false });
    const id = res.insertId;
    if (perms.length) await tx.insert(permissionRole).values(perms.map((p) => ({ roleId: id, permissionId: p.id })));
    await writeAudit(tx, actor, { action: "create", type: "role", id, new: { key, name: input.name, description: input.description, permissions: input.permissionKeys.sort() } });
    return id;
  });
}

export async function updateRole(id: number, input: RoleInput, actor: Actor) {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(roles).where(eq(roles.id, id)).limit(1);
    if (!before) throw new RoleError("_", "This role no longer exists.");
    await assertNameFree(tx, input.name, id);
    const oldKeys = (
      await tx.select({ key: permissions.key }).from(permissionRole).innerJoin(permissions, eq(permissions.id, permissionRole.permissionId)).where(eq(permissionRole.roleId, id))
    )
      .map((p) => p.key)
      .sort();

    // Super Admin always has every permission (see getPermissions); its ticks are not editable.
    const newKeys = before.key === SUPER_ADMIN ? oldKeys : [...new Set(input.permissionKeys)].sort();
    const perms = await permissionIds(tx, newKeys);

    await tx.update(roles).set({ name: input.name, description: input.description }).where(eq(roles.id, id));
    if (before.key !== SUPER_ADMIN) {
      await tx.delete(permissionRole).where(eq(permissionRole.roleId, id));
      if (perms.length) await tx.insert(permissionRole).values(perms.map((p) => ({ roleId: id, permissionId: p.id })));
    }
    const changes = diff(
      { name: before.name, description: before.description, permissions: oldKeys },
      { name: input.name, description: input.description, permissions: newKeys },
    );
    if (Object.keys(changes.new).length) await writeAudit(tx, actor, { action: "update", type: "role", id, old: changes.old, new: changes.new });
  });
}

/** Only roles added by staff, and only while no user has them. */
export async function deleteRole(id: number, actor: Actor) {
  return db.transaction(async (tx) => {
    const [role] = await tx.select().from(roles).where(eq(roles.id, id)).limit(1);
    if (!role) throw new RoleError("_", "This role no longer exists.");
    if (role.isSystem) throw new RoleError("_", "Built-in roles can't be deleted.");
    const [{ n }] = await tx.select({ n: sql<number>`count(*)` }).from(roleUser).where(eq(roleUser.roleId, id));
    if (Number(n) > 0) throw new RoleError("_", `${role.name} is still given to ${n} user${Number(n) === 1 ? "" : "s"}. Remove it from them first.`);
    await tx.delete(roles).where(eq(roles.id, id)); // permission_role rows go with it (cascade)
    await writeAudit(tx, actor, { action: "delete", type: "role", id, old: { key: role.key, name: role.name, description: role.description } });
  });
}
