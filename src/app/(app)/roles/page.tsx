import type { Metadata } from "next";
import Link from "next/link";
import { RoleModalButton } from "@/components/accounts/account-forms";
import { ConfirmActionButton } from "@/components/ui/confirm-action-button";
import { NoticeToast } from "@/components/ui/notice-toast";
import { PageIntro } from "@/components/ui/page-intro";
import { AVAILABLE_PERMISSION_KEYS, PERMISSION_LABELS } from "@/lib/permission-labels";
import { listRoles, SUPER_ADMIN } from "@/server/accounts/roles";
import { requirePermission } from "@/server/auth/permissions";
import { deleteRoleAction, saveRoleAction } from "../users/actions";

export const metadata: Metadata = { title: "Roles" };

const NOTICES: Record<string, string> = {
  created: "Role created. Give it to users on the Users page.",
  saved: "Role saved. Users with this role get the new permissions on their next page.",
  deleted: "Role deleted.",
};

// Only permissions of built modules are shown and counted.
const TOTAL = AVAILABLE_PERMISSION_KEYS.size;

// P1-USR-03: roles and their permissions. Super Admin always has everything.
export default async function RolesPage() {
  await requirePermission("roles.manage");
  const roles = await listRoles();

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Roles"
        description="A user's permissions are all the permissions of the roles they have."
        actions={
          <RoleModalButton
            label="New role"
            variant="primary"
            buttonClassName="w-full lg:w-auto"
            title="New role"
            action={saveRoleAction.bind(null, null)}
            initial={{}}
            initialPermissions={[]}
            isSuperAdmin={false}
            submitLabel="Create role"
          />
        }
      />

      <NoticeToast messages={NOTICES} param="notice" />
      <NoticeToast param="error" raw tone="error" />

      <div className="grid gap-4 lg:grid-cols-2">
        {roles.map((r) => {
          const isSuper = r.key === SUPER_ADMIN;
          const keys = r.permissionKeys.filter((k) => AVAILABLE_PERMISSION_KEYS.has(k));
          const count = isSuper ? TOTAL : keys.length;
          return (
            <article key={r.id} className="flex flex-col gap-4 rounded-xl border border-line bg-white p-4 lg:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="flex flex-wrap items-center gap-2 text-[15px] font-extrabold text-ink">
                    {r.name}
                    {r.isSystem ? <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-semibold text-muted">Built-in</span> : null}
                  </h2>
                  {r.description ? <p className="mt-1 text-[12.5px] text-muted">{r.description}</p> : null}
                </div>
                <div className="flex gap-2">
                  <RoleModalButton
                    label="Edit"
                    icon="pencil"
                    title={`Edit role: ${r.name}`}
                    action={saveRoleAction.bind(null, r.id)}
                    initial={{ name: r.name, description: r.description ?? "" }}
                    initialPermissions={r.permissionKeys}
                    isSuperAdmin={isSuper}
                    submitLabel="Save changes"
                  />
                  {!r.isSystem && r.userCount === 0 ? (
                    <ConfirmActionButton
                      action={deleteRoleAction.bind(null, r.id)}
                      label="Delete"
                      variant="danger"
                      icon="trash-2"
                      confirm={{ title: "Delete this role?", message: <><span className="font-semibold text-ink">{r.name}</span> is not given to anyone and will be removed.</>, confirmLabel: "Delete role", tone: "danger" }}
                    />
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12.5px]">
                <Link href={`/users?roleId=${r.id}`} className="font-semibold text-brand-dark hover:underline">
                  {r.userCount} user{r.userCount === 1 ? "" : "s"}
                </Link>
                <span className="text-muted">
                  {isSuper ? "Every permission" : `${count} of ${TOTAL} permissions`}
                </span>
              </div>

              {!isSuper ? (
                count ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {keys.map((k) => (
                      <li key={k} className="rounded-full bg-canvas px-2.5 py-1 text-[11px] text-ink">{PERMISSION_LABELS.get(k) ?? k}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-lg bg-warning-soft px-3 py-2 text-[11.5px] text-warning-ink">No permissions yet. Users with only this role can sign in but see nothing.</p>
                )
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}
