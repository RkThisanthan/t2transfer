import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PasswordForm, ProfileForm } from "@/components/accounts/profile-forms";
import { PageIntro } from "@/components/ui/page-intro";
import { formatInstant } from "@/lib/format";
import { getProfile } from "@/server/accounts/profile";
import { listRoles } from "@/server/accounts/roles";
import { requireUser } from "@/server/auth/guard";
import { db } from "@/server/db/client";
import { roleUser } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { changePasswordAction, saveProfileAction } from "./actions";

export const metadata: Metadata = { title: "My profile" };

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-5 rounded-xl border border-line bg-white p-4 lg:p-6">
      <div>
        <h2 className="text-[15px] font-extrabold text-ink">{title}</h2>
        {description ? <p className="mt-1 text-[12.5px] text-muted">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

// P1-USR-06: every signed-in user, own account only.
export default async function ProfilePage() {
  const user = await requireUser();
  const [profile, roles, mine] = await Promise.all([
    getProfile(user.id),
    listRoles(),
    db.select({ roleId: roleUser.roleId }).from(roleUser).where(eq(roleUser.userId, user.id)),
  ]);
  if (!profile) notFound();
  const myRoles = roles.filter((r) => mine.some((m) => m.roleId === r.id)).map((r) => r.name);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <PageIntro title="My profile" description={`Roles: ${myRoles.join(", ") || "none"} · Last sign-in: ${profile.lastLoginAt ? formatInstant(profile.lastLoginAt) : "—"}`} />
      <Card title="Your details">
        <ProfileForm action={saveProfileAction} username={profile.username} initial={{ name: profile.name, email: profile.email, phone: profile.phone ?? "" }} />
      </Card>
      <Card title="Change password" description="After the change you stay signed in on this device; every other device is signed out.">
        <PasswordForm action={changePasswordAction} />
      </Card>
    </div>
  );
}
