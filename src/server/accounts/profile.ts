import { and, eq, isNull, ne } from "drizzle-orm";
import { z } from "zod";
import { diff, writeAudit, type Actor } from "@/server/audit";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { destroyOtherSessions } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { users } from "@/server/db/schema";
import { PASSWORD_MIN, UserError } from "./users";

// P1-USR-06: every user can change their own profile and password. Username and roles stay with the Super Admin.

export const profileInput = z.object({
  name: z.string().trim().min(1, "Enter your name").max(120, "At most 120 characters"),
  email: z.string().trim().toLowerCase().email("Enter a valid email address").max(190),
  phone: z
    .string()
    .trim()
    .max(50, "At most 50 characters")
    .transform((v) => v || null),
});

export const passwordInput = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(PASSWORD_MIN, `At least ${PASSWORD_MIN} characters`).max(200),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ["confirmPassword"], message: "The two passwords don't match" })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ["newPassword"], message: "Choose a password different from the current one" });

export async function getProfile(userId: number) {
  const [row] = await db
    .select({ name: users.name, username: users.username, email: users.email, phone: users.phone, lastLoginAt: users.lastLoginAt })
    .from(users)
    .where(and(eq(users.id, userId), isNull(users.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function updateProfile(userId: number, input: z.infer<typeof profileInput>, actor: Actor) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!before) throw new UserError("_", "Your account no longer exists.");
    const [clash] = await tx.select({ id: users.id }).from(users).where(and(eq(users.email, input.email), ne(users.id, userId))).limit(1);
    if (clash) throw new UserError("email", "Another user already has this email");
    await tx.update(users).set(input).where(eq(users.id, userId));
    const changes = diff({ name: before.name, email: before.email, phone: before.phone }, input);
    if (Object.keys(changes.new).length) await writeAudit(tx, actor, { action: "update", type: "user", id: userId, old: changes.old, new: { ...changes.new, source: "own profile" } });
  });
}

export async function changePassword(userId: number, input: z.infer<typeof passwordInput>, actor: Actor) {
  const [user] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  if (!user || !(await verifyPassword(input.currentPassword, user.hash))) throw new UserError("currentPassword", "The current password is not correct");
  await db.transaction(async (tx) => {
    await tx.update(users).set({ passwordHash: await hashPassword(input.newPassword) }).where(eq(users.id, userId));
    await writeAudit(tx, actor, { action: "update", type: "user", id: userId, new: { passwordChanged: "by the user" } });
  });
  // Other browsers and devices are signed out; this one stays signed in.
  await destroyOtherSessions(userId);
}
