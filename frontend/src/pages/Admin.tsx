import { adminStatsQuery } from "@/lib/dashboardQueries";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { Loading } from "@/components/Loading";
import { DashboardActivity } from "@/components/DashboardActivity";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Check, Palette, Users, Building2, CreditCard, AlertTriangle, CalendarDays } from "lucide-react";
import { apiGet, apiPatch, errMsg } from "@/lib/api";
import type { AdminUser, Booking, Complaint, Payment } from "@/lib/types";
import { PageHeader, Pill, StatCard, statusTone } from "@/components/shell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RevenueChart, OccupancyDonut } from "@/components/PortfolioCharts";
import { fmtDate, inr } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { KycQueue, PropertyReview } from "@/components/AdminReview";
import { useTheme, type AppTheme } from "@/lib/theme";

const input = "w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-brand";

// ─── Admin Theme Switcher ─────────────────────────────────────────────────────
const THEMES: { id: AppTheme; label: string; desc: string; swatches: string[] }[] = [
  {
    id: "violet",
    label: "Violet Theme",
    desc: "The original violet palette with purple accents.",
    swatches: ["#7C3AED", "#6D28D9", "#4C1D95", "#EDE9FE", "#F4F0FA"],
  },
  {
    id: "blue",
    label: "Blue Theme",
    desc: "Professional navy-blue palette — Navy #102B55 · Blue #1765E8 · Orange #FF8A24 · Cream bg.",
    swatches: ["#1765E8", "#102B55", "#FF8A24", "#DBEAFE", "#F0F4FF"],
  },
];

function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  return (
    <div>
      <PageHeader
        title="Brand Theme"
        subtitle="Choose the colour palette for the entire platform. This change is instant and visible to all users on this device until saved server-side."
      />
      <div className="grid gap-5 sm:grid-cols-2">
        {THEMES.map((t) => (
          <button
            key={t.id}
            onClick={() => { setTheme(t.id); toast.success(`Switched to ${t.label}`); }}
            data-testid={`theme-option-${t.id}`}
            className={cn(
              "group relative overflow-hidden rounded-2xl border-2 p-5 text-left transition-all duration-200",
              theme === t.id
                ? "border-violet-brand shadow-lg shadow-violet-brand/15"
                : "border-line bg-white hover:border-violet-brand/50 hover:shadow-md",
            )}
          >
            {/* active badge */}
            {theme === t.id && (
              <span className="absolute right-4 top-4 flex h-6 w-6 items-center justify-center rounded-full bg-violet-brand text-white shadow">
                <Check className="h-3.5 w-3.5" />
              </span>
            )}

            {/* colour swatches */}
            <div className="flex gap-1.5 mb-4">
              {t.swatches.map((c) => (
                <span key={c} className="h-8 w-8 rounded-lg border border-black/5 shadow-sm"
                  style={{ background: c }} />
              ))}
            </div>

            <p className="font-bold text-ink">{t.label}</p>
            <p className="mt-1 text-xs text-ink-2">{t.desc}</p>

            {/* live preview strip */}
            <div className="mt-4 flex items-center gap-2 rounded-xl p-3"
              style={{ background: t.id === "violet" ? "#F4F0FA" : "#F0F4FF" }}>
              <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
                style={{ background: t.id === "violet" ? "#7C3AED" : "#1765E8" }}>Active</span>
              <span className="text-xs font-medium" style={{ color: t.id === "violet" ? "#6B5E82" : "#3B5278" }}>
                {t.id === "violet" ? "Residential Nexus violet" : "Residential Nexus blue"}
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* Blue theme detail card */}
      <div className="mt-6 card-soft p-5">
        <p className="font-bold text-ink flex items-center gap-2"><Palette className="h-4 w-4 text-violet-brand" />Blue Theme Colours</p>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { name: "Navy", hex: "#102B55" },
            { name: "Blue", hex: "#1765E8" },
            { name: "Orange", hex: "#FF8A24" },
            { name: "Cream", hex: "#F0F4FF" },
          ].map((c) => (
            <div key={c.hex} className="flex items-center gap-3 rounded-xl border border-line bg-white p-3">
              <span className="h-9 w-9 shrink-0 rounded-lg border border-black/5 shadow-sm" style={{ background: c.hex }} />
              <div><p className="text-xs font-bold text-ink">{c.name}</p><p className="text-[11px] text-ink-2">{c.hex}</p></div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-ink-2">These colours replace the violet brand tokens across all components, buttons, gradients and charts. The final palette choice should be confirmed with the team before production deployment.</p>
      </div>
    </div>
  );
}

export function AdminHome() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") || "overview";
  const s = useQuery({ ...adminStatsQuery, refetchInterval: 15000 });
  const users = useQuery({ queryKey: ["admin-users"], enabled: tab === "users", queryFn: () => apiGet<{ roles: string[]; users: AdminUser[] }>("/admin/users") });
  const bookings = useQuery({ queryKey: ["admin-bookings"], enabled: tab === "bookings", queryFn: () => apiGet<Booking[]>("/admin/bookings") });
  const pays = useQuery({ queryKey: ["admin-payments"], enabled: tab === "payments", queryFn: () => apiGet<Payment[]>("/admin/payments") });
  const comps = useQuery({ queryKey: ["admin-complaints"], enabled: tab === "complaints", queryFn: () => apiGet<Complaint[]>("/admin/complaints") });
  const setRole = useMutation({ mutationFn: (a: { id: string; role: string }) => apiPatch(`/admin/users/${a.id}/role`, { role: a.role }), onSuccess: () => { toast.success("Role updated"); queryClient.invalidateQueries({ queryKey: ["admin-users"] }); queryClient.invalidateQueries({ queryKey: ["admin-stats"] }); }, onError: (e) => toast.error(errMsg(e)) });
  const x = s.data;
  const tabQueries = { overview: s, users, bookings, payments: pays, complaints: comps };
  const activeQuery = tabQueries[tab as keyof typeof tabQueries];
  return (
    <div className="w-full min-w-0">
      <PageHeader title="Admin Dashboard" subtitle="Manage users, properties and verification requests" />
      <Tabs value={tab} onValueChange={(v) => setSp({ tab: v }, { replace: true })}>
        <TabsList variant="line" className="mb-5 grid h-auto! w-full max-w-full grid-cols-2 justify-start gap-1 border-b border-line min-[370px]:grid-cols-3 sm:flex sm:flex-wrap">
          {["overview", "verifications", "properties", "users", "bookings", "payments", "complaints", "theme"].map((v) => (
            <TabsTrigger key={v} value={v} className="h-9 flex-none px-0.5 text-xs capitalize sm:h-10 sm:px-3 sm:text-sm" data-testid={`admin-tab-${v}`}>
              {v === "theme" ? <><Palette className="mr-1.5 h-3.5 w-3.5" />Theme</> : v}
              {v === "verifications" && !!x?.kyc_pending && <span className="ml-1.5 rn-unread">{x.kyc_pending}</span>}
              {v === "properties" && !!x?.properties_pending && <span className="ml-1.5 rn-unread">{x.properties_pending}</span>}
            </TabsTrigger>
          ))}
        </TabsList>
        {activeQuery?.isLoading ? <Loading label={`Loading ${tab}`} layout={tab === "overview" ? "activity" : "ledger"} />
          : activeQuery?.isError && !activeQuery.data ? <button className="btn-outline" onClick={() => activeQuery.refetch()}>Retry loading {tab}</button>
          : <>
        <TabsContent value="overview">
          <DashboardActivity>
          <h2 className="mb-3 text-base font-semibold">Platform totals</h2>
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard testid="admin-stat-users" icon={<Users className="h-4 w-4 text-violet-brand" />} label="Total users" value={x?.users_total ?? "—"} sub={x && `${x.users_by_role.student ?? 0} students · ${x.users_by_role.owner ?? 0} owners`} />
            <StatCard testid="admin-stat-properties" icon={<Building2 className="h-4 w-4 text-violet-brand" />} label="Properties" value={x?.properties_total ?? "—"} sub={x && `${x.properties_active} active · ${x.properties_pending} need review`} />
            <StatCard testid="admin-stat-collected" icon={<CreditCard className="h-4 w-4 text-violet-brand" />} label="Total collected" value={x ? inr(x.collected_total) : "—"} sub={x && `${x.pending_payments} pending payments`} />
            <StatCard testid="admin-stat-complaints" icon={<AlertTriangle className="h-4 w-4 text-violet-brand" />} label="Open complaints" value={x?.complaints?.open ?? "—"} sub={x && `${x.bookings.new} new booking requests`} />
          </div>
          <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]">
            <section className="card-soft min-w-0 overflow-hidden p-4 sm:p-5">
              <div className="mb-3"><h2 className="font-bold text-ink">Platform revenue</h2><p className="mt-1 text-xs text-ink-2">Payments received by month</p></div>
              <div className="h-[220px] min-w-0"><RevenueChart data={x?.revenue_series ?? []} /></div>
            </section>
            <section className="card-soft min-w-0 p-4 sm:p-5">
              <div className="mb-3"><h2 className="font-bold text-ink">Bed occupancy</h2><p className="mt-1 text-xs text-ink-2">Current platform-wide availability</p></div>
              <OccupancyDonut occupied={x?.beds_occupied ?? 0} total={x?.beds_total ?? 0} />
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3">
                <div><p className="text-xs text-ink-2">Total beds</p><p className="mt-1 text-lg font-bold text-ink">{x?.beds_total ?? "—"}</p></div>
                <div><p className="text-xs text-ink-2">Pending KYC</p><p className="mt-1 text-lg font-bold text-ink">{x?.kyc_pending ?? "—"}</p></div>
              </div>
            </section>
          </div>
          <div className="mt-5 grid min-w-0 gap-5 md:grid-cols-2 2xl:grid-cols-3">
            <section className="card-soft min-w-0 p-4 sm:p-5">
              <div className="mb-2 flex items-center justify-between gap-2"><h2 className="font-bold text-ink">Recent bookings</h2><CalendarDays className="h-4 w-4 text-violet-brand" /></div>
              {(x?.recent_bookings ?? []).slice(0, 4).map((b) => <div key={b.id} className="flex min-w-0 items-center justify-between gap-3 border-t border-line py-3 first:border-t-0">
                <div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{b.student_name}</p><p className="truncate text-xs text-ink-2">{b.property_name}</p></div><Pill tone={statusTone(b.status)}>{b.status}</Pill>
              </div>)}
              {!x?.recent_bookings.length && <p className="py-4 text-sm text-ink-2">No recent booking activity.</p>}
            </section>
            <section className="card-soft min-w-0 p-4 sm:p-5">
              <div className="mb-2 flex items-center justify-between gap-2"><h2 className="font-bold text-ink">Recent complaints</h2><AlertTriangle className="h-4 w-4 text-violet-brand" /></div>
              {(x?.recent_complaints ?? []).slice(0, 4).map((c) => <div key={c.id} className="border-t border-line py-3 first:border-t-0">
                <div className="flex items-start justify-between gap-2"><p className="min-w-0 truncate text-sm font-semibold text-ink">{c.title}</p><Pill tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Pill></div><p className="mt-1 truncate text-xs text-ink-2">{c.property_name} · {c.student_name}</p>
              </div>)}
              {!x?.recent_complaints.length && <p className="py-4 text-sm text-ink-2">No recent complaints.</p>}
            </section>
            <section className="card-soft min-w-0 p-4 sm:p-5">
              <div className="mb-2 flex items-center justify-between gap-2"><h2 className="font-bold text-ink">New users</h2><Users className="h-4 w-4 text-violet-brand" /></div>
              {(x?.recent_users ?? []).slice(0, 4).map((u, i) => <div key={`${u.email}-${i}`} className="flex min-w-0 items-center justify-between gap-3 border-t border-line py-3 first:border-t-0">
                <ProfilePhoto className="size-8" src={u.avatar_url}/><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{u.full_name || u.email}</p><p className="truncate text-xs text-ink-2">{u.email}</p></div><Pill tone="violet">{u.role}</Pill>
              </div>)}
              {!x?.recent_users.length && <p className="py-4 text-sm text-ink-2">No new users to show.</p>}
            </section>
          </div>
          </DashboardActivity>
        </TabsContent>
        <TabsContent value="users"><div className="card-soft overflow-x-auto p-5"><table className="w-full min-w-[600px] text-sm" data-testid="admin-users-table">
          <thead><tr className="text-left text-xs text-ink-2"><th className="py-2">Name</th><th>Email</th><th>Joined</th><th>Role</th></tr></thead>
          <tbody>{users.data?.users.map((u) => <tr key={u.user_id} className="border-t border-line"><td className="py-3 font-semibold"><span className="flex items-center gap-2"><ProfilePhoto className="size-8" src={u.avatar_url}/>{u.full_name || "—"}</span></td><td>{u.email || "—"}</td><td>{fmtDate(u.joined_at)}</td>
            <td><select value={u.role} onChange={(e) => setRole.mutate({ id: u.user_id, role: e.target.value })} className="rounded-lg border border-line px-2 py-1 text-xs" data-testid={`admin-role-select-${u.user_id}`}>{users.data.roles.map((r) => <option key={r} value={r}>{r}</option>)}</select></td></tr>)}</tbody>
        </table>{users.data?.users.length === 0 && <p className="py-4 text-sm text-ink-2">No users yet.</p>}</div></TabsContent>
        <TabsContent value="verifications"><KycQueue /></TabsContent>
        <TabsContent value="properties"><PropertyReview /></TabsContent>
        <TabsContent value="bookings"><div className="card-soft p-5">{bookings.data?.map((b) => <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 text-sm last:border-0"><span><b>{b.student_name}</b> → {b.property_name}</span><span className="text-xs text-ink-2">{fmtDate(b.created_at)}</span><Pill tone={statusTone(b.status)}>{b.status}</Pill></div>)}</div></TabsContent>
        <TabsContent value="payments"><div className="card-soft overflow-x-auto p-5"><table className="w-full min-w-[600px] text-sm" data-testid="admin-payments-table"><thead><tr className="text-left text-xs text-ink-2"><th className="py-2">Tenant</th><th>Property</th><th>Description</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>{pays.data?.slice(0, 100).map((p) => <tr key={p.id} className="border-t border-line"><td className="py-2.5">{p.student_name}</td><td>{p.property_name}</td><td>{p.description}</td><td className="font-semibold">{inr(p.amount)}</td><td><Pill tone={statusTone(p.status)}>{p.status}</Pill></td></tr>)}</tbody></table></div></TabsContent>
        <TabsContent value="complaints"><div className="card-soft p-5">{comps.data?.map((c) => <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 text-sm last:border-0"><span><b>{c.title}</b> <span className="text-ink-2">· {c.property_name} · {c.student_name}</span></span><div className="flex gap-1.5"><Pill tone={statusTone(c.priority)}>{c.priority}</Pill><Pill tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Pill></div></div>)}</div></TabsContent>
        <TabsContent value="theme"><ThemeSwitcher /></TabsContent>
        </>}
      </Tabs>
    </div>
  );
}
