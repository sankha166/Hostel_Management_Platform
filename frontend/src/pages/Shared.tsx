import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Bell, Check, ChevronRight, Lock, MessageSquare, Palette, Send, User } from "lucide-react";
import { apiGet, apiPatch, apiPost, errMsg } from "@/lib/api";
import type { AdminProperty, AdminStats, AdminUser, Booking, Complaint, ConversationView, Message, OwnerProperty, Payment, Profile } from "@/lib/types";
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
    desc: "Default purple-violet brand — the original Residential Nexus look.",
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
              <div><p className="text-xs font-bold text-ink">{c.name}</p><p className="text-[11px] text-ink-2 font-mono">{c.hex}</p></div>
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-ink-2">These colours replace the violet brand tokens across all components, buttons, gradients and charts. The final palette choice should be confirmed with the team before production deployment.</p>
      </div>
    </div>
  );
}

export function AdminHome() {
  const s = useQuery({ queryKey: ["admin-stats"], queryFn: () => apiGet<AdminStats>("/admin/stats") });
  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => apiGet<{ roles: string[]; users: AdminUser[] }>("/admin/users") });
  const bookings = useQuery({ queryKey: ["admin-bookings"], queryFn: () => apiGet<Booking[]>("/admin/bookings") });
  const pays = useQuery({ queryKey: ["admin-payments"], queryFn: () => apiGet<Payment[]>("/admin/payments") });
  const comps = useQuery({ queryKey: ["admin-complaints"], queryFn: () => apiGet<Complaint[]>("/admin/complaints") });
  const properties = useQuery({ queryKey: ["admin-properties"], queryFn: () => apiGet<OwnerProperty[]>("/owner/properties") });
  const setRole = useMutation({ mutationFn: (a: { id: string; role: string }) => apiPatch(`/admin/users/${a.id}/role`, { role: a.role }), onSuccess: () => { toast.success("Role updated"); queryClient.invalidateQueries({ queryKey: ["admin-users"] }); queryClient.invalidateQueries({ queryKey: ["admin-stats"] }); }, onError: (e) => toast.error(errMsg(e)) });
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") || "overview";
  const x = s.data;
  const nav = (v: string) => setSp({ tab: v }, { replace: true });
  return (
    <div className="min-w-0 space-y-6" data-testid="admin-dashboard">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#1765C0]">CampusNest administration</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-[#17375F] sm:text-3xl">Hello, Administrator!</h1><p className="mt-1 text-sm text-[#667B93]">Explore information and activity across your properties.</p></div>
        <p className="text-xs text-[#71839A]">{new Date().toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}</p>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {label:"Properties",value:x?.properties_total??"—",sub:`${x?.properties_active??0} active · ${x?.properties_pending??0} under review`,icon:"⌂",tone:"blue"},
          {label:"Total beds",value:x?.beds_total??"—",sub:`${Math.max(0,(x?.beds_total??0)-(x?.beds_occupied??0))} available · ${x?.beds_occupied??0} occupied`,icon:"▦",tone:"sky"},
          {label:"Active tenants",value:x?.users_by_role.student??"—",sub:`${x?.users_total??0} total user accounts`,icon:"♙",tone:"green"},
          {label:"Rent collected",value:x?inr(x.collected_total):"—",sub:`${x?.pending_payments??0} payments pending`,icon:"₹",tone:"orange"},
        ].map((m)=> <div key={m.label} className="min-w-0 rounded-2xl border border-[#E2EAF2] bg-white p-4 shadow-[0_3px_16px_rgba(20,52,88,.045)] sm:p-5"><div className="flex items-center justify-between gap-2"><p className="text-[11px] font-semibold uppercase tracking-[.1em] text-[#71839A]">{m.label}</p><span className={cn("flex h-9 w-9 items-center justify-center rounded-xl text-sm font-bold",m.tone==="green"?"bg-emerald-50 text-emerald-600":m.tone==="orange"?"bg-orange-50 text-orange-600":"bg-blue-50 text-[#1765C0]")}>{m.icon}</span></div><p className="mt-3 break-words text-2xl font-bold tracking-tight text-[#17375F] sm:text-3xl">{m.value}</p><p className="mt-1 text-xs text-[#71839A]">{m.sub}</p></div>)}
      </div>
      <Tabs value={tab} onValueChange={nav}>
        <TabsList variant="line" className="flex h-auto w-full flex-wrap justify-start gap-1.5 border-b border-[#E2EAF2] pb-3">
          {["overview","verifications","properties","users","bookings","payments","complaints","theme"].map(v=><TabsTrigger key={v} value={v} className="max-w-full whitespace-nowrap px-3 py-2 text-xs capitalize sm:text-sm" data-testid={`admin-tab-${v}`}>{v}{v==="verifications"&&!!x?.kyc_pending? ` · ${x.kyc_pending}`:""}{v==="properties"&&!!x?.properties_pending?` · ${x.properties_pending}`:""}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="overview" className="mt-5 space-y-5">
          <div className="grid min-w-0 gap-5 xl:grid-cols-1">
            <div className="grid min-w-0 gap-5 sm:grid-cols-2">
              <section className="min-w-0 rounded-2xl border border-[#E2EAF2] bg-white p-4 shadow-sm sm:p-5"><div className="mb-3 flex items-center justify-between gap-2"><div><h2 className="font-semibold text-[#17375F]">Occupancy rate</h2><p className="text-xs text-[#71839A]">Across all active properties</p></div><span className="rounded-lg bg-blue-50 px-2 py-1 text-xs font-semibold text-[#1765C0]">{x?.occupancy??0}%</span></div><OccupancyDonut occupied={x?.beds_occupied??0} total={x?.beds_total??0}/></section>
              <section className="min-w-0 rounded-2xl border border-[#E2EAF2] bg-white p-4 shadow-sm sm:p-5"><div className="mb-3 flex items-center justify-between gap-2"><h2 className="font-semibold text-[#17375F]">User accounts</h2><button onClick={()=>nav("users")} className="text-xs font-semibold text-[#1765C0]">View all →</button></div>{[{name:"Owners",n:x?.users_by_role.owner??0,icon:"⌂"},{name:"Students",n:x?.users_by_role.student??0,icon:"♙"},{name:"Admins",n:x?.users_by_role.admin??0,icon:"✦"}].map(r=><div key={r.name} className="flex items-center justify-between border-t border-[#EEF2F6] py-3"><span className="flex items-center gap-2 text-sm text-[#405B78]"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#1765C0]">{r.icon}</span>{r.name}</span><b className="text-sm text-[#17375F]">{r.n}</b></div>)}<p className="pt-2 text-xs text-[#71839A]">Total registered users: {x?.users_total??0}</p></section>
            </div>
            <section className="min-w-0 w-full overflow-hidden rounded-2xl border border-[#E2EAF2] bg-white shadow-sm"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F6] px-4 py-4 sm:px-5"><div><h2 className="font-semibold text-[#17375F]">All properties</h2><p className="text-xs text-[#71839A]">Latest properties across the platform</p></div><button onClick={()=>nav("properties")} className="text-xs font-semibold text-[#1765C0]">Manage properties →</button></div><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-[#F8FAFC] text-[10px] uppercase tracking-wider text-[#71839A]"><tr><th className="px-4 py-3">Property</th><th className="px-3 py-3">Owner</th><th className="px-3 py-3">Beds</th><th className="px-4 py-3">Status</th></tr></thead><tbody>{properties.data?.slice(0,7).map(p=><tr key={p.id} className="border-t border-[#EEF2F6]"><td className="px-4 py-3"><p className="font-semibold text-[#17375F]">{p.name}</p><p className="text-xs text-[#71839A]">{p.city}</p></td><td className="px-3 py-3 text-xs text-[#526A85]">{p.owner_name||"—"}</td><td className="px-3 py-3 text-xs text-[#526A85]">{p.beds_total}</td><td className="px-4 py-3"><Pill tone={statusTone(p.status)}>{p.status.replace("_"," ")}</Pill></td></tr>)}</tbody></table>{properties.isLoading&&<p className="p-5 text-sm text-[#71839A]">Loading properties…</p>}{properties.data?.length===0&&<p className="p-5 text-sm text-[#71839A]">No properties have been submitted yet.</p>}</div></section>
          </div>
          <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(280px,1fr)]">
            <section className="min-w-0 rounded-2xl border border-[#E2EAF2] bg-white p-4 shadow-sm sm:p-5"><div className="mb-3 flex items-center justify-between"><div><h2 className="font-semibold text-[#17375F]">Recent payments</h2><p className="text-xs text-[#71839A]">Latest rent and bill activity</p></div><button onClick={()=>nav("payments")} className="text-xs font-semibold text-[#1765C0]">View all →</button></div>{pays.data?.slice(0,6).map(p=><div key={p.id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-[#EEF2F6] py-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-[#17375F]">{p.student_name||"Tenant"}</p><p className="truncate text-xs text-[#71839A]">{p.property_name} · {p.description}</p></div><div className="shrink-0 text-right"><p className="text-sm font-bold text-[#17375F]">{inr(p.amount)}</p><Pill tone={statusTone(p.status)}>{p.status}</Pill></div></div>)}{pays.data?.length===0&&<p className="py-4 text-sm text-[#71839A]">No payment records yet.</p>}</section>
            <div className="min-w-0 space-y-5"><section className="rounded-2xl border border-[#E2EAF2] bg-white p-4 shadow-sm sm:p-5"><h2 className="mb-3 font-semibold text-[#17375F]">Quick actions</h2><div className="grid grid-cols-2 gap-2"><button onClick={()=>nav("properties")} className="rounded-xl border border-[#E8EEF5] p-3 text-left hover:border-[#1765C0]"><span className="text-lg text-[#1765C0]">＋</span><p className="mt-1 text-xs font-semibold text-[#405B78]">Review properties</p></button><button onClick={()=>nav("users")} className="rounded-xl border border-[#E8EEF5] p-3 text-left hover:border-[#1765C0]"><span className="text-lg text-[#1765C0]">♙</span><p className="mt-1 text-xs font-semibold text-[#405B78]">Manage users</p></button><button onClick={()=>nav("verifications")} className="rounded-xl border border-[#E8EEF5] p-3 text-left hover:border-[#1765C0]"><span className="text-lg text-[#1765C0]">✓</span><p className="mt-1 text-xs font-semibold text-[#405B78]">KYC queue</p></button><button onClick={()=>nav("complaints")} className="rounded-xl border border-[#E8EEF5] p-3 text-left hover:border-[#1765C0]"><span className="text-lg text-[#1765C0]">▤</span><p className="mt-1 text-xs font-semibold text-[#405B78]">Complaints</p></button></div></section><section className="rounded-2xl border border-[#E2EAF2] bg-white p-4 shadow-sm sm:p-5"><h2 className="font-semibold text-[#17375F]">Platform status</h2><p className="mt-1 text-xs text-[#71839A]">Dashboard data connection</p><p className="mt-3 flex items-center gap-2 text-xs font-semibold text-emerald-700"><span className="h-2 w-2 rounded-full bg-emerald-500"/>Live data connected</p><p className="mt-1 text-[11px] text-[#71839A]">Updated from the CampusNest API.</p></section></div>
          </div>
        </TabsContent>
        <TabsContent value="users"><div className="overflow-x-auto rounded-2xl border border-[#E2EAF2] bg-white p-4 sm:p-5"><table className="w-full min-w-[650px] text-sm" data-testid="admin-users-table"><thead><tr className="text-left text-xs text-[#71839A]"><th className="py-3">Name</th><th>Email</th><th>Joined</th><th>Role</th></tr></thead><tbody>{users.data?.users.map(u=><tr key={u.user_id} className="border-t border-[#EEF2F6]"><td className="py-3 font-semibold text-[#17375F]">{u.full_name||"—"}</td><td>{u.email||"—"}</td><td>{fmtDate(u.joined_at)}</td><td><select value={u.role} onChange={e=>setRole.mutate({id:u.user_id,role:e.target.value})} className="rounded-lg border border-[#DCE5EF] bg-white px-2 py-2 text-xs" data-testid={`admin-role-select-${u.user_id}`}>{users.data.roles.map(r=><option key={r} value={r}>{r}</option>)}</select></td></tr>)}</tbody></table>{users.data?.users.length===0&&<p className="py-4 text-sm text-[#71839A]">No users yet.</p>}</div></TabsContent>
        <TabsContent value="verifications"><KycQueue/></TabsContent>
        <TabsContent value="properties"><PropertyReview/></TabsContent>
        <TabsContent value="bookings"><div className="rounded-2xl border border-[#E2EAF2] bg-white p-4 sm:p-5">{bookings.data?.map(b=><div key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F6] py-3 text-sm last:border-0"><span><b>{b.student_name}</b> → {b.property_name}</span><span className="text-xs text-[#71839A]">{fmtDate(b.created_at)}</span><Pill tone={statusTone(b.status)}>{b.status}</Pill></div>)}</div></TabsContent>
        <TabsContent value="payments"><div className="overflow-x-auto rounded-2xl border border-[#E2EAF2] bg-white p-4 sm:p-5"><table className="w-full min-w-[650px] text-sm" data-testid="admin-payments-table"><thead><tr className="text-left text-xs text-[#71839A]"><th className="py-3">Tenant</th><th>Property</th><th>Description</th><th>Amount</th><th>Status</th></tr></thead><tbody>{pays.data?.slice(0,100).map(p=><tr key={p.id} className="border-t border-[#EEF2F6]"><td className="py-3">{p.student_name}</td><td>{p.property_name}</td><td>{p.description}</td><td className="font-semibold">{inr(p.amount)}</td><td><Pill tone={statusTone(p.status)}>{p.status}</Pill></td></tr>)}</tbody></table></div></TabsContent>
        <TabsContent value="complaints"><div className="rounded-2xl border border-[#E2EAF2] bg-white p-4 sm:p-5">{comps.data?.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2F6] py-3 text-sm last:border-0"><span><b>{c.title}</b> <span className="text-[#71839A]">· {c.property_name} · {c.student_name}</span></span><div className="flex gap-1.5"><Pill tone={statusTone(c.priority)}>{c.priority}</Pill><Pill tone={statusTone(c.status)}>{c.status.replace("_"," ")}</Pill></div></div>)}</div></TabsContent>
        <TabsContent value="theme"><ThemeSwitcher/></TabsContent>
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
  const cur = convs.data?.find((c) => c.id === active) ?? convs.data?.[0];
  const msgs = useQuery({ queryKey: ["msgs", cur?.id], queryFn: () => apiGet<Message[]>(`/conversations/${cur!.id}/messages`), enabled: !!cur, refetchInterval: 5000 });
  const send = useMutation({ mutationFn: () => apiPost<Message>(`/conversations/${cur!.id}/messages`, { text }), onSuccess: () => { setText(""); queryClient.invalidateQueries({ queryKey: ["msgs", cur?.id] }); queryClient.invalidateQueries({ queryKey: ["convs"] }); }, onError: (e) => toast.error(errMsg(e)) });
  const list = (convs.data ?? []).filter((c) => c.peer_name.toLowerCase().includes(search.toLowerCase()));
  return (
    <div>
      <PageHeader title="Messages" />
      {convs.data?.length === 0 ? <Empty icon={<MessageSquare className="h-5 w-5" />} title="No conversations yet" hint="Conversations start automatically when you send or receive a booking request." /> : (
        <div className="card-soft grid h-[calc(100vh-220px)] min-h-[460px] overflow-hidden md:grid-cols-[300px_1fr]">
          <div className={cn("flex flex-col border-r border-line", cur && active && "hidden md:flex")}>
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search conversations..." className="m-3 rounded-full border border-line px-4 py-2 text-sm outline-none" data-testid="messages-search-input" />
            <div className="flex-1 overflow-y-auto">{list.map((c) => (
              <button key={c.id} onClick={() => setSp({ c: c.id })} data-testid={`conversation-${c.id}`} className={cn("flex w-full items-center gap-3 px-4 py-3 text-left transition-colors", cur?.id === c.id ? "bg-lav-3" : "hover:bg-lav-3/60")}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-brand text-xs font-bold text-white">{initials(c.peer_name)}</span>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-ink">{c.peer_name}</p><p className="truncate text-xs text-ink-2">{c.last_message || c.property_name}</p></div>
                <span className="text-[10px] text-ink-2">{fmtTime(c.last_at)}</span>
              </button>))}</div>
          </div>
          {cur && <div className={cn("flex min-h-0 flex-col", !active && "hidden md:flex")}>
            <div className="flex items-center gap-3 border-b border-line px-4 py-3"><button onClick={() => setSp({})} className="text-xs font-semibold text-violet-brand md:hidden" data-testid="messages-back-button">← Back</button><span className="flex h-9 w-9 items-center justify-center rounded-full bg-violet-brand text-xs font-bold text-white">{initials(cur.peer_name)}</span><div><p className="text-sm font-bold text-ink" data-testid="chat-peer-name">{cur.peer_name}</p><p className="text-xs capitalize text-ink-2">{cur.peer_role === "owner" ? "Property Owner" : cur.peer_role}{cur.property_name && ` · ${cur.property_name}`}</p></div></div>
            <div className="flex-1 space-y-3 overflow-y-auto bg-lav/40 p-4" data-testid="chat-messages">{msgs.data?.map((m) => { const mine = m.sender_id === me?.profile.user_id; return (
              <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}><div className={cn("max-w-[78%] rounded-2xl px-4 py-2.5 text-sm", mine ? "rounded-br-sm bg-violet-brand text-white" : "rounded-bl-sm bg-white text-ink shadow-sm")}>{m.text}<p className={cn("mt-1 text-[10px]", mine ? "text-[#DDD6FE]" : "text-ink-2")}>{fmtTime(m.created_at)}</p></div></div>); })}</div>
            <form className="flex items-center gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate(); }}>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message..." className="flex-1 rounded-full border border-line px-4 py-2.5 text-sm outline-none focus:border-violet-brand" data-testid="chat-message-input" />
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
  const groups: Record<string, Field[]> = p.role === "owner" || p.role === "admin"
    ? { Personal: [["full_name", "Full Name"], ["phone", "Phone Number"], ["city", "City"]], Business: [["business_name", "Business Name"], ["business_address", "Address"], ["upi_id", "UPI ID for payouts"]] }
    : { Personal: [["full_name", "Full Name"], ["phone", "Phone Number"], ["dob", "Date of Birth", "date"], ["gender", "Gender"], ["aadhaar", "Aadhaar Number"]], Address: [["address", "Address"], ["city", "City"]], Education: [["college", "College / Institution"], ["course", "Course & Year"]], Guardian: [["guardian_name", "Guardian Name"], ["guardian_phone", "Guardian Phone"]], Medical: [["medical_notes", "Medical notes / allergies"]] };
  return (
    <div>
      <div className="grad-violet mb-5 flex flex-wrap items-center gap-4 rounded-2xl p-6 text-white" data-testid="profile-banner">
        {p.avatar_url ? <img src={p.avatar_url} alt="" className="h-20 w-20 rounded-full object-cover ring-4 ring-white/40" /> : <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white/20 text-2xl font-extrabold">{initials(p.full_name)}</span>}
        <div><p className="text-2xl font-extrabold" data-testid="profile-name">{p.full_name}</p><p className="text-sm capitalize text-[#DDD6FE]">{p.role === "owner" ? "Property Owner" : p.role}</p><p className="text-sm text-[#DDD6FE]">{p.email}</p></div>
      </div>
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
  const [notif, setNotif] = useState(() => localStorage.getItem("rn_notif") !== "off");
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const rows = [
    { i: <User className="h-5 w-5" />, t: "Account", d: "Sign in with your registered email and password", a: () => toast.info("Account details can be edited from your profile"), id: "account" },
    { i: <Bell className="h-5 w-5" />, t: "Notifications", d: notif ? "Rent reminders & updates are ON" : "Notifications are OFF", a: () => { const n = !notif; setNotif(n); localStorage.setItem("rn_notif", n ? "on" : "off"); toast.success(`Notifications ${n ? "enabled" : "disabled"}`); }, id: "notifications" },
    { i: <Palette className="h-5 w-5" />, t: "Appearance", d: dark ? "Dark theme" : "Light theme", a: () => { const d = !dark; setDark(d); document.documentElement.classList.toggle("dark", d); }, id: "appearance" },
    { i: <Lock className="h-5 w-5" />, t: "Privacy & Security", d: "Password changes and resets are not available yet", a: () => toast.info("Password changes and resets are not available yet"), id: "privacy" },
  ];
  return (
    <div>
      <PageHeader title="Settings" />
      <div className="card-soft divide-y divide-line">{rows.map((r) => (
        <button key={r.id} onClick={r.a} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-lav-3" data-testid={`settings-${r.id}`}>
          <span className="text-violet-brand">{r.i}</span><div className="flex-1"><p className="font-bold text-ink">{r.t}</p><p className="text-xs text-ink-2">{r.d}</p></div><ChevronRight className="h-4 w-4 text-ink-2" />
        </button>))}</div>
    </div>
  );
}
