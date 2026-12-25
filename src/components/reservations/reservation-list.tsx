import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { RouteLine } from "@/components/ui/route-line";
import { formatInstant, formatLocal, SITE_LABELS, TRIP_LABELS, VEHICLE_LABELS } from "@/lib/format";
import type { ReservationLeg } from "@/server/db/schema";
import type { ReservationWithLegs } from "@/server/reservations/service";
import { DeleteReservationButton, RestoreReservationButton } from "./delete-button";
import { DepartureLeg, OutboundLeg } from "./leg-summary";
import { StatusBadge } from "./status-badge";

type Props = {
  items: ReservationWithLegs[];
  names: Map<number, string>;
  canEdit: boolean;
  canDelete: boolean;
  deleteAction: (id: number) => Promise<void>;
  restoreAction: (id: number) => Promise<void>;
  /** Number of the first row on this page (page 2 with 20 per page starts at 21). */
  startNumber?: number;
};

const fullName = (r: ReservationWithLegs) => [r.title, r.firstName, r.lastName].filter(Boolean).join(" ");

/** List rows show the place name; the full address is in the details. */
const shortPlace = (names: Map<number, string>, id: number | null, address: string | null) => (id && names.get(id)) || address || "Not set";

/** When the transfer happens: landing time for arrivals, pickup time for the others. */
const legTime = (leg: ReservationLeg) => formatLocal(leg.kind === "arrival" ? leg.flightAt : leg.pickupAt);

// Header and rows are separate grids, so both use the same fixed columns to stay aligned.
// Table layout from xl (1280px) because the sidebar takes 248px.
const COLUMNS =
  "xl:grid xl:grid-cols-[28px_120px_minmax(0,1fr)_minmax(0,1.6fr)_150px_100px_32px] xl:gap-4 2xl:grid-cols-[32px_150px_minmax(0,1fr)_minmax(0,1.6fr)_190px_120px_32px] 2xl:gap-6";

// Figma "Reservation results" (5:3960). Each row is a <details>, so it expands without JavaScript.
export function ReservationList({ items, names, canEdit, canDelete, deleteAction, restoreAction, startNumber = 1 }: Props) {
  return (
    // overflow-clip (not overflow-hidden) keeps the rounded corners without breaking the sticky column header.
    <section aria-labelledby="list-heading" className="overflow-clip rounded-xl border-line xl:border xl:bg-white">
      <div className="flex items-center justify-between py-[18px] xl:px-6">
        <h2 id="list-heading" className="text-[15px] font-bold text-ink">Reservation list</h2>
      </div>

      {/* Column header stays visible while scrolling through the list (desktop only; mobile shows cards). */}
      <div className={`sticky top-0 z-10 hidden border-b border-line bg-canvas px-6 py-3.5 text-[11.5px] font-semibold text-muted ${COLUMNS}`}>
        <span>#</span>
        <span>Booking</span>
        <span>Customer</span>
        <span>Journey</span>
        <span>Date and time</span>
        <span>Status</span>
        <span className="sr-only">Details</span>
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl border border-line bg-white px-6 py-10 text-center text-[13px] text-muted xl:rounded-none xl:border-0">
          No reservations match these filters.
        </p>
      ) : (
        <ul className="flex flex-col gap-4 xl:gap-0">
          {items.map((r, i) => {
            const outbound = r.legs.find((l) => l.kind !== "departure");
            const departure = r.legs.find((l) => l.kind === "departure");
            const first = outbound ?? departure;
            const deleted = Boolean(r.deletedAt);
            return (
              <li key={r.id} className="overflow-hidden rounded-xl border border-line bg-white xl:rounded-none xl:border-0 xl:border-b">
                <details open={i === 0} className="group">
                  <summary className={`cursor-pointer list-none p-4 hover:bg-footer xl:items-center xl:px-6 xl:py-4 [&::-webkit-details-marker]:hidden ${COLUMNS}`}>
                    {/* Row number (desktop column) */}
                    <span className="hidden text-[12.5px] text-muted xl:block">{startNumber + i}</span>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-col gap-1">
                        <Link href={`/reservations/${r.id}`} className="text-[13px] font-semibold text-brand-dark hover:underline">
                          {r.reference}
                        </Link>
                        <span className="text-[11.5px] text-muted">{SITE_LABELS[r.site]}, {VEHICLE_LABELS[r.vehicleClass]}</span>
                      </div>
                      <span className="xl:hidden"><StatusBadge status={r.status} deleted={deleted} /></span>
                    </div>
                    <p className="mt-3 text-[13px] font-semibold break-words text-ink xl:mt-0">{fullName(r)}</p>
                    {first ? (
                      <RouteLine
                        truncate
                        pickup={shortPlace(names, first.pickupLocationId, first.pickupAddress)}
                        drop={shortPlace(names, first.dropLocationId, first.dropAddress)}
                        className="mt-3 xl:mt-0"
                      />
                    ) : (
                      <span className="text-[12.5px] text-muted">No journey</span>
                    )}
                    <div className="mt-3 flex flex-col gap-1 xl:mt-0">
                      <span className="text-[13px] font-semibold text-ink">{first ? legTime(first) : "—"}</span>
                      <span className="text-[11.5px] text-muted">
                        {outbound && departure ? `Return ${legTime(departure)}` : TRIP_LABELS[r.tripType]}
                      </span>
                    </div>
                    <span className="hidden xl:block"><StatusBadge status={r.status} deleted={deleted} /></span>
                    {/* Expand / collapse arrow (the whole row toggles; the label is for screen readers) */}
                    <span className="hidden size-8 items-center justify-center justify-self-end rounded-full border border-line text-brand-dark transition-colors group-hover:border-brand group-hover:bg-brand-soft group-open:bg-brand-soft xl:flex">
                      <span className="sr-only group-open:hidden">Show details</span>
                      <span className="sr-only hidden group-open:inline">Hide details</span>
                      <Icon name="chevron-up" size={16} className="rotate-180 transition-transform duration-200 group-open:rotate-0" />
                    </span>
                  </summary>

                  <div className="flex flex-col gap-6 border-t border-line p-4 xl:flex-row xl:gap-8 xl:p-6">
                    <OutboundLeg leg={outbound} names={names} />
                    <div aria-hidden="true" className="h-px bg-line xl:h-auto xl:w-px" />
                    <DepartureLeg leg={departure} names={names} />
                  </div>

                  <div className="flex flex-col gap-3 bg-footer p-4 xl:flex-row xl:items-center xl:justify-between xl:px-6">
                    <p className="text-[11.5px] text-muted">Booking ID {r.id}, created {formatInstant(r.createdAt)}</p>
                    <div className="grid grid-cols-2 gap-2 xl:flex">
                      <ButtonLink href={`/reservations/${r.id}`} icon="external-link" className="w-full xl:w-auto">View</ButtonLink>
                      {canEdit && !deleted ? (
                        <ButtonLink href={`/reservations/${r.id}/edit`} icon="pencil" className="w-full xl:w-auto">Edit</ButtonLink>
                      ) : null}
                      {canDelete && !deleted ? <DeleteReservationButton action={deleteAction.bind(null, r.id)} reference={r.reference} /> : null}
                      {canDelete && deleted ? <RestoreReservationButton action={restoreAction.bind(null, r.id)} /> : null}
                    </div>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
