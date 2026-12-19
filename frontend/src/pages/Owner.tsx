import { Link, useNavigate, useParams } from "react-router-dom";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Check, Pencil, Plus, Trash2, X, Zap } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiDelete, apiGet, apiPatch, apiPost, errMsg } from "@/lib/api";
import type { Booking, Complaint, OwnerCompat, OwnerDashboard, OwnerProperty, OwnerPropertyDetail, Payment, Room, RoomIn, Stay } from "@/lib/types";
import { Empty, PageHeader, Pill, StatCard, statusTone } from "@/components/shell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FALLBACK_IMG, fmtDate, inr, roomTypeLabel } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import { useMe } from "@/lib/useMe";
import { PhotoStrip } from "@/components/photos";

const inv = (...keys: string[]) => keys.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
const input = "w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-brand";

export function RevenueChart({ data }: { data: { month: string; revenue: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ left: -10, right: 8, top: 8 }}>
        <defs><linearGradient id="rv" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-brand)" stopOpacity={0.35} /><stop offset="100%" stopColor="var(--color-brand)" stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-brand-line)" vertical={false} />
        <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--color-brand-ink2)" }} tickFormatter={(m: string) => m.split(" ")[0]} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: "var(--color-brand-ink2)" }} tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
        <Tooltip formatter={(v: number) => [inr(v), "Revenue"]} />
        <Area type="monotone" dataKey="revenue" stroke="var(--color-brand)" strokeWidth={2.5} fill="url(#rv)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function OccupancyDonut({ occupied, total }: { occupied: number; total: number }) {
  const pct = total ? Math.round((occupied / total) * 100) : 0;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-4">
      <div className="relative h-36 w-36 shrink-0">
        <ResponsiveContainer><PieChart><Pie data={[{ v: occupied }, { v: Math.max(0, total - occupied) }]} dataKey="v" innerRadius={45} outerRadius={64} startAngle={90} endAngle={-270} stroke="none">
          <Cell fill="var(--color-brand)" /><Cell fill="var(--color-brand-bg2)" /></Pie></PieChart></ResponsiveContainer>
        <span className="absolute inset-0 flex items-center justify-center text-xl font-extrabold text-ink" data-testid="occupancy-donut-pct">{pct}%</span>
      </div>
      <div className="min-w-0 space-y-2 text-sm"><p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-violet-brand" />Occupied <b className="ml-2">{occupied}</b></p><p className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-lav-2" />Vacant <b className="ml-4">{total - occupied}</b></p></div>
    </div>
  );
}

function BookingRow({ b }: { b: Booking }) {
  const act = useMutation({
    mutationFn: (a: "approve" | "reject") => apiPost(`/owner/bookings/${b.id}/${a}`),
    onSuccess: (_, a) => { toast.success(a === "approve" ? "Approved — stay created and tenant notified" : "Request rejected"); inv("owner-dash", "owner-bookings", "owner-tenants", "owner-prop", "owner-props"); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-0" data-testid={`booking-row-${b.id}`}>
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-lav-2 text-sm font-bold text-violet-brand">{b.student_name[0]}</span>
      <div className="min-w-0 flex-1"><p className="text-sm font-bold text-ink">{b.student_name}</p><p className="truncate text-xs text-ink-2">{b.property_name}{b.room_number && ` · Room ${b.room_number}`} · {b.message || "No message"}</p></div>
      {b.status === "new" ? (
        <div className="flex gap-1.5"><button onClick={() => act.mutate("approve")} disabled={act.isPending} className="rounded-full bg-[#DCFCE7] p-2 text-[#15803D]" data-testid={`booking-approve-${b.id}`} aria-label="Approve"><Check className="h-4 w-4" /></button>
          <button onClick={() => act.mutate("reject")} disabled={act.isPending} className="rounded-full bg-[#FEE2E2] p-2 text-[#B91C1C]" data-testid={`booking-reject-${b.id}`} aria-label="Reject"><X className="h-4 w-4" /></button></div>
      ) : <Pill tone={statusTone(b.status)}>{b.status}</Pill>}
    </div>
  );
}

export function OwnerHome() {
  const { data: me } = useMe();
  const d = useQuery({ queryKey: ["owner-dash"], queryFn: () => apiGet<OwnerDashboard>("/owner/dashboard") });
  const x = d.data;
  return (
    <div>
      <PageHeader title="Owner Dashboard" subtitle={`Welcome back, ${me?.profile.full_name.split(" ")[0] ?? ""} 👋`} action={<Link to="/owner/properties/new" className="btn-pill" data-testid="owner-add-property-button"><Plus className="h-4 w-4" />Add Property</Link>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard testid="owner-stat-properties" label="Total Properties" value={x?.total_properties ?? "—"} />
        <StatCard testid="owner-stat-rooms" label="Total Rooms" value={x?.total_rooms ?? "—"} sub={x && `${x.beds_total} beds`} />
        <StatCard testid="owner-stat-occupancy" label="Occupancy" value={x ? `${x.occupancy}%` : "—"} />
        <StatCard testid="owner-stat-revenue" label="Monthly Revenue" value={x ? inr(x.monthly_revenue) : "—"} sub={x && `Outstanding ${inr(x.outstanding)}`} />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="card-soft p-5" data-testid="owner-revenue-chart"><p className="mb-2 font-bold text-ink">Revenue Overview</p><RevenueChart data={x?.revenue_series ?? []} /></div>
        <div className="card-soft p-5"><div className="flex items-center justify-between"><p className="font-bold text-ink">Recent Requests</p><Link to="/owner/properties" className="text-xs font-semibold text-violet-brand">View All →</Link></div>
          {(x?.recent_requests ?? []).length === 0 ? <p className="mt-3 text-sm text-ink-2">No new requests.</p> : x?.recent_requests.map((b) => <BookingRow key={b.id} b={b} />)}</div>
      </div>
      {x && x.total_properties === 0 && <div className="mt-5"><Empty icon={<Building2 className="h-5 w-5" />} title="List your first property" hint="Add a hostel or PG, then add rooms — students can find and book it immediately." action={<Link to="/owner/properties/new" className="btn-pill">Add Property</Link>} /></div>}
    </div>
  );
}

export function OwnerProperties() {
  const q = useQuery({ queryKey: ["owner-props"], queryFn: () => apiGet<OwnerProperty[]>("/owner/properties") });
  return (
    <div>
      <PageHeader title="My Properties" action={<Link to="/owner/properties/new" className="btn-pill" data-testid="properties-add-button"><Plus className="h-4 w-4" />Add Property</Link>} />
      {q.data?.length === 0 && <Empty title="No properties yet" action={<Link to="/owner/properties/new" className="btn-pill">Add Property</Link>} />}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{q.data?.map((p) => (
        <Link key={p.id} to={`/owner/properties/${p.id}`} className="card-soft card-hover overflow-hidden" data-testid={`owner-property-${p.id}`}>
          <img src={p.images[0] || FALLBACK_IMG} alt="" className="h-40 w-full object-cover" />
          <div className="p-4"><div className="flex justify-between gap-2"><p className="font-bold text-ink">{p.name}</p><Pill tone={statusTone(p.status)}>{p.status}</Pill></div><p className="text-xs text-ink-2">{p.city} · {p.rooms_count} rooms · {p.beds_total} beds</p>
            <div className="mt-3 h-2 rounded-full bg-lav-2"><div className="h-2 rounded-full bg-violet-brand" style={{ width: `${p.occupancy}%` }} /></div><p className="mt-1 text-xs font-semibold text-ink-2">{p.occupancy}% occupied</p></div>
        </Link>
      ))}</div>
    </div>
  );
}

const EMPTY_ROOM: RoomIn = { room_number: "", room_type: "double", floor: 1, beds_total: 2, rent_amount: 3500, amenities: [] };

function RoomsTab({ pid, rooms }: { pid: string; rooms: Room[] }) {
  const [edit, setEdit] = useState<{ id?: string; v: RoomIn } | null>(null);
  const [search, setSearch] = useState("");
  const save = useMutation({
    mutationFn: () => (edit?.id ? apiPatch(`/owner/rooms/${edit.id}`, edit.v) : apiPost(`/owner/properties/${pid}/rooms`, edit!.v)),
    onSuccess: () => { toast.success("Room saved"); setEdit(null); inv("owner-prop", "owner-dash", "owner-props"); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const del = useMutation({ mutationFn: (rid: string) => apiDelete(`/owner/rooms/${rid}`), onSuccess: () => { toast.success("Room deleted"); inv("owner-prop", "owner-dash"); }, onError: (e) => toast.error(errMsg(e)) });
  const list = rooms.filter((r) => r.room_number.includes(search));
  return (
    <div className="card-soft p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="font-bold text-ink">Rooms</p><button onClick={() => setEdit({ v: EMPTY_ROOM })} className="btn-pill !py-2" data-testid="add-room-button"><Plus className="h-4 w-4" />Add Room</button></div>
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search rooms..." className={`${input} mt-3 max-w-xs`} data-testid="rooms-search-input" />
      <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[620px] text-sm" data-testid="rooms-table">
        <thead><tr className="text-left text-xs text-ink-2"><th className="py-2">Room No.</th><th>Type</th><th>Floor</th><th>Beds</th><th>Rent / Month</th><th>Status</th><th className="text-right">Actions</th></tr></thead>
        <tbody>{list.map((r) => { const full = r.beds_occupied >= r.beds_total; return (
          <tr key={r.id} className="border-t border-line" data-testid={`room-row-${r.room_number}`}><td className="py-3 font-semibold">{r.room_number}</td><td>{roomTypeLabel(r.room_type)}</td><td>{r.floor}</td><td>{r.beds_occupied}/{r.beds_total}</td><td>{inr(r.rent_amount)}</td>
            <td><Pill tone={full ? "violet" : "green"}>{full ? "Occupied" : "Available"}</Pill></td>
            <td className="text-right"><button onClick={() => setEdit({ id: r.id, v: { room_number: r.room_number, room_type: r.room_type, floor: r.floor, beds_total: r.beds_total, rent_amount: r.rent_amount, amenities: r.amenities } })} className="p-1.5 text-violet-brand" data-testid={`room-edit-${r.room_number}`} aria-label="Edit"><Pencil className="h-4 w-4" /></button>
              <button onClick={() => { if (confirm(`Delete room ${r.room_number}?`)) del.mutate(r.id); }} className="p-1.5 text-[#DC2626]" data-testid={`room-delete-${r.room_number}`} aria-label="Delete"><Trash2 className="h-4 w-4" /></button></td></tr>); })}</tbody>
      </table></div>
      {rooms.length === 0 && <p className="py-6 text-center text-sm text-ink-2">No rooms yet — add your first room.</p>}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="rounded-3xl" data-testid="room-dialog"><DialogHeader><DialogTitle>{edit?.id ? "Edit Room" : "Add Room"}</DialogTitle></DialogHeader>
          {edit && <form className="grid grid-cols-2 gap-3" onSubmit={(e) => { e.preventDefault(); if (!edit.v.room_number) { toast.error("Room number required"); return; } save.mutate(); }}>
            <label className="text-xs font-semibold">Room number<input value={edit.v.room_number} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, room_number: e.target.value } })} className={`${input} mt-1`} data-testid="room-number-input" /></label>
            <label className="text-xs font-semibold">Floor<input value={edit.v.floor} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, floor: Number(e.target.value.replace(/\D/g, "")) || 0 } })} className={`${input} mt-1`} data-testid="room-floor-input" /></label>
            <label className="text-xs font-semibold">Type<select value={edit.v.room_type} onChange={(e) => { const t = e.target.value as RoomIn["room_type"]; setEdit({ ...edit, v: { ...edit.v, room_type: t, beds_total: { single: 1, double: 2, triple: 3, custom: 4 }[t] } }); }} className={`${input} mt-1`} data-testid="room-type-select"><option value="single">Single</option><option value="double">2 Sharing</option><option value="triple">3 Sharing</option><option value="custom">Custom</option></select></label>
            <label className="text-xs font-semibold">Rent (₹/month)<input value={edit.v.rent_amount} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, rent_amount: Number(e.target.value.replace(/\D/g, "")) || 0 } })} className={`${input} mt-1`} data-testid="room-rent-input" /></label>
            <button disabled={save.isPending} className="btn-pill col-span-2" data-testid="room-save-button">{save.isPending ? "Saving…" : "Save Room"}</button>
          </form>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PaymentsTable({ pays, ownerActions }: { pays: Payment[]; ownerActions?: boolean }) {
  const cash = useMutation({ mutationFn: (pid: string) => apiPost(`/owner/payments/${pid}/record-cash`), onSuccess: () => { toast.success("Marked as paid (cash)"); inv("owner-payments", "owner-dash"); }, onError: (e) => toast.error(errMsg(e)) });
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-sm" data-testid="payments-table">
      <thead><tr className="text-left text-xs text-ink-2"><th className="py-2">Tenant</th><th>Description</th><th>Due</th><th>Amount</th><th>Status</th>{ownerActions && <th className="text-right">Action</th>}</tr></thead>
      <tbody>{pays.map((p) => (
        <tr key={p.id} className="border-t border-line"><td className="py-3 font-semibold">{p.student_name}</td><td>{p.description}</td><td>{fmtDate(p.due_date)}</td><td className="font-semibold">{inr(p.amount)}</td><td><Pill tone={statusTone(p.status)}>{p.status}</Pill></td>
          {ownerActions && <td className="text-right">{p.status === "pending" || p.status === "overdue" ? <button onClick={() => cash.mutate(p.id)} className="btn-soft !px-3 !py-1 !text-xs" data-testid={`record-cash-${p.id}`}>Record cash</button> : <span className="text-xs text-ink-2">{p.method ?? ""}</span>}</td>}</tr>
      ))}</tbody>
    </table>{pays.length === 0 && <p className="py-6 text-center text-sm text-ink-2">No payments yet.</p>}</div>
  );
}

export function OwnerPayments() {
  const pays = useQuery({ queryKey: ["owner-payments"], queryFn: () => apiGet<Payment[]>("/owner/payments") });
  const gen = useMutation({ mutationFn: () => apiPost<{ created: number; rent_month: string }>("/owner/payments/generate-rents"), onSuccess: (r) => { toast.success(`${r.created} rent bills generated for ${r.rent_month}`); inv("owner-payments", "owner-dash"); }, onError: (e) => toast.error(errMsg(e)) });
  const list = pays.data ?? [];
  const collected = list.filter((p) => p.status === "paid").reduce((s, p) => s + p.amount, 0);
  const due = list.filter((p) => p.status === "pending" || p.status === "overdue").reduce((s, p) => s + p.amount, 0);
  return (
    <div>
      <PageHeader title="Rent Collection" action={<button onClick={() => gen.mutate()} disabled={gen.isPending} className="btn-pill" data-testid="generate-rents-button"><Zap className="h-4 w-4" />Generate this month's rent</button>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3"><StatCard testid="pay-stat-collected" label="Collected (all time)" value={inr(collected)} /><StatCard testid="pay-stat-outstanding" label="Outstanding" value={inr(due)} /><StatCard testid="pay-stat-overdue" label="Overdue bills" value={list.filter((p) => p.status === "overdue").length} /></div>
      <div className="card-soft p-5"><PaymentsTable pays={list} ownerActions /></div>
    </div>
  );
}

export function OwnerPropertyDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const p = useQuery({ queryKey: ["owner-prop", id], queryFn: () => apiGet<OwnerPropertyDetail>(`/owner/properties/${id}`) });
  const tenants = useQuery({ queryKey: ["owner-tenants"], queryFn: () => apiGet<Stay[]>("/owner/tenants") });
  const bookings = useQuery({ queryKey: ["owner-bookings"], queryFn: () => apiGet<Booking[]>("/owner/bookings") });
  const pays = useQuery({ queryKey: ["owner-payments", id], queryFn: () => apiGet<Payment[]>(`/owner/payments?property_id=${id}`) });
  const compat = useQuery({ queryKey: ["owner-compat", id], queryFn: () => apiGet<OwnerCompat>(`/owner/properties/${id}/compatibility`) });
  const comps = useQuery({ queryKey: ["owner-complaints", id], queryFn: () => apiGet<Complaint[]>(`/owner/complaints?property_id=${id}`) });
  const [bill, setBill] = useState({ stay_id: "", type: "electricity", amount: "", due_date: "" });
  const addBill = useMutation({ mutationFn: () => apiPost("/owner/payments", { ...bill, amount: Number(bill.amount), description: "" }), onSuccess: () => { toast.success("Bill added to tenant's ledger"); setBill({ stay_id: "", type: "electricity", amount: "", due_date: "" }); inv("owner-payments"); }, onError: (e) => toast.error(errMsg(e)) });
  const checkout = useMutation({ mutationFn: (sid: string) => apiPost(`/owner/stays/${sid}/checkout`), onSuccess: () => { toast.success("Tenant checked out, bed freed"); inv("owner-tenants", "owner-prop", "owner-dash"); }, onError: (e) => toast.error(errMsg(e)) });
  const upd = useMutation({ mutationFn: (a: { id: string; status: string; notes?: string }) => apiPatch(`/owner/complaints/${a.id}`, { status: a.status, resolution_notes: a.notes }), onSuccess: () => { toast.success("Ticket updated"); inv("owner-complaints"); }, onError: (e) => toast.error(errMsg(e)) });
  const del = useMutation({ mutationFn: () => apiDelete(`/owner/properties/${id}`), onSuccess: () => { toast.success("Property deleted"); inv("owner-props", "owner-dash"); navigate("/owner/properties"); }, onError: (e) => toast.error(errMsg(e)) });
  const d = p.data;
  if (p.isLoading) return <div className="card-soft h-60 animate-pulse" />;
  if (!d) return <Empty title="Property not found" action={<Link to="/owner/properties" className="btn-pill">Back</Link>} />;
  const myTenants = (tenants.data ?? []).filter((t) => t.property_id === id && t.status !== "checked_out");
  const myBookings = (bookings.data ?? []).filter((b) => b.property_id === id);
  return (
    <div>
      {d.status !== "active" && <div className={`mb-4 rounded-2xl border p-4 text-sm ${d.status === "rejected" || d.status === "suspended" ? "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]" : "border-[#FCD34D] bg-[#FFFBEB] text-[#92400E]"}`} data-testid="property-status-banner">
        <b>{d.status === "pending_review" ? "Under review" : d.status === "rejected" ? "Needs changes" : "Suspended"}:</b> {d.status === "pending_review" ? "Our team is verifying this property's documents and location. It becomes visible to students once approved." : d.status === "rejected" ? `${d.review_note} — edit the property to fix this and it will be re-submitted.` : "This listing is hidden from students. Contact support."}</div>}
      <PageHeader title={d.name} subtitle={`${d.address}, ${d.city}`} action={<div className="flex gap-2"><Link to={`/property/${id}`} className="btn-outline !py-2" data-testid="view-public-property">View Property</Link><Link to={`/owner/properties/${id}/edit`} className="btn-soft !py-2" data-testid="edit-property-button">Edit Hostel</Link></div>} />
      <Tabs defaultValue="dashboard">
        <TabsList variant="line" className="mb-5 w-full justify-start overflow-x-auto">{[["dashboard", "Dashboard"], ["rooms", "Rooms"], ["tenants", "Tenants"], ["requests", "Requests"], ["payments", "Payments"], ["bills", "Bills"], ["report", "Report"], ["compat", "Compatibility"]].map(([v, l]) => <TabsTrigger key={v} value={v} data-testid={`property-tab-${v}`}>{l}</TabsTrigger>)}</TabsList>
        <TabsContent value="dashboard">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard testid="prop-stat-rooms" label="Total Rooms" value={d.rooms_count} /><StatCard testid="prop-stat-beds" label="Occupied Beds" value={d.beds_occupied} /><StatCard testid="prop-stat-vacancy" label="Vacancy" value={d.beds_total - d.beds_occupied} /><StatCard testid="prop-stat-tenants" label="Tenants" value={d.tenants_count} /></div>
          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div className="card-soft p-5"><p className="font-bold text-ink">Room Overview</p>{(["single", "double", "triple"] as const).map((t) => { const rs = d.rooms.filter((r) => r.room_type === t); if (!rs.length) return null; return <div key={t} className="flex justify-between border-b border-line py-2.5 text-sm last:border-0"><span className="font-semibold text-violet-brand">{roomTypeLabel(t)} ({rs.length})</span><span>{inr(Math.round(rs.reduce((s, r) => s + r.rent_amount, 0) / rs.length))} /month</span></div>; })}</div>
            <div className="card-soft p-5"><p className="mb-2 font-bold text-ink">Occupancy</p><OccupancyDonut occupied={d.beds_occupied} total={d.beds_total} /></div>
          </div>
          <button onClick={() => { if (confirm("Delete this property and all its rooms?")) del.mutate(); }} className="mt-5 text-xs font-semibold text-[#DC2626]" data-testid="delete-property-button">Delete property</button>
        </TabsContent>
        <TabsContent value="rooms"><RoomsTab pid={id} rooms={d.rooms} /></TabsContent>
        <TabsContent value="tenants"><div className="card-soft p-5">{myTenants.length === 0 ? <p className="text-sm text-ink-2">No tenants yet — approve booking requests to add tenants.</p> : myTenants.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-0" data-testid={`tenant-row-${t.id}`}><span className="flex h-10 w-10 items-center justify-center rounded-full bg-lav-2 font-bold text-violet-brand">{t.student_name[0]}</span><div className="flex-1"><p className="font-bold text-ink">{t.student_name}</p><p className="text-xs text-ink-2">Room {t.room_number} · since {fmtDate(t.check_in)} · {inr(t.rent_amount)}/mo</p></div>{(t.pending_dues ?? 0) > 0 && <Pill tone="amber">{t.pending_dues} due</Pill>}<button onClick={() => { if (confirm(`Check out ${t.student_name}?`)) checkout.mutate(t.id); }} className="btn-soft !px-3 !py-1 !text-xs" data-testid={`tenant-checkout-${t.id}`}>Check out</button></div>))}</div></TabsContent>
        <TabsContent value="requests"><div className="card-soft p-5">{myBookings.length === 0 ? <p className="text-sm text-ink-2">No booking requests yet.</p> : myBookings.map((b) => <BookingRow key={b.id} b={b} />)}</div></TabsContent>
        <TabsContent value="payments"><div className="card-soft p-5"><PaymentsTable pays={(pays.data ?? []).filter((x) => x.type === "rent")} ownerActions /></div></TabsContent>
        <TabsContent value="bills">
          <form className="card-soft mb-5 grid gap-3 p-5 sm:grid-cols-5" data-testid="add-bill-form" onSubmit={(e) => { e.preventDefault(); if (!bill.stay_id || !bill.amount || !bill.due_date) { toast.error("Pick tenant, amount and due date"); return; } addBill.mutate(); }}>
            <select value={bill.stay_id} onChange={(e) => setBill({ ...bill, stay_id: e.target.value })} className={input} data-testid="bill-tenant-select"><option value="">Tenant…</option>{myTenants.map((t) => <option key={t.id} value={t.id}>{t.student_name} · {t.room_number}</option>)}</select>
            <select value={bill.type} onChange={(e) => setBill({ ...bill, type: e.target.value })} className={input} data-testid="bill-type-select">{["electricity", "water", "maintenance", "mess", "other"].map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</select>
            <input value={bill.amount} onChange={(e) => setBill({ ...bill, amount: e.target.value.replace(/\D/g, "") })} placeholder="Amount ₹" className={input} data-testid="bill-amount-input" />
            <input type="date" value={bill.due_date} onChange={(e) => setBill({ ...bill, due_date: e.target.value })} className={input} data-testid="bill-due-input" />
            <button disabled={addBill.isPending} className="btn-pill" data-testid="bill-add-button">Add Bill</button>
          </form>
          <div className="card-soft p-5"><PaymentsTable pays={(pays.data ?? []).filter((x) => x.type !== "rent")} ownerActions /></div>
        </TabsContent>
        <TabsContent value="report"><div className="space-y-3">{(comps.data ?? []).length === 0 && <Empty title="No maintenance tickets" />}{comps.data?.map((c) => (
          <div key={c.id} className="card-soft p-4" data-testid={`owner-complaint-${c.id}`}>
            <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold text-ink">{c.title}</p><p className="text-xs text-ink-2">{c.student_name} · {fmtDate(c.created_at)}</p></div><div className="flex gap-1.5"><span className="chip capitalize">{c.category}</span><Pill tone={statusTone(c.priority)}>{c.priority}</Pill><Pill tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Pill>{c.sla_breached && <Pill tone="red">SLA breached</Pill>}</div></div>
            {c.description && <p className="mt-2 text-sm text-ink-2">{c.description}</p>}
            <PhotoStrip ids={c.photo_ids} prefix={`owner-complaint-${c.id}`} />
            {c.status !== "resolved" && c.status !== "closed" && <div className="mt-3 flex gap-2">{c.status === "open" && <button onClick={() => upd.mutate({ id: c.id, status: "in_progress" })} className="btn-soft !px-3 !py-1 !text-xs" data-testid={`complaint-start-${c.id}`}>Start work</button>}
              <button onClick={() => { const n = prompt("Resolution notes"); if (n) upd.mutate({ id: c.id, status: "resolved", notes: n }); }} className="btn-pill !px-3 !py-1 !text-xs" data-testid={`complaint-resolve-${c.id}`}>Resolve</button></div>}
            {c.resolution_notes && <p className="mt-2 text-xs text-[#166534]">✓ {c.resolution_notes}</p>}
          </div>))}</div></TabsContent>
        <TabsContent value="compat">
          <div className="card-soft p-5" data-testid="owner-compat-panel">
            <p className="font-bold text-ink">Roommate compatibility</p>
            <p className="mb-4 text-xs text-ink-2" data-testid="owner-compat-coverage">{compat.data ? `${compat.data.tenants_with_quiz} of ${compat.data.tenants_total} tenants took the habits quiz · answers stay private, only match % is shown` : "Loading…"}</p>
            {compat.data && compat.data.pairs.length === 0 && <Empty title="Not enough quiz answers yet" hint="Pairs appear once at least two tenants complete the quiz." />}
            <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-sm" data-testid="owner-compat-table"><tbody>
              {compat.data?.pairs.map((p, i) => (
                <tr key={i} className="border-t border-line" data-testid={`owner-compat-row-${i}`}>
                  <td className="py-2.5 font-semibold text-ink">{p.a_name} <span className="text-xs font-normal text-ink-2">· Rm {p.a_room}</span></td>
                  <td className="py-2.5 font-semibold text-ink">{p.b_name} <span className="text-xs font-normal text-ink-2">· Rm {p.b_room}</span></td>
                  <td className="py-2.5">{p.same_room && <Pill tone="violet">Same room</Pill>}</td>
                  <td className="py-2.5 text-right"><Pill tone={p.match >= 75 ? "green" : p.match >= 50 ? "amber" : "red"}>{p.match}%</Pill></td>
                </tr>))}
            </tbody></table></div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
