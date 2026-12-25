import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { UserModalButton } from "@/components/accounts/account-forms";
import { buttonClass } from "@/components/ui/button";
import { ConfirmActionButton } from "@/components/ui/confirm-action-button";
import { FilterAccordion } from "@/components/ui/filter-accordion";
import { Icon } from "@/components/ui/icon";
import { NoticeToast } from "@/components/ui/notice-toast";
import { PageIntro } from "@/components/ui/page-intro";
import { Pagination } from "@/components/ui/pagination";
import { formatInstant } from "@/lib/format";
import { listRoles } from "@/server/accounts/roles";
import { listUsers, type UserFilters } from "@/server/accounts/users";
import { can, requirePermission } from "@/server/auth/permissions";
import { PAGE_SIZE } from "@/server/reservations/service";
import { saveUserAction, setUserStatusAction } from "./actions";

export const metadata: Metadata = { title: "Users" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

const NOTICES: Record<string, string> = {
  created: "User created. Share the starting password with them; they can change it under My profile.",
  saved: "User saved.",
  disabled: "User disabled and signed out on every device.",
  enabled: "User enabled. They can sign in again.",
};

const fieldBox = "h-[46px] w-full rounded-lg border border-line bg-white px-3 text-[13px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";
const th = "bg-canvas px-4 py-3.5 text-left text-[11.5px] font-semibold text-muted first:pl-6 last:pr-6 lg:sticky lg:top-0 lg:z-10 lg:shadow-[inset_0_-1px_0_var(--color-line)]";
const td = "px-4 py-3 align-middle text-[13px] text-ink first:pl-6 last:pr-6";

function StatusBadge({ active }: { active: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${active ? "bg-green-soft text-green-ink" : "bg-canvas text-muted"}`}>
      <span aria-hidden="true" className="size-1.5 rounded-[3px] bg-current" />
      {active ? "Active" : "Disabled"}
    </span>
  );
}

// P1-USR-01 / 02 / 07: user accounts with one or more roles. Replaces the legacy admin user list.
export default async function UsersPage({ searchParams }: { searchParams: Promise<Search> }) {
  const me = await requirePermission("users.view");
  const sp = await searchParams;
  const filters: UserFilters = {
    q: one(sp.q),
    roleId: Number(one(sp.roleId)) || undefined,
    status: one(sp.status) === "active" || one(sp.status) === "disabled" ? (one(sp.status) as "active" | "disabled") : undefined,
  };
  const [canManage, roles, allRows] = await Promise.all([can(me, "users.manage"), listRoles(), listUsers(filters)]);
  const roleOptions = roles.map((r) => ({ id: r.id, name: r.name, description: r.description }));

  const pageCount = Math.max(1, Math.ceil(allRows.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, Number(one(sp.page)) || 1), pageCount);
  const rows = allRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const hrefFor = (p: number) => {
    const params = new URLSearchParams();
    if (filters.q) params.set("q", filters.q);
    if (filters.roleId) params.set("roleId", String(filters.roleId));
    if (filters.status) params.set("status", filters.status);
    params.set("page", String(p));
    return `/users?${params}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Users"
        actions={
          canManage ? (
            <UserModalButton
              label="New user"
              variant="primary"
              buttonClassName="w-full lg:w-auto"
              title="New user"
              description="The user signs in with this username and starting password."
              action={saveUserAction.bind(null, null)}
              initial={{ status: "active" }}
              initialRoles={[]}
              roles={roleOptions}
              isNew
              isSelf={false}
              submitLabel="Create user"
            />
          ) : null
        }
      />

      <NoticeToast messages={NOTICES} param="notice" />
      <NoticeToast param="error" raw tone="error" />

      <FilterAccordion key={JSON.stringify(filters)} title="Find users" activeCount={[filters.q, filters.roleId, filters.status].filter(Boolean).length}>
        <Form action="/users" scroll={false} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto] lg:items-end">
          <div className="flex flex-col gap-2">
            <label htmlFor="q" className="text-[11.5px] font-semibold text-ink">Name, username or email</label>
            <input id="q" name="q" defaultValue={filters.q} placeholder="Search users…" className={fieldBox} />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="roleId" className="text-[11.5px] font-semibold text-ink">Role</label>
            <select id="roleId" name="roleId" defaultValue={filters.roleId ?? ""} className={fieldBox}>
              <option value="">All roles</option>
              {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="status" className="text-[11.5px] font-semibold text-ink">Status</label>
            <select id="status" name="status" defaultValue={filters.status ?? ""} className={fieldBox}>
              <option value="">All</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button type="submit" className={buttonClass("primary", "flex-1 lg:flex-none")}>
              <Icon name="search-white" size={18} />
              Search
            </button>
            <Link href="/users" scroll={false} className={buttonClass("secondary")}>Reset</Link>
          </div>
        </Form>
      </FilterAccordion>

      <section className="overflow-x-auto rounded-xl border border-line bg-white lg:overflow-clip">
        {rows.length === 0 ? (
          <p className="px-6 py-10 text-center text-[13px] text-muted">No users match these filters.</p>
        ) : (
          <table className="w-full min-w-[900px] border-collapse">
            <thead className="bg-canvas">
              <tr>
                <th className={`${th} w-14`}>#</th>
                <th className={th}>Name</th>
                <th className={th}>Email</th>
                <th className={th}>Roles</th>
                <th className={th}>Last sign-in</th>
                <th className={th}>Status</th>
                {canManage ? <th className={`${th} text-right`}>Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((u, i) => {
                const isSelf = u.id === me.id;
                return (
                  <tr key={u.id} className="border-t border-line">
                    <td className={`${td} font-semibold text-muted`}>{(page - 1) * PAGE_SIZE + i + 1}</td>
                    <td className={td}>
                      <p className="font-semibold">
                        {u.name}
                        {isSelf ? <span className="ml-2 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-dark">You</span> : null}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-muted">@{u.username}</p>
                    </td>
                    <td className={td}>
                      <p className="break-all">{u.email}</p>
                      {u.phone ? <p className="mt-0.5 text-[11.5px] text-muted">{u.phone}</p> : null}
                    </td>
                    <td className={td}>
                      <div className="flex flex-wrap gap-1.5">
                        {u.roles.length ? (
                          u.roles.map((r) => (
                            <span key={r.id} className="rounded-full bg-canvas px-2.5 py-1 text-[11px] font-semibold text-ink">{r.name}</span>
                          ))
                        ) : (
                          <span className="text-muted">No role</span>
                        )}
                      </div>
                    </td>
                    <td className={`${td} text-[12.5px] text-muted`}>{u.lastLoginAt ? formatInstant(u.lastLoginAt) : "Never"}</td>
                    <td className={td}><StatusBadge active={u.status === "active"} /></td>
                    {canManage ? (
                      <td className={`${td} text-right`}>
                        <div className="row-actions flex justify-end gap-2">
                          <UserModalButton
                            label="Edit"
                            icon="pencil"
                            title={`Edit ${u.name}`}
                            action={saveUserAction.bind(null, u.id)}
                            initial={{ name: u.name, username: u.username, email: u.email, phone: u.phone ?? "", status: u.status }}
                            initialRoles={u.roles.map((r) => String(r.id))}
                            roles={roleOptions}
                            isNew={false}
                            isSelf={isSelf}
                            submitLabel="Save changes"
                          />
                          {isSelf ? null : u.status === "active" ? (
                            <ConfirmActionButton
                              action={setUserStatusAction.bind(null, u.id, "disabled")}
                              label="Disable"
                              confirm={{
                                title: "Disable this user?",
                                message: <><span className="font-semibold text-ink">{u.name}</span> can no longer sign in and is signed out on every device now. Their history is kept.</>,
                                confirmLabel: "Disable user",
                                tone: "danger",
                              }}
                            />
                          ) : (
                            <ConfirmActionButton
                              action={setUserStatusAction.bind(null, u.id, "active")}
                              label="Enable"
                              confirm={{ title: "Enable this user?", message: <><span className="font-semibold text-ink">{u.name}</span> can sign in again with their current password.</>, confirmLabel: "Enable user" }}
                            />
                          )}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      {allRows.length > 0 ? <Pagination page={page} pageCount={pageCount} hrefFor={hrefFor} total={allRows.length} pageSize={PAGE_SIZE} itemLabel="users" /> : null}
    </div>
  );
}
