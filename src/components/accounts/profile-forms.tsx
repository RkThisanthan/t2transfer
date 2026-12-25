"use client";

import { useActionState, useEffect, useRef } from "react";
import type { ProfileFormState } from "@/app/(app)/profile/actions";
import { buttonClass } from "@/components/ui/button";
import { toast, useFormErrorToast } from "@/components/ui/toast";

type Action = (prev: ProfileFormState, formData: FormData) => Promise<ProfileFormState>;

const control = "h-[46px] w-full rounded-lg border bg-white px-3 text-[13px] text-ink outline-none placeholder:text-muted focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:bg-canvas disabled:text-muted";

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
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

const props = (name: string, errors: Record<string, string>) => ({
  id: name,
  name,
  "aria-invalid": errors[name] ? true : undefined,
  "aria-describedby": errors[name] ? `${name}-error` : undefined,
  className: `${control} ${errors[name] ? "border-danger" : "border-line"}`,
});

function useSuccessToast(state: ProfileFormState, message: string, after?: () => void) {
  const last = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (state.done && state.done !== last.current) {
      last.current = state.done;
      toast("success", message);
      after?.();
    }
  }, [state, message, after]);
}

export function ProfileForm({ action, initial, username }: { action: Action; initial: Record<string, string>; username: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  useFormErrorToast(state);
  useSuccessToast(state, "Profile saved.");
  const values = state.values ?? initial;
  const errors = state.errors ?? {};
  return (
    <form action={formAction} noValidate className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="name" label="Full name" error={errors.name}>
          <input {...props("name", errors)} defaultValue={values.name} autoComplete="name" />
        </Field>
        <Field id="username" label="Username" hint="changed by a Super Admin">
          <input id="username" value={username} disabled readOnly className={`${control} border-line`} />
        </Field>
        <Field id="email" label="Email" error={errors.email}>
          <input {...props("email", errors)} type="email" defaultValue={values.email} autoComplete="email" />
        </Field>
        <Field id="phone" label="Phone" hint="optional" error={errors.phone}>
          <input {...props("phone", errors)} type="tel" defaultValue={values.phone} autoComplete="tel" />
        </Field>
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={pending} className={buttonClass("primary", "w-full sm:w-auto sm:min-w-40")}>{pending ? "Saving…" : "Save profile"}</button>
      </div>
    </form>
  );
}

export function PasswordForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});
  const formRef = useRef<HTMLFormElement>(null);
  useFormErrorToast(state);
  useSuccessToast(state, "Password changed. You stay signed in here; other devices were signed out.", () => formRef.current?.reset());
  const errors = state.errors ?? {};
  return (
    <form ref={formRef} action={formAction} noValidate className="flex flex-col gap-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="currentPassword" label="Current password" error={errors.currentPassword}>
          <input {...props("currentPassword", errors)} type="password" autoComplete="current-password" />
        </Field>
        <Field id="newPassword" label="New password" hint="at least 12 characters" error={errors.newPassword}>
          <input {...props("newPassword", errors)} type="password" autoComplete="new-password" />
        </Field>
        <Field id="confirmPassword" label="Repeat new password" error={errors.confirmPassword}>
          <input {...props("confirmPassword", errors)} type="password" autoComplete="new-password" />
        </Field>
      </div>
      <div className="flex justify-end">
        <button type="submit" disabled={pending} className={buttonClass("primary", "w-full sm:w-auto sm:min-w-40")}>{pending ? "Changing…" : "Change password"}</button>
      </div>
    </form>
  );
}
