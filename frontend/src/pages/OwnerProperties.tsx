import { PropertyImage } from "@/components/PropertyImage";
import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronRight, MapPin, Plus, Star } from "lucide-react";
import { Link } from "react-router-dom";
import { Loading } from "@/components/Loading";
import { PageHeader } from "@/components/shell";
import { ownerPropertiesQuery } from "@/lib/dashboardQueries";
import { inr } from "@/lib/format";

export function OwnerProperties() {
  return (
    <div>
      <PageHeader
        title="My Properties"
        action={
          <Link to="/owner/properties/new" className="btn-pill" data-testid="properties-add-button">
            <Plus className="h-4 w-4" />
            Add Property
          </Link>
        }
      />
      <Portfolio />
    </div>
  );
}

export function Portfolio({ preview = false }: { preview?: boolean }) {
  const q = useQuery(ownerPropertiesQuery);
  if (q.isLoading) return <Loading label="Loading properties" layout="ledger" className="mt-5" />;
  if (q.isError) return <button onClick={() => q.refetch()}>Couldn’t load properties. Retry</button>;
  const rows = q.data ?? [];
  return (
    <section className="mt-6">
      {preview && (
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Your properties</h2>
          <Link className="text-sm font-medium text-violet-brand" to="/owner/properties">
            View all →
          </Link>
        </div>
      )}
      {!rows.length && (
        <div className="card-soft p-6 text-sm text-ink-2">
          No properties yet. Add a property to manage rooms and rent here.
        </div>
      )}
      {rows.length > 0 && (
        <div className="card-soft rn-portfolio overflow-hidden">
          <div className="rn-property-line bg-lav-3 text-xs font-semibold text-ink-2" aria-hidden="true">
            <span>Property</span><span>Listing</span><span>Occupancy</span>
            <span className="text-right">Collected</span><span className="text-right">Outstanding</span>
          </div>
          <ul className="divide-y divide-line">
            {rows.slice(0, preview ? 3 : undefined).map(p => {
              const live = p.status === "active" && p.listed;
              const status = p.status === "active" ? (live ? "Live" : "Paused") : p.status.replaceAll("_", " ");
              return (
                <li key={p.id}>
                  <Link to={"/owner/properties/" + p.id} data-testid={"owner-property-" + p.id}
                    className="rn-property-line group text-ink transition-colors hover:bg-lav-3/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-500">
                    <div className="rn-property-name flex min-w-0 items-center gap-3">
                      <div className="relative grid h-16 w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-lav-2 text-violet-brand">
                        <Building2 size={24} />
                        {p.images[0] && <PropertyImage loading="lazy" decoding="async" src={p.images[0]} alt=""
                          onError={e => {e.currentTarget.hidden = true}} className="absolute inset-0 size-full object-cover" />}
                      </div>
                      <div className="min-w-0">
                        <h3 className="truncate text-[15px] font-semibold group-hover:text-violet-brand" title={p.name}>{p.name}</h3>
                        <p className="my-1 flex items-center gap-1 text-xs text-ink-2">
                          <MapPin size={12} className="shrink-0" /><span className="truncate">{p.city}</span>
                          <span className="shrink-0">· {p.rooms_count} {p.rooms_count === 1 ? "room" : "rooms"}</span>
                        </p>
                        <p className="flex flex-wrap items-center gap-1 text-xs text-ink-2">
                          <span className="mr-1 uppercase">{p.type}</span>
                          <Star size={12} fill="currentColor" className="text-amber-500" />
                          {p.reviews_count ? p.rating.toFixed(1) + " (" + p.reviews_count + ")" : "No reviews"}
                        </p>
                      </div>
                    </div>
                    <span className={"rn-listing-status w-fit rounded-lg px-2 py-1 text-xs font-medium capitalize " +
                      (live ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" :
                       p.status === "rejected" || p.status === "suspended" ? "bg-rose-500/10 text-rose-700 dark:text-rose-300" :
                       "bg-amber-500/10 text-amber-800 dark:text-amber-300")}>{status}</span>
                    <div className="rn-occupancy text-xs">
                      <div className="flex justify-between gap-1"><span>{p.beds_occupied}/{p.beds_total} beds</span><b>{p.occupancy}%</b></div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-lav-2">
                        <div className="h-full rounded-full bg-violet-brand" style={{width:p.occupancy+"%"}} />
                      </div>
                    </div>
                    {([["Collected", p.collected], ["Outstanding", p.due]] as const).map(([label, value], i) =>
                      <div key={label} className="rn-money min-w-0 text-sm tabular-nums">
                        <span className="text-xs text-ink-2">{label}</span>
                        <p className={"font-semibold [overflow-wrap:anywhere] " + (i ? value ? "text-amber-800 dark:text-amber-300" : "text-ink-2" : "text-emerald-700 dark:text-emerald-300")}>{inr(value)}</p>
                      </div>)}
                    <ChevronRight className="rn-property-arrow text-ink-2 group-hover:text-violet-brand" size={17} />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
