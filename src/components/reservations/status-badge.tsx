import type { Reservation } from "@/server/db/schema";

// Figma "Pending status" pill (5:3978); confirmed/cancelled/deleted follow the same shape.
// Client request: pending = red, confirmed = green; cancelled is grey so it is not confused with pending.
const STYLES = {
  pending: "bg-danger-soft text-danger-ink",
  confirmed: "bg-green-soft text-green-ink",
  cancelled: "bg-line text-ink",
  deleted: "bg-canvas text-muted",
} as const;

export function StatusBadge({ status, deleted }: { status: Reservation["status"]; deleted?: boolean }) {
  const key = deleted ? "deleted" : status;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11.5px] font-semibold capitalize ${STYLES[key]}`}>
      <span aria-hidden="true" className="size-1.5 rounded-[3px] bg-current" />
      {key}
    </span>
  );
}
