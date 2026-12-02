import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { LocationModalButton } from "@/components/locations/location-modals";
import { RateCard, RateModalButton } from "@/components/rates/rate-card";
import { buttonClass } from "@/components/ui/button";
import { FilterAccordion } from "@/components/ui/filter-accordion";
import { Icon } from "@/components/ui/icon";
import { PageIntro } from "@/components/ui/page-intro";
import { Pagination } from "@/components/ui/pagination";
import { can, requirePermission } from "@/server/auth/permissions";
import { RATE_TRIP_TYPES } from "@/server/db/schema";
import { listLocationTypes } from "@/server/locations/service";
import { getLocationGroups } from "@/server/reference-data";
import { listRates, RATE_PAGE_SIZE, type RateFilters } from "@/server/rates/service";
import { saveLocationAction } from "../locations/actions";
import { deleteRateAction, saveRateAction } from "./actions";

export const metadata: Metadata = { title: "Rates" };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

const NOTICES: Record<string, string> = {
  created: "Rate created.",
  saved: "Rate saved.",
  deleted: "Rate deleted.",
};

const fieldBox =
  "h-[46px] w-full rounded-lg border border-line bg-white px-3 text-[14px] text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20";

// Figma "Desktop rates" (5:4051) / "Mobile rates" (5:4499). Replaces legacy UC-17 and UC-18.
export default async function RatesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requirePermission("rates.view");
  const sp = await searchParams;
  const tripType = one(sp.tripType);
  const filters: RateFilters = {
    pickupId: Number(one(sp.pickupId)) || undefined,
    dropId: Number(one(sp.dropId)) || undefined,
    tripType: (RATE_TRIP_TYPES as readonly string[]).includes(tripType ?? "") ? (tripType as RateFilters["tripType"]) : undefined,
    page: Number(one(sp.page)) || 1,
  };

  const [canManage, canManageLocations, groups, types, result] = await Promise.all([
    can(user, "rates.manage"),
    can(user, "locations.manage"),
    getLocationGroups(),
    listLocationTypes(),
    listRates(filters),
  ]);

  const notice = NOTICES[one(sp.notice) ?? ""];
  const activeCount = [filters.pickupId, filters.dropId, filters.tripType].filter(Boolean).length;
  const hrefFor = (p: number) => {
    const params = new URLSearchParams();
    if (filters.pickupId) params.set("pickupId", String(filters.pickupId));
    if (filters.dropId) params.set("dropId", String(filters.dropId));
    if (filters.tripType) params.set("tripType", filters.tripType);
    params.set("page", String(p));
    return `/rates?${params}`;
  };

  const locationSelect = (name: string, value: number | undefined, placeholder: string) => (
    <select id={name} name={name} defaultValue={value ?? ""} className={fieldBox}>
      <option value="">{placeholder}</option>
      {groups.map((g) => (
        <optgroup key={g.typeName} label={g.typeName}>
          {g.locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </optgroup>
      ))}
    </select>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageIntro
        title="Rates"
        actions={
          <>
            {canManageLocations ? (
              <LocationModalButton
                label="Create New Location"
                icon="map-pin-plus"
                buttonClassName="w-full sm:w-auto"
                title="New location"
                action={saveLocationAction.bind(null, null)}
                initial={{ sortOrder: "10000" }}
                types={types}
                submitLabel="Create location"
              />
            ) : null}
            {canManage ? (
              <RateModalButton
                label="Create Rates"
                icon="plus-white"
                variant="primary"
                className="w-full sm:w-auto"
                title="New rate"
                action={saveRateAction.bind(null, null)}
                initial={{ tripType: "one_way", businessSurcharge: "0" }}
                submitLabel="Create rate"
                locationGroups={groups}
              />
            ) : null}
          </>
        }
      />

      {notice ? <p role="status" className="rounded-lg border border-green-ink/30 bg-green-soft px-4 py-3 text-[13px] text-green-ink">{notice}</p> : null}

      <FilterAccordion key={JSON.stringify({ ...filters, page: undefined })} title="Find a route" activeCount={activeCount}>
        <Form action="/rates" scroll={false} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_200px_auto] lg:items-end">
          <div className="flex flex-col gap-2">
            <label htmlFor="pickupId" className="text-[12px] font-semibold text-ink">Pickup location</label>
            {locationSelect("pickupId", filters.pickupId, "Select pickup location")}
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="dropId" className="text-[12px] font-semibold text-ink">Drop location</label>
            {locationSelect("dropId", filters.dropId, "Select drop location")}
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="tripType" className="text-[12px] font-semibold text-ink">Trip</label>
            <select id="tripType" name="tripType" defaultValue={filters.tripType ?? ""} className={fieldBox}>
              <option value="">All</option>
              <option value="one_way">One way</option>
              <option value="round_trip">Round trip</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button type="submit" className={buttonClass("primary", "flex-1 lg:flex-none")}>
              <Icon name="search-white" size={18} />
              Search
            </button>
            <Link href="/rates" scroll={false} className={buttonClass("secondary")}>Reset</Link>
          </div>
        </Form>
      </FilterAccordion>

      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-[18px] text-ink">Route rates</h2>
        <p className="text-[12px] text-muted">Business surcharge, 1to3 and every passenger tier up to 24P (EUR)</p>
      </div>

      {result.items.length === 0 ? (
        <p className="rounded-xl border border-line bg-white px-6 py-10 text-center text-[14px] text-muted">No rates match this route.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {result.items.map((r, i) => (
            <RateCard
              key={r.id}
              defaultOpen={i === 0}
              canManage={canManage}
              locationGroups={groups}
              saveAction={saveRateAction.bind(null, r.id)}
              deleteAction={deleteRateAction.bind(null, r.id)}
              rate={{
                id: r.id,
                pickupName: r.pickupName,
                dropName: r.dropName,
                tripType: r.tripType,
                businessSurcharge: Number(r.businessSurcharge),
                prices: r.prices,
                pickupLocationId: r.pickupLocationId,
                dropLocationId: r.dropLocationId,
              }}
            />
          ))}
        </div>
      )}

      {result.total > 0 ? (
        <Pagination page={result.page} pageCount={result.pageCount} hrefFor={hrefFor} total={result.total} pageSize={RATE_PAGE_SIZE} itemLabel="rates" />
      ) : null}
    </div>
  );
}
