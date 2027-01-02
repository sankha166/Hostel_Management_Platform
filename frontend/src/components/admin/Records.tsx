import { useEffect, useState, lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, ChevronLeft, ChevronRight, Search, Inbox } from "lucide-react";
import { apiGet } from "@/lib/api";
import { sections, label, type Queue } from "@/lib/admin";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { PropertyImage } from "@/components/PropertyImage";
import type { AdminProperty, AdminUser, Booking, Payment, Complaint } from "@/lib/types";
import { fmtDate, inr } from "@/lib/format";
import { Loading } from "@/components/Loading";
import { Heading, Refresh, Retry, State } from "./Shared";

const Details = lazy(() => import("./Details"));
type Verification = {
  owner_id: string;
  host_code?: string;
  email: string;
  full_name: string;
  brand_name: string;
  submitted_at: string;
  status: string;
};
export type RecordItem = AdminProperty | AdminUser | Booking | Payment | Complaint | Verification;
type Result = { items: RecordItem[]; counts: Record<string, number>; total: number };
const definitions = {
  users: {
    hint: "Manage account access and review role assignments.",
    fields: ["Account", "Phone", "Joined", "Role"],
    states: ["student", "owner", "admin"],
    search: "Name, email or phone",
  },
  verifications: {
    hint: "Review submitted owner details and supporting documents.",
    fields: ["Applicant", "Brand", "Submitted", "Status"],
    states: ["pending", "verified", "rejected"],
    search: "Name, email or brand",
  },
  properties: {
    hint: "Review listings, manage visibility and inspect occupancy.",
    fields: ["Property", "Owner", "Capacity", "Status"],
    states: ["pending_review", "active", "suspended", "rejected"],
    search: "Property, city or owner",
  },
  bookings: {
    hint: "Track requests, invitations and room allocation across properties.",
    fields: ["Student", "Property", "Move-in", "Status"],
    states: ["new", "invited", "accepted", "holding", "approved", "rejected"],
    search: "Student, property or ID",
  },
  payments: {
    hint: "Inspect tenant charges and collections by due date.",
    fields: ["Tenant", "Charge", "Amount", "Status"],
    states: ["paid", "pending", "overdue", "waived"],
    search: "Tenant, property or reference",
  },
  complaints: {
    hint: "Prioritise maintenance reports and follow up with residents.",
    fields: ["Issue", "Property", "Priority", "Status"],
    states: ["open", "in_progress", "resolved", "closed"],
    search: "Issue, student or property",
  },
};
function display(r: RecordItem) {
  if ("user_id" in r)
    return {
      id: r.user_id,
      title: r.full_name,
      sub: r.email,
      middle: r.phone,
      last: fmtDate(r.joined_at),
      status: r.role,
      icon: <ProfilePhoto className="size-9" src={r.avatar_url} />,
    };
  if (!("id" in r))
    return {
      id: r.owner_id,
      title: r.full_name,
      sub: r.email,
      middle: r.brand_name || r.host_code || "Individual host",
      last: fmtDate(r.submitted_at),
      status: r.status,
    };
  if ("rooms_count" in r)
    return {
      id: r.id,
      title: r.name,
      sub: r.city,
      middle: r.owner_name,
      last: (
        <>
          {r.beds_total} beds<p className="ad-muted">{r.occupancy}% occupied</p>
        </>
      ),
      status: r.status,
      icon: r.images?.[0] && (
        <PropertyImage
          alt=""
          loading="lazy"
          src={r.images[0]}
          className="size-10 shrink-0 rounded-lg object-cover"
        />
      ),
    };
  if ("amount" in r)
    return {
      id: r.id,
      title: r.student_name,
      sub: r.property_name,
      middle: (
        <>
          {label(r.type)}
          <p className="ad-muted">Due {fmtDate(r.due_date)}</p>
        </>
      ),
      last: <b>{inr(r.amount, 2)}</b>,
      status: r.status,
    };
  if ("title" in r)
    return {
      id: r.id,
      title: r.title,
      sub: r.student_name,
      middle: r.property_name,
      last: <State value={r.priority} />,
      status: r.status,
    };
  return {
    id: r.id,
    title: r.student_name,
    sub: r.student_email,
    middle: r.property_name,
    last: fmtDate(r.move_in_date),
    status: r.status,
  };
}

function SearchBox({
  initial,
  change,
  placeholder,
}: {
  initial: string;
  change: (v: string) => void;
  placeholder: string;
}) {
  const [value, set] = useState(initial);
  const [previous, remember] = useState(initial);
  if (previous !== initial) {
    remember(initial);
    set(initial);
  }
  useEffect(() => {
    if (value === initial) return;
    const timer = setTimeout(() => change(value), 320);
    return () => clearTimeout(timer);
  }, [change, initial, value]);
  return (
    <label className="relative min-w-0 flex-1">
      <Search className="absolute top-1/2 left-3 -translate-y-1/2 ad-muted" size={16} />
      <input
        aria-label="Search records"
        className="w-full"
        type="search"
        placeholder={placeholder}
        maxLength={100}
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    </label>
  );
}
export default function Records({ tab }: { tab: Queue }) {
  const [params, setParams] = useSearchParams();
  const def = definitions[tab];
  const defaultState = tab === "verifications" ? "pending" : "all";
  const states = ["all", ...def.states];
  const filter = params.get("status") || defaultState;
  const status = states.includes(filter) ? filter : defaultState;
  const term = (params.get("q") || "").slice(0, 100);
  const oldest = params.get("sort") === "oldest";
  const page = Math.min(1000000, Math.max(1, parseInt(params.get("page") || "1") || 1));
  const [selected, select] = useState<RecordItem | null>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  function change(key: string, value: string) {
    const next = new URLSearchParams(params);
    next.delete("page");
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: key === "q" });
  }
  const size = 12;
  const query = useQuery({
    queryKey: ["admin-records", tab, term, status, oldest, page],
    queryFn: ({ signal }) =>
      apiGet<Result>(
        "/admin/records/" +
          tab +
          "?" +
          new URLSearchParams({
            q: term,
            status,
            page: String(page),
            oldest: String(oldest),
            size: String(size),
          }),
        signal,
      ),
    refetchInterval: selected ? false : 60000,
  });
  const data = query.data;
  const total = data?.total ?? 0;
  const all = data ? Object.values(data.counts).reduce((n, x) => n + x, 0) : 0;
  const pages = Math.max(1, Math.ceil(total / size));
  const Icon = sections[tab].icon;
  return (
    <>
      <Heading title={sections[tab].name} description={def.hint}>
        <Refresh query={query} />
      </Heading>
      <section className="ad-panel ad-records">
        <div className="ad-row p-4">
          <div className="flex items-center gap-3">
            <span className="ad-icon" data-tone="blue">
              <Icon size={18} />
            </span>
            <h2>
              {tab === "verifications"
                ? "Applications"
                : tab === "payments"
                  ? "Payment ledger"
                  : tab === "users"
                    ? "Accounts"
                    : tab === "complaints"
                      ? "Reports"
                      : tab === "properties"
                        ? "Listings"
                        : "Booking history"}{" "}
              {data && <span className="ad-muted"> · {total}</span>}
            </h2>
          </div>
          <div className="ad-search">
            <SearchBox initial={term} change={(v) => change("q", v)} placeholder={def.search} />
            <select
              value={oldest ? "oldest" : "newest"}
              onChange={(e) => change("sort", e.target.value)}
              aria-label="Sort records"
            >
              <option value="newest">{tab === "payments" ? "Latest due" : "Newest first"}</option>
              <option value="oldest">{tab === "payments" ? "Earliest due" : "Oldest first"}</option>
            </select>
          </div>
        </div>
        <div className="ad-controls px-4 pb-4" role="group" aria-label="Filter records">
          {states.map((s) => (
            <button
              key={s}
              data-testid={tab === "verifications" ? "kyc-filter-" + s : undefined}
              aria-pressed={status === s}
              className="ad-filter"
              onClick={() => change("status", s)}
            >
              {label(s)} <span>{data ? (s === "all" ? all : data.counts[s] || 0) : "–"}</span>
            </button>
          ))}
        </div>
        {query.isError ? (
          <Retry retry={query.refetch} />
        ) : !data ? (
          <Loading layout="rows" label="Loading records" className="px-5" />
        ) : !data.items.length ? (
          <div className="grid place-items-center gap-3 border-t border-line p-10 text-center">
            <Inbox size={32} className="ad-muted" />
            <h2>
              {page > pages ? "No more records" : term ? "No matching records" : "No records in this view"}
            </h2>
            {(term || status !== "all" || page > 1) && (
              <button className="ad-link" onClick={() => setParams({ tab, status: "all" })}>
                Show all records
              </button>
            )}
          </div>
        ) : (
          <>
            <table
              className="ad-table"
              data-testid={"admin-" + tab + "-table"}
              aria-label={sections[tab].name}
            >
              <thead>
                <tr>
                  {def.fields.map((f) => (
                    <th key={f}>{f}</th>
                  ))}
                  <th>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => {
                  const row = display(r);
                  return (
                    <tr key={row.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          {row.icon || (
                            <span className="ad-icon" data-tone="blue">
                              <Icon size={17} />
                            </span>
                          )}
                          <div className="min-w-0">
                            <button
                              onClick={() => select(r)}
                              className="text-left font-semibold hover:underline"
                            >
                              {row.title || "View record"}
                            </button>
                            <p className="ad-muted">{row.sub}</p>
                          </div>
                        </div>
                      </td>
                      <td data-label={def.fields[1]}>{row.middle || "—"}</td>
                      <td data-label={def.fields[2]}>{row.last}</td>
                      <td data-label={def.fields[3]}>
                        <State value={row.status} />
                      </td>
                      <td>
                        <button
                          className="ad-link"
                          data-testid={(tab === "verifications" ? "kyc" : tab) + "-open-" + row.id}
                          onClick={() => select(r)}
                        >
                          {tab === "verifications" || row.status === "pending_review" ? "Review" : "Details"}
                          <ArrowUpRight size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="ad-row p-4 border-t border-line">
              <span className="ad-muted">
                {(page - 1) * size + 1}–{(page - 1) * size + data.items.length} of {total}
              </span>
              <div className="ad-controls">
                <button
                  aria-label="Previous page"
                  className="ad-btn"
                  disabled={page <= 1}
                  onClick={() => change("page", String(page - 1))}
                >
                  <ChevronLeft size={15} />
                </button>
                <span className="ad-muted">
                  {page} / {pages}
                </span>
                <button
                  aria-label="Next page"
                  className="ad-btn"
                  disabled={page >= pages}
                  onClick={() => change("page", String(page + 1))}
                >
                  <ChevronRight size={15} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      {selected && (
        <Suspense fallback={<Loading label="Opening details" layout="rows" />}>
          <Details tab={tab} item={selected} close={() => select(null)} />
        </Suspense>
      )}
    </>
  );
}
