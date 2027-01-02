import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  BedDouble,
  Building2,
  CalendarCheck2,
  ChevronRight,
  Download,
  HandCoins,
  MessagesSquare,
  ShieldCheck,
  Users,
  Clock3,
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { adminStatsQuery } from "@/lib/dashboardQueries";
import { adminLink, exportCsv, type Queue } from "@/lib/admin";
import type { AdminStats } from "@/lib/types";
import { fmtDate, inr } from "@/lib/format";
import { Loading } from "@/components/Loading";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { Heading, Refresh, Retry, State } from "./Shared";

const compact = new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 });
function Collections({
  stats,
  months,
  select,
}: {
  stats: AdminStats;
  months: number;
  select: (n: number) => void;
}) {
  const series = stats.revenue_series.slice(-months);
  const total = series.reduce((sum, row) => sum + row.revenue, 0);
  return (
    <section className="ad-panel ad-inset">
      <div className="ad-row">
        <h2>Payment collections</h2>
        <select
          aria-label="Collection period"
          value={months}
          onChange={(e) => select(Number(e.target.value))}
        >
          {[3, 6, 12].map((n) => (
            <option key={n} value={n}>
              Last {n} months
            </option>
          ))}
        </select>
      </div>
      <div className="mt-2 mb-3 flex flex-wrap items-baseline gap-x-3">
        <strong className="text-2xl tracking-tight">{inr(total, 2)}</strong>
        <span className="ad-muted">
          {series[0]?.month} – {series.at(-1)?.month} to date
        </span>
      </div>
      {total > 0 ? (
        <div className="h-[188px] min-w-0" aria-label="Monthly collections, INR">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 10, right: 18, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="ad-collection" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--ad-accent)" stopOpacity=".26" />
                  <stop offset="100%" stopColor="var(--ad-accent)" stopOpacity=".015" />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 4" stroke="var(--ad-border)" />
              <XAxis
                dataKey="month"
                tickFormatter={(v: string) => v.slice(0, 3)}
                axisLine={false}
                tickLine={false}
                tickMargin={8}
                minTickGap={12}
                tick={{ fontSize: 11, fill: "var(--ad-muted)" }}
              />
              <YAxis
                width={54}
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fill: "var(--ad-muted)" }}
                tickFormatter={(n: number) => "₹" + compact.format(n)}
              />
              <Tooltip
                content={({ active, payload }) =>
                  active && payload?.[0] ? (
                    <div className="ad-panel p-3 text-xs">
                      <p>{payload[0].payload.month}</p>
                      <b>{inr(payload[0].payload.revenue, 2)}</b>
                    </div>
                  ) : null
                }
              />
              <Area
                dataKey="revenue"
                type="monotone"
                stroke="var(--ad-accent)"
                strokeWidth={2.8}
                dot={{ r: 3, fill: "var(--ad-surface)", strokeWidth: 2 }}
                fill="url(#ad-collection)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="grid h-[188px] place-content-center text-center text-sm ad-muted">
          No paid transactions in this period.
        </div>
      )}
      <div className="ad-row mt-2">
        <details className="ad-muted">
          <summary className="cursor-pointer">Monthly figures</summary>
          {series.map((s) => (
            <p key={s.month} className="mt-2">
              {s.month} · {inr(s.revenue, 2)}
            </p>
          ))}
        </details>
        <Link className="ad-link" to={adminLink("analytics")}>
          View analytics <ArrowUpRight size={14} />
        </Link>
      </div>
    </section>
  );
}

function Attention({ stats: s }: { stats: AdminStats }) {
  const tasks = [
    {
      tab: "verifications",
      status: "pending",
      name: "Owner verification",
      count: s.kyc_pending,
      icon: ShieldCheck,
      tone: "purple",
    },
    {
      tab: "properties",
      status: "pending_review",
      name: "Property reviews",
      count: s.properties_pending,
      icon: Building2,
      tone: "blue",
    },
    {
      tab: "bookings",
      status: "new",
      name: "New bookings",
      count: s.bookings.new,
      icon: CalendarCheck2,
      tone: "green",
    },
    {
      tab: "complaints",
      status: "open",
      name: "Open complaints",
      count: s.complaints.open_only,
      icon: MessagesSquare,
      tone: "orange",
    },
    {
      tab: "payments",
      status: "overdue",
      name: "Overdue payments",
      count: s.overdue_payments,
      icon: Clock3,
      tone: "rose",
    },
  ] as const;
  return (
    <section className="ad-panel ad-inset flex flex-col">
      <h2 className="mb-3">Needs attention</h2>
      {tasks.map(({ tab, name, count, status, icon: Icon, tone }) => (
        <Link key={tab} className="ad-task" to={adminLink(tab, status)}>
          <span className="ad-icon" data-tone={tone}>
            <Icon size={17} />
          </span>
          {name}
          <strong className="ml-auto">{count ?? "—"}</strong>
          <ChevronRight size={15} className="ad-muted" />
        </Link>
      ))}
    </section>
  );
}

function Recent({ stats: s }: { stats: AdminStats }) {
  const [tab, set] = useState<"bookings" | "complaints" | "users">("bookings");
  const rows: {
    title: string;
    sub: string;
    date: string | null;
    status: string;
    src?: string;
    id: string;
  }[] =
    tab === "bookings"
      ? s.recent_bookings.map((b) => ({
          title: b.student_name,
          sub: b.property_name,
          date: b.created_at,
          status: b.status,
          id: b.id,
        }))
      : tab === "complaints"
        ? s.recent_complaints.map((c) => ({
            title: c.title,
            sub: c.property_name,
            date: c.created_at,
            status: c.status,
            id: c.id,
          }))
        : s.recent_users.map((u) => ({
            title: u.full_name,
            sub: u.email,
            date: u.joined_at,
            status: u.role,
            src: u.avatar_url,
            id: u.user_id || u.email,
          }));
  return (
    <section className="ad-panel ad-inset">
      <div className="ad-row mb-2">
        <h2>Recent activity</h2>
        <select
          aria-label="Recent activity type"
          value={tab}
          onChange={(e) => set(e.target.value as typeof tab)}
        >
          <option value="bookings">Bookings</option>
          <option value="complaints">Complaints</option>
          <option value="users">New users</option>
        </select>
      </div>
      {!rows.length && <p className="ad-muted py-6">No {tab} recorded yet.</p>}
      {rows.slice(0, 4).map((row) => (
        <Link
          className="ad-task"
          key={row.id}
          to={adminLink(tab, "all") + "&q=" + encodeURIComponent(row.id)}
        >
          {tab === "users" ? (
            <ProfilePhoto src={row.src} className="size-8" />
          ) : (
            <span data-tone={tab === "bookings" ? "blue" : "orange"} className="ad-icon">
              {tab === "bookings" ? <CalendarCheck2 size={16} /> : <MessagesSquare size={16} />}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate">{row.title || "Unknown"}</p>
            <p className="ad-muted truncate">{row.sub}</p>
          </div>
          <span className="ad-muted hidden sm:inline">{fmtDate(row.date)}</span>
          <State value={row.status} />
        </Link>
      ))}
      <Link className="ad-link mt-3" to={adminLink(tab, "all")}>
        All {tab}
        <ChevronRight size={14} />
      </Link>
    </section>
  );
}

function Occupancy({ stats: s }: { stats: AdminStats }) {
  return (
    <section className="ad-panel ad-inset">
      <div className="ad-row">
        <h2>Bed occupancy</h2>
        <BedDouble size={19} className="ad-muted" />
      </div>
      <div className="ad-capacity">
        <div
          className="ad-ring"
          style={{
            background:
              "conic-gradient(var(--ad-accent) " + Math.min(s.occupancy, 100) + "%, var(--ad-wash) 0)",
          }}
        >
          <div>{s.beds_total ? s.occupancy + "%" : "—"}</div>
        </div>
        <div className="space-y-3">
          {[
            ["Occupied", s.beds_occupied],
            ["Unoccupied", Math.max(0, s.beds_total - s.beds_occupied)],
            ["Total beds", s.beds_total],
          ].map(([key, v]) => (
            <div key={key} className="ad-row">
              <span className="ad-muted">{key}</span>
              <b>{v}</b>
            </div>
          ))}
        </div>
      </div>
      <div className="ad-row border-t border-line pt-4">
        <span className="ad-muted">{s.rooms_total} rooms in total</span>
        <Link className="ad-link" to={adminLink("properties")}>
          Properties
          <ChevronRight size={14} />
        </Link>
      </div>
    </section>
  );
}

export function Overview() {
  const [months, select] = useState(6);
  const query = useQuery(adminStatsQuery);
  const s = query.data;
  if (!s)
    return query.isLoading ? (
      <Loading label="Loading overview" layout="activity" />
    ) : (
      <Retry retry={query.refetch} />
    );
  const cards: {
    tab: Queue;
    name: string;
    value: string;
    info: string;
    tone: string;
    icon: typeof Users;
    status?: string;
  }[] = [
    {
      tab: "users",
      name: "Total users",
      value: s.users_total.toLocaleString("en-IN"),
      info: s.users_by_role.student + " students · " + s.users_by_role.owner + " owners",
      icon: Users,
      tone: "blue",
    },
    {
      tab: "properties",
      name: "Properties",
      value: String(s.properties_total),
      info: s.properties_active + " active · " + s.properties_pending + " in review",
      icon: Building2,
      tone: "purple",
    },
    {
      tab: "payments",
      status: "paid",
      name: "Total collected",
      value: inr(s.collected_total),
      info: "All paid transactions",
      icon: HandCoins,
      tone: "green",
    },
    {
      tab: "bookings",
      name: "Bookings",
      value: String(s.bookings.total),
      info: s.bookings.approved + " approved · " + s.bookings.new + " new",
      icon: CalendarCheck2,
      tone: "orange",
    },
  ];
  function download() {
    if (!s) return;
    exportCsv("overview", [
      ["Platform metric", "Value"],
      ["Users", s.users_total],
      ["Properties", s.properties_total],
      ["Bookings", s.bookings.total],
      ["Open complaints", s.complaints.open_only],
      ["Complaints in progress", s.complaints.open - s.complaints.open_only],
      ["Pending owner verification", s.kyc_pending],
      ["Properties in review", s.properties_pending],
      ["Total beds", s.beds_total],
      ["Occupied beds", s.beds_occupied],
      ["Collected all time (INR)", s.collected_total],
      ["Unpaid payments", s.pending_payments],
      ["Of which overdue", s.overdue_payments],
      [],
      ["Month", "Collections (INR)"],
      ...s.revenue_series.slice(-months).map((p) => [p.month, p.revenue]),
    ]);
  }
  return (
    <>
      <Heading
        title="Platform overview"
        description="All properties · Lifetime totals and current operations"
      >
        <Refresh query={query} />
        <button onClick={download} className="ad-btn primary">
          <Download size={15} />
          Export report
        </button>
      </Heading>
      {query.isError && <Retry retry={query.refetch} />}
      <div className="ad-tiles">
        {cards.map(({ tab, name, value, info, icon: Icon, tone, status }) => (
          <Link
            data-testid={"admin-stat-" + tab}
            className="ad-panel ad-tile"
            key={tab}
            data-tone={tone}
            to={adminLink(tab, status)}
          >
            <div className="flex items-center gap-2">
              <span className="ad-icon">
                <Icon size={18} />
              </span>
              {name}
              <ArrowUpRight className="ml-auto ad-muted" size={15} />
            </div>
            <strong>{value}</strong>
            <span className="ad-muted">{info}</span>
          </Link>
        ))}
      </div>
      <div className="ad-pair">
        <Collections stats={s} months={months} select={select} />
        <Attention stats={s} />
      </div>
      <div className="ad-pair">
        <Recent stats={s} />
        <Occupancy stats={s} />
      </div>
    </>
  );
}
