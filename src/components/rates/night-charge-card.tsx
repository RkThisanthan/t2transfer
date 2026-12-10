"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState } from "react";
import type { RateFormState } from "@/app/(app)/rates/actions";
import { buttonClass } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import { formatMoney } from "@/lib/format";

type Action = (prev: RateFormState, formData: FormData) => Promise<RateFormState>;
type NightCharge = { amount: number; start: string; end: string };

const control =
  "h-[46px] w-full rounded-lg border bg-white px-3 text-[14px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

function NightChargeForm({ action, initial, onCancel, onDone }: { action: Action; initial: NightCharge; onCancel: () => void; onDone: (notice?: string) => void }) {
  const [state, formAction, pending] = useActionState(action, {});
  const values = state.values ?? { amount: String(initial.amount), start: initial.start, end: initial.end };
  const errors = state.errors ?? {};

  // Close the modal once the server confirms the save (once per result).
  const handled = useRef<RateFormState | null>(null);
  useEffect(() => {
    if (state.done && handled.current !== state) {
      handled.current = state;
      onDone(state.notice);
    }
  }, [state, onDone]);

  const field = (name: "amount" | "start" | "end", label: string, type: "number" | "time") => (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={`night-${name}`} className="text-[12px] font-semibold text-ink">{label}</label>
      <input
        id={`night-${name}`}
        name={name}
        type={type}
        defaultValue={values[name] ?? ""}
        {...(type === "number" ? { min: "0", step: "0.01", inputMode: "decimal" as const } : {})}
        aria-invalid={errors[name] ? true : undefined}
        className={`${control} ${errors[name] ? "border-danger" : "border-line"}`}
      />
      {errors[name] ? <p className="text-[12px] text-danger">{errors[name]}</p> : null}
    </div>
  );

  return (
    <form action={formAction} noValidate className="flex flex-col gap-6">
      {state.formError ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-[13px] text-danger">{state.formError}</p> : null}
      <div className="grid gap-4 sm:grid-cols-3">
        {field("amount", "Price per transfer (EUR)", "number")}
        {field("start", "From (Paris time)", "time")}
        {field("end", "Until (Paris time)", "time")}
      </div>
      <p className="text-[12px] text-muted">
        The window may pass midnight, e.g. 21:00 until 06:00. A transfer at the “From” time is charged; one at the “Until” time is not. Set the price to 0 to stop charging.
      </p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCancel} className={buttonClass("secondary")}>Cancel</button>
        <button type="submit" disabled={pending} className={buttonClass("primary", "sm:min-w-40")}>{pending ? "Saving…" : "Save night charge"}</button>
      </div>
    </form>
  );
}

/** Night charge setting on the Rates page (P1-RAT-04): one price and time window for all routes. */
export function NightChargeCard({ value, canManage, action }: { value: NightCharge; canManage: boolean; action: Action }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const active = value.amount > 0;

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-white p-4 sm:flex-row sm:items-center sm:justify-between lg:p-6">
      <div className="flex min-w-0 flex-col gap-1.5">
        <h2 className="text-[16px] text-ink">Night charge</h2>
        <p className="text-[14px] text-ink">
          {active ? (
            <>
              <span className="font-semibold">{formatMoney(value.amount)}</span> per transfer between{" "}
              <span className="font-semibold">{value.start}</span> and <span className="font-semibold">{value.end}</span> (Paris time)
            </>
          ) : (
            <span className="text-muted">No night charge</span>
          )}
        </p>
        <p className="text-[12px] text-muted">
          Added automatically to website bookings and “Calculate from rates”. Arrivals use the flight landing time, departures and single transfers the pickup time.
        </p>
      </div>
      {canManage ? (
        <>
          <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "shrink-0")}>
            <Icon name="pencil" size={18} />
            Edit night charge
          </button>
          <Modal open={open} title="Night charge" description="One price and time window for every route." onClose={() => setOpen(false)}>
            <NightChargeForm
              action={action}
              initial={value}
              onCancel={() => setOpen(false)}
              onDone={(notice) => {
                setOpen(false);
                router.replace(`/rates?notice=${notice ?? "night-saved"}`, { scroll: false });
              }}
            />
          </Modal>
        </>
      ) : null}
    </section>
  );
}
