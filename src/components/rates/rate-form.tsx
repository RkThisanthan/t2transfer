"use client";

import { useActionState, useEffect, useRef } from "react";
import type { RateFormState } from "@/app/(app)/rates/actions";
import { buttonClass } from "@/components/ui/button";
import type { LocationGroup } from "@/server/reference-data";

type Action = (prev: RateFormState, formData: FormData) => Promise<RateFormState>;
export type RateModalHandlers = { onCancel: () => void; onDone: (notice?: string) => void };

// Same list as RATE_TIERS on the server (3 = the shared 1–3 passenger price).
const TIERS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
const tierLabel = (t: number) => (t === 3 ? "1to3" : `${t}P`);

const control =
  "h-[46px] w-full rounded-lg border bg-white px-3 text-[14px] text-ink outline-none placeholder:text-muted focus:border-brand focus:ring-2 focus:ring-brand/20";

function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="text-[12px] font-semibold text-ink">{label}</label>
      {children}
      {error ? <p id={`${id}-error`} className="text-[12px] text-danger">{error}</p> : null}
    </div>
  );
}

/** P1-RAT-01/02: one-way route, Business surcharge and a price per passenger tier; "Two way" also saves 2 ×. Lives in a modal. */
export function RateForm({
  action,
  initial,
  locationGroups,
  submitLabel,
  modal,
}: {
  action: Action;
  initial: Record<string, string>;
  locationGroups: LocationGroup[];
  submitLabel: string;
  modal: RateModalHandlers;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const values = state.values ?? initial;
  const errors = state.errors ?? {};

  // Close the modal once the server confirms the save (once per result).
  const handled = useRef<RateFormState | null>(null);
  useEffect(() => {
    if (state.done && handled.current !== state) {
      handled.current = state;
      modal.onDone(state.notice);
    }
  }, [state, modal]);

  const props = (name: string) => ({
    id: name,
    name,
    defaultValue: values[name] ?? "",
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
    className: `${control} ${errors[name] ? "border-danger" : "border-line"}`,
  });

  const locationSelect = (name: string, placeholder: string) => (
    <select {...props(name)}>
      <option value="">{placeholder}</option>
      {locationGroups.map((g) => (
        <optgroup key={g.typeName} label={g.typeName}>
          {g.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </optgroup>
      ))}
    </select>
  );

  return (
    <form action={formAction} noValidate className="flex flex-col gap-6">
      {state.formError ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-[13px] text-danger">{state.formError}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="pickupLocationId" label="Pickup location" error={errors.pickupLocationId}>{locationSelect("pickupLocationId", "Select pickup location")}</Field>
        <Field id="dropLocationId" label="Drop location" error={errors.dropLocationId}>{locationSelect("dropLocationId", "Select drop location")}</Field>
        <Field id="businessSurcharge" label="Business surcharge, one way (EUR)" error={errors.businessSurcharge}>
          <input {...props("businessSurcharge")} type="number" min="0" step="0.01" inputMode="decimal" />
        </Field>
        <label htmlFor="twoWay" className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-3 sm:mt-6">
          <input id="twoWay" name="twoWay" type="checkbox" defaultChecked={values.twoWay === "on"} className="mt-0.5 size-4 accent-[var(--color-brand)]" />
          <span className="flex flex-col gap-0.5">
            <span className="text-[13px] font-semibold text-ink">Two way</span>
            <span className="text-[12px] text-muted">Also save the round trip automatically at double these prices.</span>
          </span>
        </label>
      </div>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-[12px] font-semibold text-ink">
          One-way price per passenger group (EUR) <span className="font-normal text-muted">· leave empty if not offered</span>
        </legend>
        {errors.prices ? <p className="text-[12px] text-danger">{errors.prices}</p> : null}
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {TIERS.map((t) => {
            const name = `price_${t}`;
            return (
              <div key={t} className="flex flex-col gap-1.5 rounded-lg bg-canvas p-2.5">
                <label htmlFor={name} className="text-[12px] font-medium text-muted">{tierLabel(t)}</label>
                <input {...props(name)} type="number" min="0" step="0.01" inputMode="decimal" className={`${props(name).className} h-10`} />
                {errors[name] ? <p className="text-[11px] text-danger">{errors[name]}</p> : null}
              </div>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={modal.onCancel} className={buttonClass("secondary")}>Cancel</button>
        <button type="submit" disabled={pending} className={buttonClass("primary", "sm:min-w-40")}>
          {pending ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}
