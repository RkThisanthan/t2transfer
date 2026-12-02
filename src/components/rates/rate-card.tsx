"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { RateFormState } from "@/app/(app)/rates/actions";
import { buttonClass } from "@/components/ui/button";
import { ConfirmActionButton } from "@/components/ui/confirm-action-button";
import { Icon, type IconName } from "@/components/ui/icon";
import { Modal } from "@/components/ui/modal";
import type { LocationGroup } from "@/server/reference-data";
import { RateForm } from "./rate-form";

type Action = (prev: RateFormState, formData: FormData) => Promise<RateFormState>;

export type RateCardData = {
  id: number;
  pickupName: string;
  dropName: string;
  tripType: "one_way" | "round_trip";
  businessSurcharge: number;
  prices: Partial<Record<number, number>>;
  pickupLocationId: number;
  dropLocationId: number;
};

const TIERS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
const tierLabel = (t: number) => (t === 3 ? "1to3" : `${t}P`);
const TRIP_LABEL = { one_way: "One way", round_trip: "Round trip" } as const;
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

/** "80–270" over the 4P–24P tiers that have a price. */
function range(prices: Partial<Record<number, number>>) {
  const list = TIERS.map((t) => (t > 3 ? prices[t] ?? 0 : 0)).filter((p) => p > 0);
  if (!list.length) return "—";
  const min = Math.min(...list);
  const max = Math.max(...list);
  return min === max ? fmt(min) : `${fmt(min)}–${fmt(max)}`;
}

export function rateFormValues(r: RateCardData): Record<string, string> {
  const values: Record<string, string> = {
    pickupLocationId: String(r.pickupLocationId),
    dropLocationId: String(r.dropLocationId),
    tripType: r.tripType,
    businessSurcharge: String(r.businessSurcharge),
  };
  for (const t of TIERS) if ((r.prices[t] ?? 0) > 0) values[`price_${t}`] = String(r.prices[t]);
  return values;
}

/** Button + modal with the rate form, for "Create Rates" and each card's "Edit". */
export function RateModalButton({
  label,
  icon,
  variant = "secondary",
  className,
  title,
  action,
  initial,
  submitLabel,
  locationGroups,
}: {
  label: string;
  icon?: IconName;
  variant?: "primary" | "secondary";
  className?: string;
  title: string;
  action: Action;
  initial: Record<string, string>;
  submitLabel: string;
  locationGroups: LocationGroup[];
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={buttonClass(variant, className)}>
        {icon ? <Icon name={icon} size={18} /> : null}
        {label}
      </button>
      <Modal open={open} title={title} onClose={() => setOpen(false)} width="max-w-4xl">
        <RateForm
          action={action}
          initial={initial}
          locationGroups={locationGroups}
          submitLabel={submitLabel}
          modal={{
            onCancel: () => setOpen(false),
            onDone: (notice) => {
              setOpen(false);
              router.replace(`/rates?notice=${notice ?? "saved"}`, { scroll: false });
            },
          }}
        />
      </Modal>
    </>
  );
}

function Route({ pickup, drop }: { pickup: string; drop: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <p className="flex items-center gap-2.5 text-[15px] leading-[1.5] font-semibold text-ink">
        <Icon name="plane-landing-17" size={17} />
        <span className="min-w-0 break-words">{pickup}</span>
      </p>
      <p className="flex items-center gap-2.5 text-[15px] leading-[1.5] font-semibold text-ink">
        <Icon name="map-pin-17" size={17} />
        <span className="min-w-0 break-words">{drop}</span>
      </p>
    </div>
  );
}

function Overview({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="text-[14px] font-semibold text-ink">{value}</p>
    </div>
  );
}

/** Figma "Rate summary" (5:4214) collapsed, "Expanded route rate" (5:4117) open. */
export function RateCard({
  rate,
  defaultOpen,
  canManage,
  saveAction,
  deleteAction,
  locationGroups,
}: {
  rate: RateCardData;
  defaultOpen: boolean;
  canManage: boolean;
  saveAction: Action;
  deleteAction: () => Promise<void>;
  locationGroups: LocationGroup[];
}) {
  const [open, setOpen] = useState(defaultOpen);
  const trip = TRIP_LABEL[rate.tripType];

  return (
    <article className="flex flex-col gap-6 rounded-xl border border-line bg-white p-4 lg:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-7">
        <Route pickup={rate.pickupName} drop={rate.dropName} />

        {!open ? (
          <div className="grid grid-cols-4 gap-4 lg:flex lg:w-[450px] lg:gap-8">
            <Overview label="Business" value={fmt(rate.businessSurcharge)} />
            <Overview label="1to3" value={rate.prices[3] ? fmt(rate.prices[3]) : "—"} />
            <Overview label="4P–24P" value={range(rate.prices)} />
            <Overview label="Trip" value={trip} />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {open ? (
            <button type="button" onClick={() => setOpen(false)} aria-expanded="true" className="flex h-11 items-center gap-2 px-2 text-[12px] font-semibold text-brand-dark">
              Hide rates
              <Icon name="chevron-up" size={16} />
            </button>
          ) : (
            <button type="button" onClick={() => setOpen(true)} aria-expanded="false" className={buttonClass("secondary")}>
              <Icon name="chevron-down" size={18} />
              View rates
            </button>
          )}
          {canManage ? (
            <>
              <RateModalButton
                label="Edit"
                icon="pencil"
                title={`Edit rate: ${rate.pickupName} → ${rate.dropName}`}
                action={saveAction}
                initial={rateFormValues(rate)}
                submitLabel="Save changes"
                locationGroups={locationGroups}
              />
              <ConfirmActionButton
                action={deleteAction}
                label="Delete"
                variant="danger"
                icon="trash-2"
                confirm={{
                  title: "Delete this rate?",
                  message: (
                    <>
                      The {trip.toLowerCase()} rate from <span className="font-semibold text-ink">{rate.pickupName}</span> to{" "}
                      <span className="font-semibold text-ink">{rate.dropName}</span> will be removed. Bookings already made keep their prices.
                    </>
                  ),
                  confirmLabel: "Delete rate",
                  tone: "danger",
                }}
              />
            </>
          ) : null}
        </div>
      </div>

      {open ? (
        <>
          <div aria-hidden="true" className="h-px bg-line" />
          <dl className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            <div className="flex flex-col gap-2 rounded-lg bg-brand-soft p-3.5">
              <dt className="text-[12px] font-medium text-brand-dark">Business</dt>
              <dd className="text-[20px] text-ink">{fmt(rate.businessSurcharge)}</dd>
            </div>
            {TIERS.map((t) => (
              <div key={t} className="flex flex-col gap-2 rounded-lg bg-canvas p-3.5">
                <dt className="text-[12px] font-medium text-muted">{tierLabel(t)}</dt>
                <dd className="text-[20px] text-ink">{rate.prices[t] ? fmt(rate.prices[t]) : <span className="text-muted">—</span>}</dd>
              </div>
            ))}
            <div className="flex flex-col gap-2 rounded-lg bg-green-soft p-3.5 text-green-ink">
              <dt className="text-[12px]">Trip</dt>
              <dd className="text-[20px]">{trip}</dd>
            </div>
          </dl>
        </>
      ) : null}
    </article>
  );
}
