import { Loading } from "@/components/Loading";
import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  History,
  KeyRound,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { inr, fmtDate } from "@/lib/format";
import { useMe } from "@/lib/useMe";
import { cn } from "@/lib/utils";
import { activityWindow, amount, periodTotal, type DailyActivity, type MetricKey } from "@/lib/activity";

const measures = {
  collected: ["Collected", Banknote, "#1765c0"],
  bookings: ["Booking requests", CalendarCheck2, "#7554c8"],
  checkins: ["Check-ins", KeyRound, "#07806d"],
  rent: ["Rent paid", Banknote, "#1765c0"],
  bills: ["Bills paid", ReceiptText, "#7554c8"],
  deposits: ["Deposits paid", ShieldCheck, "#07806d"],
  reports: ["Reports filed", Wrench, "#c45b1f"],
} as const;
const studentKeys: MetricKey[] = ["rent", "bills", "deposits", "reports"];
const staffKeys: MetricKey[] = ["collected", "bookings", "checkins", "reports"];
const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
const number = (key: MetricKey, n: number) => (amount(key) ? inr(n / 100) : n.toLocaleString("en-IN"));
const day = (iso: string) => fmtDate(iso).slice(0, -5);
const hues = ["#1765c0", "#7554c8", "#0c947e"];

function Sparkline({ points }: { points: number[] }) {
  const max = Math.max(...points, 1);
  const line = points
    .map((n, i) => [(i * 80) / (points.length - 1), 24 - (21 * n) / max].join(","))
    .join(" ");
  return (
    <svg aria-hidden="true" viewBox="0 0 80 28" className="h-7 w-16 shrink-0 text-[var(--accent)]">
      <polygon points={"0,28 " + line + " 80,28"} fill="currentColor" opacity=".1" />
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function Trend({ current, previous }: { current: number; previous: number }) {
  const diff = current - previous;
  const Arrow = diff < 0 ? ArrowDownRight : ArrowUpRight;
  if (!previous || !diff) return <span className="text-ink-2">{!diff ? "No change" : "New activity"}</span>;
  return (
    <span className="inline-flex items-center gap-0.5 font-semibold text-[var(--accent)]">
      <Arrow size={14} />
      {Math.abs((diff / previous) * 100).toLocaleString("en-IN", { maximumFractionDigits: 1 })}%
    </span>
  );
}

function Breakdown({ rows, student }: { rows: DailyActivity[]; student: boolean }) {
  const categories = ["rent", "bills", "deposits"] as const;
  const totals = categories.map((k) => periodTotal(rows, k));
  const all = totals.reduce((a, b) => a + b, 0);
  const payments = rows.reduce((n, d) => n + d.payments, 0);
  const stop = totals.map((_, i) =>
    all ? (100 * totals.slice(0, i + 1).reduce((a, b) => a + b, 0)) / all : 0,
  );
  const background = all
    ? "conic-gradient(" +
      hues[0] +
      " 0 " +
      stop[0] +
      "%," +
      hues[1] +
      " 0 " +
      stop[1] +
      "%," +
      hues[2] +
      " 0 100%)"
    : "var(--border)";
  return (
    <section className="card-soft min-w-0 p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-semibold">{student ? "Your payments" : "Payment mix"}</h3>
        <span className="text-xs text-ink-2">
          {payments} {payments === 1 ? "payment" : "payments"}
        </span>
      </div>
      <div className="my-4 flex items-center gap-4">
        <div
          className="grid size-20 shrink-0 place-items-center rounded-full"
          style={{ background }}
          aria-hidden
        >
          <div className="grid size-[60px] place-items-center rounded-full bg-card">
            <Banknote size={22} className="text-blue-600" />
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-ink-2">{student ? "Total paid" : "Total received"}</p>
          <p className="mt-1 text-xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere]">
            {inr(all / 100)}
          </p>
        </div>
      </div>
      <dl className="divide-y divide-line border-t border-line">
        {categories.map((k, i) => (
          <div key={k} className="flex flex-wrap items-center justify-between gap-1 py-2.5 text-sm">
            <dt className="flex items-center gap-2 text-ink-2">
              <span className="size-2 rounded-full" style={{ background: hues[i] }} />
              {["Rent", "Bills", "Deposits"][i]}
            </dt>
            <dd className="font-medium tabular-nums">{inr(totals[i] / 100)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type HistoryData = { today: string; days: DailyActivity[] };
export function DashboardActivity({
  propertyId,
  children,
  header,
}: {
  propertyId?: string;
  children: ReactNode;
  header?: ReactNode;
}) {
  const { data: account } = useMe();
  const student = account?.profile.role === "student";
  const keys = student ? studentKeys : staffKeys;
  const [period, setPeriod] = useState(30);
  const [date, selectDate] = useState("");
  const [metric, choose] = useState<MetricKey>("collected");
  const key = keys.includes(metric) ? metric : keys[0];
  const grad = useId().replace(/:/g, "");
  const query = useQuery({
    queryKey: ["dashboard-activity", account?.profile.user_id, account?.profile.role, propertyId],
    queryFn: () =>
      apiGet<HistoryData>(
        "/dashboard/activity" + (propertyId ? "?property_id=" + encodeURIComponent(propertyId) : ""),
      ),
    enabled: !!account,
    refetchInterval: date ? false : 30000,
    retry: 1,
  });
  const data = query.data;
  if (!data?.days || data.days.length < 270)
    return (
      <>
        {header}
        {query.isLoading ? (
          <Loading label="Loading activity" layout="activity" className="mb-5" />
        ) : (
          <button className="btn-outline mb-4 text-sm" onClick={() => query.refetch()}>
            <RefreshCw size={15} />
            Retry activity chart
          </button>
        )}
        {children}
      </>
    );
  const days = data.days;
  const last = days.length - 1;
  const first = Math.max(0, last - 90);
  const selected = date ? days.findIndex((d) => d.date === date) : last;
  const index = selected < first ? last : selected;
  const live = index === last;
  const navigate = (i: number) => selectDate(i >= last ? "" : days[Math.max(first, i)].date);
  const { current, previous, chart } = activityWindow(days, index, period, key);
  const start = current[0].date,
    end = days[index].date;
  const total = periodTotal(current, key);
  const prior = periodTotal(previous, key);
  const ticks = Array.from({ length: 5 }, (_, i) => current[Math.round(((period - 1) * i) / 4)].date);
  const activeDay = (d: DailyActivity) => d.payments + d.bookings + d.reports + d.checkins;
  const events = current.filter((d) => activeDay(d) > 0).reverse();
  const rail = days.slice(first);
  const peak = Math.max(1, ...rail.map(activeDay));
  const label = measures[key][0];
  const color = measures[key][2];
  return (
    <div className="rn-overview min-w-0">
      {header}
      <section aria-label="Activity timeline" className="mb-5 space-y-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            {live ? "Activity" : "Historical activity"}
            <span className="text-xs font-normal text-ink-2">
              {fmtDate(start)} – {fmtDate(end)}
            </span>
          </h2>
          <div
            className="inline-flex rounded-lg border border-line bg-card p-1 text-xs"
            role="group"
            aria-label="Period"
          >
            {[7, 30, 90].map((n) => (
              <button
                key={n}
                type="button"
                className={cn(
                  "rounded-md px-3 py-1.5 font-medium transition",
                  n === period ? "bg-[#1765c0] text-white" : "text-ink-2 hover:bg-lav-3",
                )}
                aria-pressed={n === period}
                onClick={() => setPeriod(n)}
              >
                {n} days
              </button>
            ))}
          </div>
        </header>
        {query.isError && (
          <button className="btn-outline text-xs" onClick={() => query.refetch()}>
            Refresh failed. Retry
          </button>
        )}
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          {keys.map((k) => {
            const [name, Icon, tone] = measures[k];
            const sum = periodTotal(current, k);
            return (
              <button
                type="button"
                key={k}
                data-testid={"activity-" + k}
                aria-pressed={key === k}
                style={{ "--accent": tone } as CSSProperties}
                onClick={() => choose(k)}
                className="card-soft rn-measure min-w-0 overflow-hidden p-3 text-left sm:p-4"
              >
                <span className="flex items-center justify-between gap-1 text-xs font-medium text-ink-2 sm:text-sm">
                  {name}
                  <span className="rn-measure-icon grid size-7 shrink-0 place-items-center rounded-lg">
                    <Icon size={16} />
                  </span>
                </span>
                <span className="mt-1 flex items-end justify-between gap-1">
                  <span
                    className="min-w-0 text-lg font-semibold leading-tight tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-[clamp(1rem,1.7vw,1.5rem)]"
                    data-testid={"activity-value-" + k}
                  >
                    {number(k, sum)}
                  </span>
                  <span
                    className={number(k, sum).length > 9 ? "hidden" : "hidden sm:block lg:hidden xl:block"}
                  >
                    <Sparkline points={current.map((d) => periodTotal([d], k))} />
                  </span>
                </span>
                <span className="mt-2 flex flex-wrap items-center gap-1 text-[11px]">
                  <Trend current={sum} previous={periodTotal(previous, k)} />
                  <span className="text-ink-2">vs prior {period}d</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1.9fr)_minmax(245px,1fr)]">
          <section className="card-soft min-w-0 p-4 sm:p-5" data-testid="activity-chart">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">
                {label} <span className="ml-1 text-xs font-normal text-ink-2">Running total</span>
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-ink-2">
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-full" style={{ background: color }} />
                  Selected
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-4 border-t-2 border-dashed border-slate-400" />
                  Previous
                </span>
              </div>
            </div>
            <div className="mt-1 text-xs text-ink-2">
              {number(key, total)} this period · {number(key, prior)} previous
            </div>
            <div
              className="relative mt-4 h-[196px] min-w-0"
              role="img"
              aria-label={label + ", " + number(key, total) + ", previous " + number(key, prior)}
            >
              {!total && !prior ? (
                <div className="grid h-full place-content-center rounded-lg bg-lav-3/50 px-5 text-center text-sm text-ink-2">
                  No activity for this metric in either period.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chart} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={color} stopOpacity={0.24} />
                        <stop offset="100%" stopColor={color} stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 4" />
                    <XAxis
                      dataKey="date"
                      ticks={ticks}
                      tickFormatter={day}
                      minTickGap={12}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "var(--color-brand-ink2)", fontSize: 11 }}
                    />
                    <YAxis
                      width={53}
                      allowDecimals={amount(key)}
                      tickCount={5}
                      tickFormatter={(n: number) =>
                        amount(key) ? "₹" + compact.format(n / 100) : compact.format(n)
                      }
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: "var(--color-brand-ink2)", fontSize: 11 }}
                    />
                    <Tooltip
                      cursor={{ stroke: "#97adc5", strokeDasharray: "4 3" }}
                      content={({ active, payload }) => {
                        const p = payload?.[0]?.payload;
                        return active && p ? (
                          <div className="rounded-lg border border-line bg-card p-3 text-xs leading-5 shadow-lg">
                            <strong>{fmtDate(p.date)}</strong>
                            <p>On this day · {number(key, p.daily)}</p>
                            <p>To date · {number(key, p.current)}</p>
                            <p className="text-ink-2">
                              {day(p.priorDate)} · {number(key, p.previous)}
                            </p>
                          </div>
                        ) : null;
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="previous"
                      stroke="#98a9c2"
                      strokeDasharray="5 4"
                      strokeWidth={1.8}
                      fill="none"
                      isAnimationActive={false}
                    />
                    <Area
                      type="monotone"
                      dataKey="current"
                      stroke={color}
                      strokeWidth={2.5}
                      fill={"url(#" + grad + ")"}
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>
          <Breakdown rows={current} student={student} />
        </div>
        <div className="card-soft rn-timebar grid grid-cols-[auto_minmax(0,1fr)] items-center gap-1 p-2 sm:gap-3 sm:px-4 sm:py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
          <button
            type="button"
            data-testid="dashboard-live"
            onClick={() => {
              selectDate("");
              query.refetch();
            }}
            className={cn(
              "flex w-24 items-center justify-center gap-1 rounded-lg py-2 text-xs font-semibold sm:w-28 sm:gap-2",
              live ? "bg-emerald-50 text-emerald-800" : "bg-blue-600 text-white",
            )}
          >
            {live ? <span className="size-2 rounded-full bg-emerald-600" /> : <History size={14} />}
            {live ? "Live" : "Back to live"}
          </button>
          <div className="relative col-span-2 min-w-0 sm:col-span-1 sm:col-start-2 sm:row-start-1">
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-2 top-0 flex h-7 items-end justify-between overflow-hidden"
            >
              {rail.map((d) => (
                <span
                  key={d.date}
                  className="w-[2px] rounded-full"
                  style={{
                    height: 5 + (22 * activeDay(d)) / peak,
                    background: d.date > end ? "#c7cfda" : d.date >= start ? "#317fd6" : "#a7b8ce",
                  }}
                />
              ))}
            </div>
            <input
              type="range"
              min={first}
              max={last}
              step={1}
              value={index}
              onChange={(e) => navigate(Number(e.target.value))}
              aria-label="Rewind dashboard"
              aria-valuetext={fmtDate(end)}
              data-testid="dashboard-rewind"
              className="rn-scrubber relative block h-9 w-full cursor-ew-resize"
            />
            <div className="flex justify-between text-[10px] text-ink-2">
              <span>{day(rail[0].date)}</span>
              <span>Drag to rewind</span>
              <span>Today</span>
            </div>
          </div>
          <div className="col-start-2 row-start-1 flex items-center justify-end sm:gap-1 sm:col-start-3">
            <button
              type="button"
              className="rounded-lg p-1.5 hover:bg-lav-3 disabled:opacity-30"
              disabled={index === first}
              aria-label="Previous day"
              onClick={() => navigate(index - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <time
              dateTime={end}
              aria-live="polite"
              className="w-20 whitespace-nowrap text-center text-xs font-medium tabular-nums"
            >
              {fmtDate(end)}
            </time>
            <button
              type="button"
              className="rounded-lg p-1.5 hover:bg-lav-3 disabled:opacity-30"
              disabled={live}
              aria-label="Next day"
              onClick={() => navigate(index + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
        {!live && (
          <section className="card-soft p-4 sm:p-5">
            <h3 className="font-semibold">Daily activity</h3>
            <p className="mb-3 mt-1 text-xs text-ink-2">
              Showing days with recorded activity. Return to Live for current balances.
            </p>
            {!events.length ? (
              <p className="py-5 text-center text-sm text-ink-2">No activity in this period.</p>
            ) : (
              <div className="max-h-72 overflow-auto">
                <table className="rn-table rn-activity-table whitespace-nowrap">
                  <thead className="sticky top-0 bg-card">
                    <tr>
                      <th>Date</th>
                      {keys.map((k) => (
                        <th key={k} className="text-right">
                          {measures[k][0]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {events.map((d) => (
                      <tr key={d.date} className="border-t border-line">
                        <td>{fmtDate(d.date)}</td>
                        {keys.map((k) => (
                          <td data-label={measures[k][0]} className="text-right tabular-nums" key={k}>
                            {number(k, periodTotal([d], k))}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </section>
      {live && children}
    </div>
  );
}
