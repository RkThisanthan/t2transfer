import { and, asc, eq, inArray, isNull, like, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { diff, writeAudit, type Actor } from "@/server/audit";
import { hashPassword } from "@/server/auth/password";
import { db } from "@/server/db/client";
import { roleUser, roles, sessions, users } from "@/server/db/schema";

// P1-USR-01 / 02 / 07 and P1-AUTH-07: user accounts managed by the Super Admin.

export class UserError extends Error {
  constructor(public field: string, message: string) {
    super(message);
  }
}

export const PASSWORD_MIN = 12;

const base = {
  name: z.string().trim().min(1, "Enter a name").max(120, "At most 120 characters"),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "At least 3 characters")
    .max(60, "At most 60 characters")
    .regex(/^[a-z0-9._-]+$/, "Use letters, numbers, dots, dashes or underscores only"),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(190),
  phone: z
    .string()
    .trim()
    .max(50, "At most 50 characters")
    .transform((v) => v || null),
  status: z.enum(["active", "disabled"]).default("active"),
  roleIds: z.array(z.coerce.number().int().positive()).min(1, "Choose at least one role"),
};

/** Create: a starting password is required. Edit: a new password is optional (empty = keep). */
export const userCreateInput = z.object({ ...base, password: z.string().min(PASSWORD_MIN, `At least ${PASSWORD_MIN} characters`).max(200) });
export const userUpdateInput = z.object({
  ...base,
  password: z
    .string()
    .max(200)
    .transform((v) => v || undefined)
    .refine((v) => v === undefined || v.length >= PASSWORD_MIN, `At least ${PASSWORD_MIN} characters, or leave empty`),
});
export type UserCreateInput = z.infer<typeof userCreateInput>;
export type UserUpdateInput = z.infer<typeof userUpdateInput>;

export type UserRow = {
  id: number;
  name: string;
  username: string;
  email: string;
  phone: string | null;
  status: "active" | "disabled";
  lastLoginAt: Date | null;
  roles: Array<{ id: number; key: string; name: string }>;
};
export type UserFilters = { q?: string; roleId?: number; status?: "active" | "disabled" };

async function rolesFor(userIds: number[]) {
  const map = new Map<number, UserRow["roles"]>();
  if (!userIds.length) return map;
  const rows = await db
    .select({ userId: roleUser.userId, id: roles.id, key: roles.key, name: roles.name })
    .from(roleUser)
    .innerJoin(roles, eq(roles.id, roleUser.roleId))
    .where(inArray(roleUser.userId, userIds))
    .orderBy(asc(roles.name));
  for (const r of rows) map.set(r.userId, [...(map.get(r.userId) ?? []), { id: r.id, key: r.key, name: r.name }]);
  return map;
}

const userColumns = {
  id: users.id,
  name: users.name,
  username: users.username,
  email: users.email,
  phone: users.phone,
  status: users.status,
  lastLoginAt: users.lastLoginAt,
};

export async function listUsers(filters: UserFilters): Promise<UserRow[]> {
  const where = [isNull(users.deletedAt)];
  if (filters.q) {
    const q = `%${filters.q}%`;
    where.push(or(like(users.name, q), like(users.username, q), like(users.email, q))!);
  }
  if (filters.status) where.push(eq(users.status, filters.status));
  if (filters.roleId) {
    where.push(inArray(users.id, db.select({ id: roleUser.userId }).from(roleUser).where(eq(roleUser.roleId, filters.roleId))));
  }
  const rows = await db.select(userColumns).from(users).where(and(...where)).orderBy(asc(users.name));
  const roleMap = await rolesFor(rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, roles: roleMap.get(r.id) ?? [] }));
}

export async function getUser(id: number): Promise<UserRow | null> {
  const [row] = await db.select(userColumns).from(users).where(and(eq(users.id, id), isNull(users.deletedAt))).limit(1);
  if (!row) return null;
  return { ...row, roles: (await rolesFor([id])).get(id) ?? [] };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function assertUnique(tx: Tx, input: { username: string; email: string }, exceptId?: number) {
  const clash = await tx
    .select({ username: users.username, email: users.email })
    .from(users)
    .where(and(or(eq(users.username, input.username), eq(users.email, input.email)), exceptId ? ne(users.id, exceptId) : undefined));
  if (clash.some((c) => c.username === input.username)) throw new UserError("username", "This username is already taken");
  if (clash.some((c) => c.email === input.email)) throw new UserError("email", "Another user already has this email");
}

async function assertRolesExist(tx: Tx, roleIds: number[]) {
  const found = await tx.select({ id: roles.id, key: roles.key }).from(roles).where(inArray(roles.id, roleIds));
  if (found.length !== new Set(roleIds).size) throw new UserError("roleIds", "Choose roles from the list");
  return found;
}

/** Active, not deleted Super Admins other than `exceptUserId` (P1-USR-07). */
async function otherActiveSuperAdmins(tx: Tx, exceptUserId: number) {
  const [row] = await tx
    .select({ n: sql<number>`count(*)` })
    .from(roleUser)
    .innerJoin(roles, eq(roles.id, roleUser.roleId))
    .innerJoin(users, eq(users.id, roleUser.userId))
    .where(and(eq(roles.key, "super_admin"), eq(users.status, "active"), isNull(users.deletedAt), ne(users.id, exceptUserId)));
  return Number(row?.n ?? 0);
}

async function setRoles(tx: Tx, userId: number, roleIds: number[]) {
  await tx.delete(roleUser).where(eq(roleUser.userId, userId));
  await tx.insert(roleUser).values([...new Set(roleIds)].map((roleId) => ({ userId, roleId })));
}

const roleKeys = (rs: Array<{ key: string }>) => rs.map((r) => r.key).sort();

export async function createUser(input: UserCreateInput, actor: Actor) {
  return db.transaction(async (tx) => {
    await assertUnique(tx, input);
    const found = await assertRolesExist(tx, input.roleIds);
    const [res] = await tx.insert(users).values({
      name: input.name,
      username: input.username,
      email: input.email,
      phone: input.phone,
      status: input.status,
      passwordHash: await hashPassword(input.password),
    });
    const id = res.insertId;
    await setRoles(tx, id, input.roleIds);
    await writeAudit(tx, actor, {
      action: "create",
      type: "user",
      id,
      new: { name: input.name, username: input.username, email: input.email, phone: input.phone, status: input.status, roles: roleKeys(found) },
    });
    return id;
  });
}

export async function updateUser(id: number, input: UserUpdateInput, actor: Actor) {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt))).limit(1);
    if (!before) throw new UserError("_", "This user no longer exists.");
    await assertUnique(tx, input, id);
    const found = await assertRolesExist(tx, input.roleIds);
    const oldRoles = (await rolesFor([id])).get(id) ?? [];

    if (actor.userId === id && input.status === "disabled") throw new UserError("status", "You can't disable your own account");
    const wasSuperAdmin = before.status === "active" && oldRoles.some((r) => r.key === "super_admin");
    const staysSuperAdmin = input.status === "active" && found.some((r) => r.key === "super_admin");
    if (wasSuperAdmin && !staysSuperAdmin && (await otherActiveSuperAdmins(tx, id)) === 0) {
      throw new UserError("roleIds", "This is the only active Super Admin. Give another user the Super Admin role first.");
    }

    const next = { name: input.name, username: input.username, email: input.email, phone: input.phone, status: input.status };
    await tx
      .update(users)
      .set({
        ...next,
        ...(input.password ? { passwordHash: await hashPassword(input.password) } : {}),
        // Re-enabling an account also clears an old lockout.
        ...(input.status === "active" && before.status === "disabled" ? { failedLoginCount: 0, lockedUntil: null } : {}),
      })
      .where(eq(users.id, id));
    await setRoles(tx, id, input.roleIds);

    const changes = diff(
      { name: before.name, username: before.username, email: before.email, phone: before.phone, status: before.status, roles: roleKeys(oldRoles) },
      { ...next, roles: roleKeys(found) },
    );
    // The audit log never stores passwords (P1-AUD-06), only that one was set.
    if (input.password) changes.new.passwordReset = "by an administrator";
    if (Object.keys(changes.new).length) await writeAudit(tx, actor, { action: "update", type: "user", id, old: changes.old, new: changes.new });

    // P1-AUTH-07: a disabled account is signed out everywhere; so is one whose password was reset.
    if (input.status === "disabled" || input.password) await tx.delete(sessions).where(eq(sessions.userId, id));
  });
}

/** Disable / enable from the list (same rules as the edit form). */
export async function setUserStatus(id: number, status: "active" | "disabled", actor: Actor) {
  const user = await getUser(id);
  if (!user) throw new UserError("_", "This user no longer exists.");
  await updateUser(
    id,
    { name: user.name, username: user.username, email: user.email, phone: user.phone, status, roleIds: user.roles.map((r) => r.id), password: undefined },
    actor,
  );
}
