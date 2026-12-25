"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import type { AccountFormState } from "@/app/(app)/users/actions";
import { buttonClass } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { useFormErrorToast } from "@/components/ui/toast";
import { AVAILABLE_PERMISSION_GROUPS, AVAILABLE_PERMISSION_KEYS } from "@/lib/permission-labels";

type Action = (prev: AccountFormState, formData: FormData) => Promise<AccountFormState>;
type Handlers = { onCancel: () => void; onDone: (notice?: string) => void };

const control =
  "h-[46px] w-full rounded-lg border bg-white px-3 text-[13px] text-ink outline-none placeholder:text-muted focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:bg-canvas disabled:text-muted";

function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="text-[11.5px] font-semibold text-ink">
        {label}
        {hint ? <span className="font-normal text-muted"> ({hint})</span> : null}
      </label>
      {children}
      {error ? <p id={`${id}-error`} className="text-[11.5px] text-danger">{error}</p> : null}
    </div>
  );
}

const inputProps = (name: string, values: Record<string, string>, errors: Record<string, string>) => ({
  id: name,
  name,
  defaultValue: values[name] ?? "",
  "aria-invalid": errors[name] ? true : undefined,
  "aria-describedby": errors[name] ? `${name}-error` : undefined,
  className: `${control} ${errors[name] ? "border-danger" : "border-line"}`,
});

/** Shared behaviour: toast on error, close the modal once the server confirms the save. */
function useAccountForm(action: Action, handlers: Handlers) {
  const [state, formAction, pending] = useActionState(action, {});
  const handled = useRef<AccountFormState | null>(null);
  useEffect(() => {
    if (state.done && handled.current !== state) {
      handled.current = state;
      handlers.onDone(state.notice);
    }
  }, [state, handlers]);
  useFormErrorToast(state);
  return { state, formAction, pending };
}

function Buttons({ pending, submitLabel, onCancel }: { pending: boolean; submitLabel: string; onCancel: () => void }) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" onClick={onCancel} className={buttonClass("secondary")}>Cancel</button>
      <button type="submit" disabled={pending} className={buttonClass("primary", "sm:min-w-40")}>
        {pending ? "Saving…" : submitLabel}
      </button>
    </div>
  );
}

const tick = "size-4 shrink-0 rounded border-line accent-[var(--color-brand)]";

// --- User form ---------------------------------------------------------------------

export type RoleOption = { id: number; name: string; description: string | null };

function UserForm({
  action,
  initial,
  initialRoles,
  roles,
  isNew,
  isSelf,
  submitLabel,
  handlers,
}: {
  action: Action;
  initial: Record<string, string>;
  initialRoles: string[];
  roles: RoleOption[];
  isNew: boolean;
  isSelf: boolean;
  submitLabel: string;
  handlers: Handlers;
}) {
  const { state, formAction, pending } = useAccountForm(action, handlers);
  const values = state.values ?? initial;
  const errors = state.errors ?? {};
  const checked = new Set(state.checked ?? initialRoles);
  return (
    <form action={formAction} noValidate className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label="Full name" error={errors.name}>
          <input {...inputProps("name", values, errors)} autoComplete="off" autoFocus />
        </Field>
        <Field id="username" label="Username" hint="used to sign in" error={errors.username}>
          <input {...inputProps("username", values, errors)} autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </Field>
        <Field id="email" label="Email" error={errors.email}>
          <input {...inputProps("email", values, errors)} type="email" autoComplete="off" />
        </Field>
        <Field id="phone" label="Phone" hint="optional" error={errors.phone}>
          <input {...inputProps("phone", values, errors)} type="tel" autoComplete="off" />
        </Field>
        <Field id="status" label="Status" error={errors.status}>
          {/* You can't disable yourself; the server checks this too. */}
          <select {...inputProps("status", values, errors)} disabled={isSelf}>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>
          {isSelf ? <input type="hidden" name="status" value="active" /> : null}
        </Field>
        <Field id="password" label={isNew ? "Starting password" : "New password"} hint={isNew ? "at least 12 characters" : "leave empty to keep"} error={errors.password}>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password ? "password-error" : undefined}
            className={`${control} ${errors.password ? "border-danger" : "border-line"}`}
          />
        </Field>
      </div>
      {!isNew ? <p className="-mt-3 text-[11.5px] text-muted">Disabling the account or setting a new password signs this user out on every device.</p> : null}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[11.5px] font-semibold text-ink">
          Roles <span className="font-normal text-muted">· permissions add up across roles</span>
        </legend>
        <div className={`grid gap-2 sm:grid-cols-2 ${errors.roleIds ? "rounded-lg ring-1 ring-danger" : ""}`}>
          {roles.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 hover:bg-footer has-[:checked]:border-brand has-[:checked]:bg-brand-soft/60">
              <input type="checkbox" name="roleIds" value={r.id} defaultChecked={checked.has(String(r.id))} className={`${tick} mt-0.5`} />
              <span className="flex flex-col gap-0.5">
                <span className="text-[12.5px] font-semibold text-ink">{r.name}</span>
                {r.description ? <span className="text-[11.5px] text-muted">{r.description}</span> : null}
              </span>
            </label>
          ))}
        </div>
        {errors.roleIds ? <p className="text-[11.5px] text-danger">{errors.roleIds}</p> : null}
      </fieldset>

      <Buttons pending={pending} submitLabel={submitLabel} onCancel={handlers.onCancel} />
    </form>
  );
}

// --- Role form -----------------------------------------------------------------------

function RoleForm({
  action,
  initial,
  initialPermissions,
  isSuperAdmin,
  submitLabel,
  handlers,
}: {
  action: Action;
  initial: Record<string, string>;
  initialPermissions: string[];
  isSuperAdmin: boolean;
  submitLabel: string;
  handlers: Handlers;
}) {
  const { state, formAction, pending } = useAccountForm(action, handlers);
  const values = state.values ?? initial;
  const errors = state.errors ?? {};
  const checked = new Set(state.checked ?? initialPermissions);
  const formRef = useRef<HTMLFormElement>(null);

  // "Tick all / none" per module.
  const setGroup = (module: string, on: boolean) => {
    formRef.current?.querySelectorAll<HTMLInputElement>(`input[data-module="${module}"]`).forEach((el) => (el.checked = on));
  };

  return (
    <form ref={formRef} action={formAction} noValidate className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label="Role name" error={errors.name}>
          <input {...inputProps("name", values, errors)} autoComplete="off" autoFocus />
        </Field>
        <Field id="description" label="Description" hint="optional" error={errors.description}>
          <input {...inputProps("description", values, errors)} autoComplete="off" />
        </Field>
      </div>

      {isSuperAdmin ? (
        <p className="rounded-lg bg-brand-soft px-4 py-3 text-[12.5px] text-brand-dark">Super Admin always has every permission, including new ones, so there is nothing to tick.</p>
      ) : (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-[11.5px] font-semibold text-ink">Permissions</legend>
          <div className="grid gap-3 md:grid-cols-2">
            {AVAILABLE_PERMISSION_GROUPS.map((g) => (
              <div key={g.module} className="rounded-lg border border-line p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-[12.5px] font-extrabold text-ink">{g.label}</p>
                  {/* Tick all / clear all permissions in this module */}
                  <span className="flex gap-1">
                    <button type="button" onClick={() => setGroup(g.module, true)} aria-label={`Tick all ${g.label} permissions`} title="Tick all" className="flex size-7 items-center justify-center rounded-md text-brand-dark hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand">
                      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 7 17l-5-5" /><path d="m22 10-7.5 7.5L13 16" /></svg>
                    </button>
                    <button type="button" onClick={() => setGroup(g.module, false)} aria-label={`Clear all ${g.label} permissions`} title="Clear all" className="flex size-7 items-center justify-center rounded-md text-brand-dark hover:bg-brand-soft focus-visible:outline-2 focus-visible:outline-brand">
                      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6 6 18" /><path d="m6 6 12 12" /></svg>
                    </button>
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {g.items.map((p) => (
                    <label key={p.key} className="flex cursor-pointer items-center gap-2.5 rounded-md px-1 py-1 text-[12.5px] text-ink hover:bg-footer">
                      <input type="checkbox" name="permissionKeys" value={p.key} data-module={g.module} defaultChecked={checked.has(p.key)} className={tick} />
                      {p.label}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {/* Ticks for modules not built yet are hidden but kept, so saving does not remove them. */}
          {[...checked].filter((k) => !AVAILABLE_PERMISSION_KEYS.has(k)).map((k) => <input key={k} type="hidden" name="permissionKeys" value={k} />)}
          {errors.permissionKeys ? <p className="text-[11.5px] text-danger">{errors.permissionKeys}</p> : null}
        </fieldset>
      )}

      <Buttons pending={pending} submitLabel={submitLabel} onCancel={handlers.onCancel} />
    </form>
  );
}

// --- Buttons that open the forms in a modal ------------------------------------------------

type Trigger = { label: string; variant?: "primary" | "secondary"; icon?: IconName; buttonClassName?: string; title: string; description?: string; submitLabel: string; action: Action; initial: Record<string, string> };

function useModal(base: "/users" | "/roles") {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const handlers: Handlers = {
    onCancel: () => setOpen(false),
    onDone: (notice) => {
      setOpen(false);
      router.replace(notice ? `${base}?notice=${notice}` : base, { scroll: false });
    },
  };
  return { open, setOpen, handlers };
}

function TriggerButton({ label, variant = "secondary", icon, className, onClick }: { label: string; variant?: "primary" | "secondary"; icon?: IconName; className?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={buttonClass(variant, className)}>
      {icon ? <Icon name={icon} size={18} /> : null}
      {label}
    </button>
  );
}

export function UserModalButton({ roles, initialRoles, isNew, isSelf, ...p }: Trigger & { roles: RoleOption[]; initialRoles: string[]; isNew: boolean; isSelf: boolean }) {
  const { open, setOpen, handlers } = useModal("/users");
  return (
    <>
      <TriggerButton label={p.label} variant={p.variant} icon={p.icon} className={p.buttonClassName} onClick={() => setOpen(true)} />
      <Modal open={open} title={p.title} description={p.description} onClose={() => setOpen(false)} width="max-w-2xl">
        {open ? (
          <UserForm action={p.action} initial={p.initial} initialRoles={initialRoles} roles={roles} isNew={isNew} isSelf={isSelf} submitLabel={p.submitLabel} handlers={handlers} />
        ) : null}
      </Modal>
    </>
  );
}

export function RoleModalButton({ initialPermissions, isSuperAdmin, ...p }: Trigger & { initialPermissions: string[]; isSuperAdmin: boolean }) {
  const { open, setOpen, handlers } = useModal("/roles");
  return (
    <>
      <TriggerButton label={p.label} variant={p.variant} icon={p.icon} className={p.buttonClassName} onClick={() => setOpen(true)} />
      <Modal open={open} title={p.title} description={p.description} onClose={() => setOpen(false)} width="max-w-4xl">
        {open ? (
          <RoleForm action={p.action} initial={p.initial} initialPermissions={initialPermissions} isSuperAdmin={isSuperAdmin} submitLabel={p.submitLabel} handlers={handlers} />
        ) : null}
      </Modal>
    </>
  );
}
