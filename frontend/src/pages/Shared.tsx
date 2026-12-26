import {StudentProfile} from "@/components/StudentProfile";
import { SignatureSettings } from "@/components/PaymentSignature";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { PenLine, Bell, Check, ChevronRight, Lock, MessageSquare, Palette, Send, User, Users, Building2, CreditCard, AlertTriangle, CalendarDays } from "lucide-react";
import { apiGet, apiPatch, apiPost, errMsg } from "@/lib/api";
import type { AdminProperty, AdminStats, AdminUser, Booking, Complaint, ConversationView, Message, Payment, Profile } from "@/lib/types";
import { Empty, PageHeader, Pill, StatCard, statusTone } from "@/components/shell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RevenueChart, OccupancyDonut } from "@/pages/Owner";
import { fmtDate, fmtTime, initials, inr } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import { useMe } from "@/lib/useMe";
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
  const s = useQuery({ queryKey: ["admin-stats"], queryFn: () => apiGet<AdminStats>("/admin/stats"), refetchInterval: 15000 });
  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => apiGet<{ roles: string[]; users: AdminUser[] }>("/admin/users") });
  const bookings = useQuery({ queryKey: ["admin-bookings"], queryFn: () => apiGet<Booking[]>("/admin/bookings") });
  const pays = useQuery({ queryKey: ["admin-payments"], queryFn: () => apiGet<Payment[]>("/admin/payments") });
  const comps = useQuery({ queryKey: ["admin-complaints"], queryFn: () => apiGet<Complaint[]>("/admin/complaints") });
  const setRole = useMutation({ mutationFn: (a: { id: string; role: string }) => apiPatch(`/admin/users/${a.id}/role`, { role: a.role }), onSuccess: () => { toast.success("Role updated"); queryClient.invalidateQueries({ queryKey: ["admin-users"] }); queryClient.invalidateQueries({ queryKey: ["admin-stats"] }); }, onError: (e) => toast.error(errMsg(e)) });
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") || "overview";
  const x = s.data;
  return (
    <div className="w-full min-w-0">
      <PageHeader title="Admin Dashboard" subtitle="A clear overview of activity and health across your hostel platform" />
      <Tabs value={tab} onValueChange={(v) => setSp({ tab: v }, { replace: true })}>
        <TabsList variant="line" className="mb-5 h-auto w-full max-w-full justify-start gap-1 overflow-x-auto border-b border-line">
          {["overview", "verifications", "properties", "users", "bookings", "payments", "complaints", "theme"].map((v) => (
            <TabsTrigger key={v} value={v} className="h-10 flex-none px-3 capitalize" data-testid={`admin-tab-${v}`}>
              {v === "theme" ? <><Palette className="mr-1.5 h-3.5 w-3.5" />Theme</> : v}
              {v === "verifications" && !!x?.kyc_pending && <span className="ml-1.5 rounded-full bg-[#EF4444] px-1.5 text-[10px] font-bold text-white">{x.kyc_pending}</span>}
              {v === "properties" && !!x?.properties_pending && <span className="ml-1.5 rounded-full bg-[#EF4444] px-1.5 text-[10px] font-bold text-white">{x.properties_pending}</span>}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview">
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard testid="admin-stat-users" icon={<Users className="h-4 w-4 text-violet-brand" />} label="Total users" value={x?.users_total ?? "—"} sub={x && `${x.users_by_role.student ?? 0} students · ${x.users_by_role.owner ?? 0} owners`} />
            <StatCard testid="admin-stat-properties" icon={<Building2 className="h-4 w-4 text-violet-brand" />} label="Properties" value={x?.properties_total ?? "—"} sub={x && `${x.properties_active} active · ${x.properties_pending} need review`} />
            <StatCard testid="admin-stat-collected" icon={<CreditCard className="h-4 w-4 text-violet-brand" />} label="Rent collected" value={x ? inr(x.collected_total) : "—"} sub={x && `${x.pending_payments} pending payments`} />
            <StatCard testid="admin-stat-complaints" icon={<AlertTriangle className="h-4 w-4 text-violet-brand" />} label="Open complaints" value={x?.complaints.open ?? "—"} sub={x && `${x.bookings.new} new booking requests`} />
          </div>
          <div className="mt-5 grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]">
            <section className="card-soft min-w-0 overflow-hidden p-4 sm:p-5">
              <div className="mb-3"><h2 className="font-bold text-ink">Platform revenue</h2><p className="mt-1 text-xs text-ink-2">Collected rent over the last 12 months</p></div>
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
                <div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{u.full_name || u.email}</p><p className="truncate text-xs text-ink-2">{u.email}</p></div><Pill tone="violet">{u.role}</Pill>
              </div>)}
              {!x?.recent_users.length && <p className="py-4 text-sm text-ink-2">No new users to show.</p>}
            </section>
          </div>
        </TabsContent>
        <TabsContent value="users"><div className="card-soft overflow-x-auto p-5"><table className="w-full min-w-[600px] text-sm" data-testid="admin-users-table">
          <thead><tr className="text-left text-xs text-ink-2"><th className="py-2">Name</th><th>Email</th><th>Joined</th><th>Role</th></tr></thead>
          <tbody>{users.data?.users.map((u) => <tr key={u.user_id} className="border-t border-line"><td className="py-3 font-semibold">{u.full_name || "—"}</td><td>{u.email || "—"}</td><td>{fmtDate(u.joined_at)}</td>
            <td><select value={u.role} onChange={(e) => setRole.mutate({ id: u.user_id, role: e.target.value })} className="rounded-lg border border-line px-2 py-1 text-xs" data-testid={`admin-role-select-${u.user_id}`}>{users.data.roles.map((r) => <option key={r} value={r}>{r}</option>)}</select></td></tr>)}</tbody>
        </table>{users.data?.users.length === 0 && <p className="py-4 text-sm text-ink-2">No users yet.</p>}</div></TabsContent>
        <TabsContent value="verifications"><KycQueue /></TabsContent>
        <TabsContent value="properties"><PropertyReview /></TabsContent>
        <TabsContent value="bookings"><div className="card-soft p-5">{bookings.data?.map((b) => <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 text-sm last:border-0"><span><b>{b.student_name}</b> → {b.property_name}</span><span className="text-xs text-ink-2">{fmtDate(b.created_at)}</span><Pill tone={statusTone(b.status)}>{b.status}</Pill></div>)}</div></TabsContent>
        <TabsContent value="payments"><div className="card-soft overflow-x-auto p-5"><table className="w-full min-w-[600px] text-sm" data-testid="admin-payments-table"><thead><tr className="text-left text-xs text-ink-2"><th className="py-2">Tenant</th><th>Property</th><th>Description</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>{pays.data?.slice(0, 100).map((p) => <tr key={p.id} className="border-t border-line"><td className="py-2.5">{p.student_name}</td><td>{p.property_name}</td><td>{p.description}</td><td className="font-semibold">{inr(p.amount)}</td><td><Pill tone={statusTone(p.status)}>{p.status}</Pill></td></tr>)}</tbody></table></div></TabsContent>
        <TabsContent value="complaints"><div className="card-soft p-5">{comps.data?.map((c) => <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-3 text-sm last:border-0"><span><b>{c.title}</b> <span className="text-ink-2">· {c.property_name} · {c.student_name}</span></span><div className="flex gap-1.5"><Pill tone={statusTone(c.priority)}>{c.priority}</Pill><Pill tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Pill></div></div>)}</div></TabsContent>
        <TabsContent value="theme"><ThemeSwitcher /></TabsContent>
      </Tabs>
    </div>
  );
}

export function Messages() {
  const { data: me } = useMe();
  const [sp, setSp] = useSearchParams();
  const active = sp.get("c");
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const convs = useQuery({ queryKey: ["convs"], queryFn: () => apiGet<ConversationView[]>("/conversations"), refetchInterval: 8000 });
  const [selected,choose]=useState(active)
  const cur = convs.data?.find(c=>c.id===(active??selected)) ?? (!active?convs.data?.[0]:undefined)
  const timeline=useRef<HTMLDivElement>(null)
  const msgs=useQuery({queryKey:["msgs",cur?.id],queryFn:()=>apiGet<Message[]>(`/conversations/${cur!.id}/messages`),enabled:!!cur,refetchInterval:5000})
  useEffect(()=>{setText("");if(active)choose(active)},[cur?.id,active])
  useEffect(()=>{const el=timeline.current;if(el)el.scrollTop=el.scrollHeight},[cur?.id,msgs.data?.length])
  const send=useMutation({mutationFn:({id,body}:{id:string;body:string})=>apiPost<Message>(`/conversations/${id}/messages`,{text:body}),
    onSuccess:(_,v)=>{if(cur?.id===v.id)setText("");queryClient.invalidateQueries({queryKey:["msgs",v.id]});queryClient.invalidateQueries({queryKey:["convs"]})},
    onError:e=>toast.error(errMsg(e))})
  const list=(convs.data??[]).filter(c=>(c.peer_name+" "+c.property_name).toLowerCase().includes(search.toLowerCase()))
  return (
    <div>
      <PageHeader title="Messages" />
      {(convs.isError||msgs.isError)&&<button className="btn-outline" onClick={()=>{convs.refetch();if(cur)msgs.refetch()}}>Retry loading messages</button>}
      {convs.data?.length === 0 ? <Empty icon={<MessageSquare className="h-5 w-5" />} title="No conversations yet" hint="Conversations start automatically when you send or receive a booking request." /> : (
        <div className="card-soft grid h-[calc(100vh-220px)] min-h-[460px] grid-rows-[minmax(0,1fr)] overflow-hidden md:grid-cols-[280px_minmax(0,1fr)]">
          <div className={cn("flex min-h-0 min-w-0 flex-col border-r border-line", cur && active && "hidden md:flex")}>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search conversations..." className="m-3 rounded-full border border-line px-4 py-2 text-sm outline-none" data-testid="messages-search-input" />
            <div className="flex-1 overflow-y-auto">{list.map((c) => (
              <button key={c.id} onClick={() => setSp({ c: c.id })} data-testid={`conversation-${c.id}`} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left transition-colors", cur?.id === c.id ? "bg-lav-3" : "hover:bg-lav-3/60")}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-brand text-xs font-bold text-white">{initials(c.peer_name)}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-ink">{c.peer_name}</p><p className="truncate text-xs text-ink-2">{c.property_name} · {c.last_message || c.property_name}</p></div>
                <span className="text-[10px] text-ink-2">{fmtTime(c.last_at)}</span>
              </button>))}</div>
          </div>
          {cur && <div className={cn("flex min-h-0 flex-col", !active && "hidden md:flex")}>
            <div className="flex items-center gap-3 border-b border-line px-4 py-3"><button onClick={() => setSp({})} className="text-xs font-semibold text-violet-brand md:hidden" data-testid="messages-back-button">← Back</button><span className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-brand text-xs font-bold text-white">{initials(cur.peer_name)}</span><div><p className="text-sm font-bold text-ink" data-testid="chat-peer-name">{cur.peer_name}</p><p className="text-xs capitalize text-ink-2">{cur.peer_role === "owner" ? "Property Owner" : cur.peer_role}{cur.property_name && ` · ${cur.property_name}`}</p></div>{cur.property_id&&<Link className="ml-auto shrink-0 text-xs font-medium text-violet-brand" to={me?.profile.role==="owner"?"/owner/properties/"+cur.property_id+"?tab=requests":"/student/stay"}>{me?.profile.role==="owner"?"Requests":"My Stay"} →</Link>}</div>
            <div ref={timeline} className="flex-1 space-y-3 overflow-y-auto bg-lav/40 p-4" data-testid="chat-messages">{msgs.data?.map((m) => { const mine = m.sender_id === me?.profile.user_id;
             if(m.event)return <div key={m.id} className="mx-auto max-w-lg whitespace-pre-wrap break-words rounded-lg border border-line bg-card px-4 py-3 text-sm"><span className="mb-1 block text-xs font-medium text-violet-brand">{m.sender_name} · {fmtDate(m.created_at)} · {fmtTime(m.created_at)}</span>{m.text}</div>
             return (
              <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}><div className={cn("max-w-[78%] break-words rounded-lg px-4 py-2.5 text-sm", mine ? "rounded-br-sm bg-violet-brand text-white" : "rounded-bl-sm bg-white text-ink shadow-sm")}>{m.text}<p className={cn("mt-1 text-[10px]", mine ? "text-white/75" : "text-ink-2")}>{fmtTime(m.created_at)}</p></div></div>); })}</div>
            <form className="flex items-center gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if(text.trim()&&!send.isPending)send.mutate({id:cur.id,body:text.trim()}); }}>
              <input maxLength={2000} disabled={send.isPending} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message..." className="flex-1 rounded-full border border-line px-4 py-2.5 text-sm outline-none focus:border-violet-brand" data-testid="chat-message-input" />
              <button disabled={send.isPending || !text.trim()} className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-brand text-white transition-transform active:scale-90 disabled:opacity-50" data-testid="chat-send-button" aria-label="Send"><Send className="h-4 w-4" /></button>
            </form>
          </div>}
        </div>
      )}
    </div>
  );
}

type Field = [keyof Profile, string, string?];
export function ProfilePage() {
  const { data } = useMe();
  const p = data?.profile;
  const [f, setF] = useState<Partial<Profile>>({});
  const v = (k: keyof Profile) => String(f[k] ?? p?.[k] ?? "");
  const save = useMutation({ mutationFn: () => apiPatch<Profile>("/me", f), onSuccess: () => { toast.success("Profile saved"); setF({}); queryClient.invalidateQueries({ queryKey: ["me"] }); }, onError: (e) => toast.error(errMsg(e)) });
  if (!p) return null;
  if (p.role==="student")return <StudentProfile key={p.user_id} profile={p}/>;
  const groups: Record<string, Field[]> = p.role === "owner" ? { Payout: [["upi_id", "UPI ID for payouts"]] } : {
    Personal: [["full_name", "Full Name"], ["phone", "Phone Number"], ["city", "City"]],
    Business: [["business_name", "Business Name"], ["business_address", "Address"], ["upi_id", "UPI ID for payouts"]]
  };
  return (
    <div>
      <div className="grad-violet mb-5 flex flex-wrap items-center gap-4 rounded-2xl p-6 text-white" data-testid="profile-banner">
        {p.avatar_url ? <img src={p.avatar_url} alt="" className="h-20 w-20 rounded-full object-cover ring-4 ring-white/40" /> : <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white/20 text-2xl font-extrabold">{initials(p.full_name)}</span>}
        <div><p className="text-2xl font-extrabold" data-testid="profile-name">{p.full_name}</p><p className="text-sm capitalize text-white/75">{p.role === "owner" ? "Property Owner" : p.role}</p><p className="text-sm text-white/75">{p.email}</p></div>
      </div>
      {p.role==="owner"&&<div className="card-soft mb-5 flex flex-wrap items-center justify-between gap-3 p-5"><div><h2 className="font-semibold text-ink">Host profile & verification</h2><p className="mt-1 text-sm text-ink-2">Manage personal and host identity details in your verified owner profile.</p></div><Link to="/owner/profile" className="btn-pill">Open owner profile <ChevronRight className="h-4 w-4"/></Link></div>}
      <Tabs defaultValue={Object.keys(groups)[0]}>
        <TabsList variant="line" className="mb-4 w-full justify-start overflow-x-auto">{Object.keys(groups).map((g) => <TabsTrigger key={g} value={g} data-testid={`profile-tab-${g.toLowerCase()}`}>{g}</TabsTrigger>)}</TabsList>
        {Object.entries(groups).map(([g, fields]) => (
          <TabsContent key={g} value={g}><div className="card-soft grid gap-4 p-5 sm:grid-cols-2">{fields.map(([k, label, type]) => (
            <label key={k} className="text-xs font-semibold text-ink-2">{label}<input type={type ?? "text"} value={v(k)} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={`${input} mt-1`} data-testid={`profile-${k}-input`} /></label>))}
            <button onClick={() => save.mutate()} disabled={save.isPending || Object.keys(f).length === 0} className="btn-pill sm:col-span-2" data-testid="profile-save-button">{save.isPending ? "Saving…" : "Save Changes"}</button></div></TabsContent>
        ))}
      </Tabs>
    </div>
  );
}

export function SettingsPage() {
  const {data}=useMe();
  const navigate=useNavigate();
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [notif, setNotif] = useState(() => localStorage.getItem("rn_notif") !== "off");
  const [dark, setDark] = useState(() => localStorage.getItem("rn_appearance") === "dark");
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("rn_appearance", dark ? "dark" : "light");
  }, [dark]);
  const rows = [
    { i: <User className="h-5 w-5" />, t: "Account", d: "Edit your profile and contact details", a: () => navigate(data?.profile.role==="owner"?"/owner/profile":"/profile"), id: "account" },
    ...(data?.profile.role==="owner" ? [{
      i: <PenLine className="h-5 w-5" />, t: "Payment signature", id: "payment-signature",
      d: "Save or manage your signature for payment approvals", a: () => setSignatureOpen(true),
    }] : []),
    { i: <Bell className="h-5 w-5" />, t: "Notifications", d: notif ? "Dashboard highlights and unread badges are on for this device" : "Highlights are off. Open the bell to see your inbox.", a: () => { const n = !notif; setNotif(n); localStorage.setItem("rn_notif", n ? "on" : "off"); window.dispatchEvent(new Event("rn-alerts")); toast.success(`Activity highlights ${n ? "enabled" : "disabled"}`); }, id: "notifications" },
    { i: <Palette className="h-5 w-5" />, t: "Appearance", d: dark ? "Dark theme" : "Light theme", a: () => setDark((current) => !current), id: "appearance" },
    { i: <Lock className="h-5 w-5" />, t: "Privacy & Security", d: "Password changes and resets are not available yet", a: () => toast.info("Password changes and resets are not available yet"), id: "privacy" },
  ];
  return (
    <div>
      <PageHeader title="Settings" />
      {signatureOpen&&<SignatureSettings close={()=>setSignatureOpen(false)}/>}
      <div className="card-soft overflow-hidden rounded-lg divide-y divide-line">{rows.map((r) => (
        <button key={r.id} onClick={r.a} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-lav-3" data-testid={`settings-${r.id}`}>
          <span className="text-violet-brand">{r.i}</span><div className="flex-1"><p className="font-bold text-ink">{r.t}</p><p className="text-xs text-ink-2">{r.d}</p></div><ChevronRight className="h-4 w-4 text-ink-2" />
        </button>))}</div>
    </div>
  );
}
