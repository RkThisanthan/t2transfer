import { Icon, type IconName } from "@/components/ui/icon";
import { RouteLine } from "@/components/ui/route-line";
import { formatLocal } from "@/lib/format";
import type { ReservationLeg } from "@/server/db/schema";

type Names = Map<number, string>;

export function place(names: Names, locationId: number | null, address: string | null): string {
  const name = locationId ? names.get(locationId) ?? `Location #${locationId}` : "";
  if (name && address) return `${name} - ${address}`;
  return name || address || "Not set";
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
      <p className="text-[11.5px] text-muted">{label}</p>
      <p className="text-[13px] leading-[1.5] font-medium break-words text-ink">{value}</p>
    </div>
  );
}

function Leg({ title, icon, leg, names, empty, children }: { title: string; icon: IconName; leg: ReservationLeg | undefined; names: Names; empty: string; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-1 flex-col gap-5">
      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        <Icon name={icon} size={18} />
        {title}
      </h3>
      {leg ? (
        <>
          <RouteLine
            pickup={place(names, leg.pickupLocationId, leg.pickupAddress)}
            drop={place(names, leg.dropLocationId, leg.dropAddress)}
            className="font-medium"
          />
          <div className="flex flex-wrap gap-4">{children}</div>
        </>
      ) : (
        <p className="text-[12.5px] leading-[1.5] text-muted">{empty}</p>
      )}
    </section>
  );
}

const flight = (leg: ReservationLeg, word: "from" | "to") => [leg.flightNo, leg.flightCity && `${word} ${leg.flightCity}`].filter(Boolean).join(" ") || "—";

/** Figma "Outbound journey" column (5:3986): used for the arrival leg or a single transfer. */
export function OutboundLeg({ leg, names }: { leg: ReservationLeg | undefined; names: Names }) {
  return (
    <Leg title={leg?.kind === "single" ? "Single transfer" : "Arrival transfer"} icon="route" leg={leg} names={names} empty="No arrival transfer on this booking.">
      {leg?.kind === "arrival" ? (
        <>
          <Field label="Flight lands" value={formatLocal(leg.flightAt)} />
          <Field label="Flight" value={flight(leg, "from")} />
        </>
      ) : (
        <Field label="Pickup time" value={formatLocal(leg?.pickupAt)} />
      )}
    </Leg>
  );
}

/** Figma "Departure details" column (5:4006). */
export function DepartureLeg({ leg, names }: { leg: ReservationLeg | undefined; names: Names }) {
  return (
    <Leg title="Departure transfer" icon="plane-takeoff" leg={leg} names={names} empty="No departure transfer on this booking.">
      {leg ? (
        <>
          <Field label="Pickup time" value={formatLocal(leg.pickupAt)} />
          <Field label="Flight departs" value={formatLocal(leg.flightAt)} />
          <Field label="Flight" value={flight(leg, "to")} />
        </>
      ) : null}
    </Leg>
  );
}
