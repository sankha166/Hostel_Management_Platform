import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, Building2, ChevronRight } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import ActivityPlot from "@/components/ActivityPlot";
import { Loading } from "@/components/Loading";
import { useMe } from "@/lib/useMe";
import { apiGet } from "@/lib/api";
import { activityWindow, amount, periodTotal, type DailyActivity, type MetricKey } from "@/lib/activity";
import { exportCsv, adminLink } from "@/lib/admin";
import { fmtDate, inr } from "@/lib/format";
import { Heading, Refresh, Retry } from "./Shared";

const metrics: Record<MetricKey, string> = {
  collected: "Collections",
  bookings: "Bookings",
  checkins: "Check-ins",
  reports: "Complaints",
  rent: "Rent",
  bills: "Bills",
  deposits: "Deposits",
};
const primary = ["collected", "bookings", "checkins", "reports"] as const;
const breakdown = ["rent", "bills", "deposits"] as const;
function format(k: MetricKey, n: number) {
  return amount(k) ? inr(n / 100) : n.toLocaleString("en-IN");
}
function range(rows: DailyActivity[]) {
  return fmtDate(rows[0].date) + " – " + fmtDate(rows[rows.length - 1].date);
}
function csv(rows: DailyActivity[]) {
  exportCsv("activity-" + rows[0].date + "-" + rows[rows.length - 1].date, [
    [
      "Date",
      "Rent (INR)",
      "Bills (INR)",
      "Deposits (INR)",
      "Total (INR)",
      "Payments",
      "Bookings",
      "Check-ins",
      "Complaints",
    ],
    ...rows.map((r) => [
      r.date,
      r.rent / 100,
      r.bills / 100,
      r.deposits / 100,
      (r.rent + r.bills + r.deposits) / 100,
      r.payments,
      r.bookings,
      r.checkins,
      r.reports,
    ]),
  ]);
}
function PropertyPicker({ close }: { close: () => void }) {
  const [search, setSearch] = useState("");
  const [term, apply] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    const t = setTimeout(() => {
      apply(search);
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);
  const results = useQuery({
    queryKey: ["admin-records", "property-picker", term, page],
    queryFn: ({ signal }) =>
      apiGet<{ total: number; items: { id: string; name: string; city: string; owner_name: string }[] }>(
        "/admin/records/properties?" + new URLSearchParams({ q: term, page: String(page), size: "8" }),
        signal,
      ),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="ad-modal max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Choose property</DialogTitle>
        </DialogHeader>
        <input
          className="ad-btn w-full"
          type="search"
          aria-label="Search properties"
          value={search}
          maxLength={100}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search property, city or owner"
        />
        <Link className="ad-link justify-self-start" onClick={close} to={adminLink("analytics")}>
          All properties
        </Link>
        {results.isError ? (
          <Retry retry={results.refetch} />
        ) : !results.data ? (
          <Loading label="Loading properties" layout="rows" />
        ) : (
          <>
            <div>
              {results.data.items.map((p) => (
                <Link
                  className="ad-task"
                  onClick={close}
                  key={p.id}
                  to={adminLink("analytics") + "&property_id=" + encodeURIComponent(p.id)}
                >
                  <span className="ad-icon" data-tone="blue">
                    <Building2 size={16} />
                  </span>
                  <span>
                    {p.name}
                    <span className="ad-muted block">
                      {[p.city, p.owner_name].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <ChevronRight size={16} className="ml-auto" />
                </Link>
              ))}
              {!results.data.items.length && <p className="ad-muted">No matching properties.</p>}
            </div>
            {results.data.total > 8 && (
              <div className="ad-row">
                <button className="ad-btn" disabled={page === 1} onClick={() => setPage(page - 1)}>
                  Previous
                </button>
                <span>
                  {page} / {Math.ceil(results.data.total / 8)}
                </span>
                <button
                  className="ad-btn"
                  disabled={page * 8 >= results.data.total}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
export function Analytics() {
  const [picking, pick] = useState(false);
  const { data: user } = useMe();
  const [params] = useSearchParams();
  const id = params.get("property_id") || undefined;
  const [period, setPeriod] = useState(30);
  const [date, setDate] = useState("");
  const [key, choose] = useState<MetricKey>("collected");
  const query = useQuery({
    queryKey: ["dashboard-activity", user?.profile.user_id, user?.profile.role, id],
    queryFn: ({ signal }) =>
      apiGet<{ days: DailyActivity[]; property_name?: string }>(
        "/dashboard/activity" + (id ? "?property_id=" + encodeURIComponent(id) : ""),
        signal,
      ),
    refetchInterval: date ? false : 60000,
  });
  const days = query.data?.days;
  if (!days || days.length < 270)
    return query.isLoading ? (
      <Loading layout="activity" label="Loading analytics" />
    ) : (
      <>
        <Retry retry={query.refetch} />
        <Link className="ad-link" to={adminLink("analytics")}>
          All properties
        </Link>
      </>
    );
  const last = days.length - 1;
  const found = days.findIndex((d) => d.date === date);
  const index = found < last - 90 ? last : found;
  const { current, previous, chart } = activityWindow(days, index, period, key);
  const collected = periodTotal(current, "collected");
  return (
    <>
      <Heading
        title="Analytics"
        description={
          id
            ? query.data?.property_name || "Selected property"
            : "All properties · Compare consecutive periods"
        }
      >
        <Refresh query={query} />
        <button className="ad-btn primary" onClick={() => csv(current)}>
          <Download size={16} />
          Export daily CSV
        </button>
      </Heading>
      {query.isError && <Retry retry={query.refetch} />}
      <div className="ad-panel ad-row px-4 py-3">
        <div className="ad-controls">
          {[7, 30, 90].map((n) => (
            <button className="ad-btn" key={n} aria-pressed={period === n} onClick={() => setPeriod(n)}>
              {n} days
            </button>
          ))}
        </div>
        <div className="ad-controls">
          <label className="ad-muted">
            Ending{" "}
            <input
              type="date"
              min={days[last - 90].date}
              max={days[last].date}
              value={days[index].date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          {index !== last && (
            <button className="ad-link" onClick={() => setDate("")}>
              Today
            </button>
          )}
        </div>
        <button className="ad-link" onClick={() => pick(true)}>
          <Building2 size={15} />
          {id ? "Change property" : "Choose property"}
        </button>
        {picking && <PropertyPicker close={() => pick(false)} />}
      </div>
      <div className="ad-tiles">
        {primary.map((k, i) => {
          const n = periodTotal(current, k),
            prior = periodTotal(previous, k);
          return (
            <button
              className="ad-panel ad-tile"
              data-tone={["blue", "purple", "green", "orange"][i]}
              key={k}
              onClick={() => choose(k)}
              aria-pressed={key === k}
            >
              {metrics[k]}
              <strong>{format(k, n)}</strong>
              <span className="ad-muted">
                {prior === 0
                  ? "Previous · " + format(k, 0)
                  : (n > prior ? "+" : "") + (((n - prior) * 100) / prior).toFixed(1) + "% vs previous"}
              </span>
            </button>
          );
        })}
      </div>
      <div className="ad-pair">
        <section className="ad-panel ad-inset">
          <h2>{metrics[key]} · Running total</h2>
          <div className="ad-muted flex flex-wrap gap-x-4 gap-y-1 mt-2 mb-5">
            <span>
              <i className="ad-line" /> {range(current)}
            </span>
            <span>
              <i className="ad-line prior" /> {range(previous)}
            </span>
          </div>
          <div className="h-[216px]">
            <ActivityPlot
              chart={chart}
              ticks={chart.filter((_, i) => i % Math.ceil(period / 6) === 0).map((r) => r.date)}
              color="var(--ad-accent)"
              metric={key}
              formatValue={(n) => format(key, n)}
              formatDay={(d) => fmtDate(d).slice(0, -5)}
            />
          </div>
        </section>
        <section className="ad-panel ad-inset">
          <h2>Collections by type</h2>
          <p className="ad-muted mt-1">
            {current.reduce((s, d) => s + d.payments, 0)} payments · {inr(collected / 100)}
          </p>
          {breakdown.map((k, i) => {
            const n = periodTotal(current, k),
              share = collected ? (100 * n) / collected : 0;
            return (
              <button
                className="ad-breakdown"
                data-tone={["blue", "purple", "orange"][i]}
                key={k}
                onClick={() => choose(k)}
                aria-pressed={key === k}
              >
                <span className="ad-row">
                  <span>
                    {metrics[k]} · {Math.round(share)}%
                  </span>
                  <b>{format(k, n)}</b>
                </span>
                <span className="ad-bar">
                  <i style={{ width: share + "%" }} />
                </span>
              </button>
            );
          })}
        </section>
      </div>
      <section className="ad-panel ad-inset">
        <h2>Period comparison</h2>
        <p className="ad-muted mt-1 mb-4">
          {range(current)} compared with {range(previous)}
        </p>
        <div className="ad-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Metric</th>
                <th>Current</th>
                <th>Previous</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {[...primary, ...breakdown].map((k) => {
                const n = periodTotal(current, k),
                  prior = periodTotal(previous, k);
                return (
                  <tr key={k}>
                    <td>
                      <button onClick={() => choose(k)} className="ad-link">
                        {metrics[k]}
                      </button>
                    </td>
                    <td>{format(k, n)}</td>
                    <td>{format(k, prior)}</td>
                    <td>
                      {n < prior ? "−" : n > prior ? "+" : ""}
                      {format(k, Math.abs(n - prior))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
