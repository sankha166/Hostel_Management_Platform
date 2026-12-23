import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, Bed, Building2, Check, CheckCircle2, Clock, FileCheck2, IndianRupee,
  Lock, Mail, MapPin, Pencil, Phone, Plus, Settings2, ShieldCheck, Star, Trash2, TrendingDown, TrendingUp, Users, Wallet, XCircle,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiBlobUrl, apiGet, apiPatch, apiPost, apiPut, errMsg } from "@/lib/api";
import type { ActivityItem, Booking, Kyc, KycIn, OwnerDashboard, OwnerProperty, OwnerPropertyDetail, PropertyIn, RoomConfig } from "@/lib/types";
import { Empty, Pill, statusTone } from "@/components/shell";
import { OccupancyDonut } from "@/pages/Owner";
import { DocUpload, ImagesUpload } from "@/components/uploads";
import { MapPicker } from "@/components/MapPicker";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FALLBACK_IMG, fmtDate, initials, inr } from "@/lib/format";
import { GSTIN_RE, INDIA, PAN_RE, PHONE_RE, PIN_RE, STATES, cityFromDistrict } from "@/lib/india";
import { queryClient } from "@/lib/queryClient";
import { useMe } from "@/lib/useMe";
import { cn } from "@/lib/utils";

const input = "w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none transition-colors focus:border-violet-brand disabled:bg-lav-3/60 disabled:text-ink-2";
const inv = (...keys: string[]) => keys.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
const STATUS_LABEL: Record<string, string> = { pending_review: "Under Review", active: "Active", suspended: "Suspended", rejected: "Needs changes" };

function Field({ label, children, req, hint, className }: { label: string; children: React.ReactNode; req?: boolean; hint?: string; className?: string }) {
  return (
    <label className={cn("block text-sm font-semibold text-ink", className)}>
      {label}{req && <span className="text-[#B91C1C]"> *</span>}
      <div className="mt-1.5">{children}</div>
      {hint && <p className="mt-1 text-[11px] font-normal text-ink-2">{hint}</p>}
    </label>
  );
}

function IconBubble({ children }: { children: React.ReactNode }) {
  return <span className="flex h-11 w-11 items-center justify-center rounded-full bg-lav-2 text-violet-brand">{children}</span>;
}

function Trend({ v, suffix = "vs last month" }: { v: number; suffix?: string }) {
  const up = v >= 0;
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold", up ? "bg-[#DCFCE7] text-[#15803D]" : "bg-[#FEE2E2] text-[#B91C1C]")}>{up ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}{up ? "+" : ""}{v}% {suffix}</span>;
}

/* ============================ KYC banner ============================ */

export function KycBanner({ status, reason }: { status: string; reason?: string }) {
  if (status === "verified") return null;
  const cfg = {
    none: { tone: "border-line bg-lav-3", icon: <ShieldCheck className="h-5 w-5 text-violet-brand" />, t: "Complete your host profile to start listing", d: "Add your personal details, address, photograph, identity document and PAN card. Verification must finish before you can add properties." },
    draft: { tone: "border-line bg-lav-3", icon: <ShieldCheck className="h-5 w-5 text-violet-brand" />, t: "Your host profile isn't submitted yet", d: "Finish the remaining details and documents, then submit for verification." },
    pending: { tone: "border-[#FCD34D] bg-[#FFFBEB]", icon: <Clock className="h-5 w-5 text-[#B45309]" />, t: "Profile verification pending", d: "Track your document checks under Reservations & pricing." },
    rejected: { tone: "border-[#FCA5A5] bg-[#FEF2F2]", icon: <XCircle className="h-5 w-5 text-[#B91C1C]" />, t: "Verification needs changes", d: reason || "Please update your details and submit again." },
  }[status as "none" | "draft" | "pending" | "rejected"] ?? null;
  if (!cfg) return null;
  return (
    <div className={cn("mb-5 flex flex-wrap items-center gap-3 rounded-2xl border p-4", cfg.tone)} data-testid="kyc-banner">
      {cfg.icon}
      <div className="min-w-0 flex-1"><p className="text-sm font-bold text-ink" data-testid="kyc-banner-title">{cfg.t}</p><p className="text-xs text-ink-2">{cfg.d}</p></div>
      {status !== "pending" && <Link to="/owner/profile" className="btn-pill !py-2 text-xs" data-testid="kyc-banner-action">{status === "rejected" ? "Fix & resubmit" : "Complete profile"}<ArrowRight className="h-3.5 w-3.5" /></Link>}
    </div>
  );
}

/* ============================ Overview ============================ */

function RevenueBars({ data }: { data: { month: string; revenue: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={230}>
      <BarChart data={data} margin={{ left: -8, right: 8, top: 8 }}>
        <defs><linearGradient id="bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-brand-deep)" /><stop offset="100%" stopColor="var(--color-brand)" stopOpacity={0.85} /></linearGradient></defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-brand-line)" vertical={false} />
        <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--color-brand-ink2)" }} tickFormatter={(m: string) => m.split(" ")[0]} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: "var(--color-brand-ink2)" }} tickFormatter={(v: number) => `₹${v >= 1000 ? `${Math.round(v / 1000)}k` : v}`} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: "var(--color-brand-bg3)" }} formatter={(v: number) => [inr(v), "Collected"]} />
        <Bar dataKey="revenue" radius={[8, 8, 0, 0]} maxBarSize={56}>{data.map((_, i) => <Cell key={i} fill="url(#bar)" />)}</Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function RequestRow({ b }: { b: Booking }) {
  const act = useMutation({
    mutationFn: (a: "approve" | "reject") => apiPost(`/owner/bookings/${b.id}/${a}`),
    onSuccess: (_, a) => { toast.success(a === "approve" ? "Accepted — stay created and tenant notified" : "Request declined"); inv("owner-dash", "owner-bookings", "owner-tenants", "owner-prop", "owner-props"); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div className="flex items-start gap-3 border-b border-line py-3 last:border-0" data-testid={`overview-request-${b.id}`}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lav-2 text-sm font-bold text-violet-brand">{initials(b.student_name)}</span>
      <div className="min-w-0 flex-1"><p className="text-sm font-bold text-ink">{b.student_name}</p><p className="truncate text-xs text-ink-2">{b.property_name}</p><p className="text-xs text-ink-2">Booking Request{b.room_number && ` · Room ${b.room_number}`}</p></div>
      <div className="flex flex-col items-end gap-2">
        <Pill tone="amber">Pending</Pill>
        <div className="flex gap-1.5">
          <button onClick={() => act.mutate("approve")} disabled={act.isPending} className="rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-ink transition-colors hover:border-[#15803D] hover:text-[#15803D]" data-testid={`overview-request-accept-${b.id}`}>Accept</button>
          <button onClick={() => act.mutate("reject")} disabled={act.isPending} className="rounded-lg border border-line bg-white px-3 py-1 text-xs font-semibold text-[#B91C1C] transition-colors hover:border-[#B91C1C]" data-testid={`overview-request-decline-${b.id}`}>Decline</button>
        </div>
      </div>
    </div>
  );
}

const KIND_LABEL: Record<ActivityItem["kind"], string> = { booking: "Booking", complaint: "Maintenance", payment: "Rent", checkin: "Check-in" };
const ACT_TONE: Record<ActivityItem["kind"], string> = { booking: "bg-[#FEF3C7] text-[#B45309]", complaint: "bg-[#FEE2E2] text-[#B91C1C]", payment: "bg-[#DCFCE7] text-[#15803D]", checkin: "bg-lav-2 text-violet-brand" };

function ActivityRow({ a, i }: { a: ActivityItem; i: number }) {
  return (
    <div className="flex items-start gap-3 border-b border-line py-3 last:border-0" data-testid={`activity-item-${i}`}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-lav-2 text-sm font-bold text-violet-brand">{initials(a.title || "?")}</span>
      <div className="min-w-0 flex-1"><p className="text-sm font-bold text-ink">{a.title || "Tenant"}</p><p className="truncate text-xs text-ink-2">{a.subtitle}</p><p className="truncate text-xs text-ink-2">{a.detail}</p></div>
      <div className="flex flex-col items-end gap-1.5"><span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", ACT_TONE[a.kind])}>{KIND_LABEL[a.kind]}</span><Pill tone={statusTone(a.status)}>{a.status.replace("_", " ")}</Pill><span className="text-[10px] text-ink-2">{fmtDate(a.at)}</span></div>
    </div>
  );
}

export function OwnerOverview() {
  const { data: me } = useMe();
  const d = useQuery({ queryKey: ["owner-dash"], queryFn: () => apiGet<OwnerDashboard>("/owner/dashboard") });
  const kyc = useQuery({ queryKey: ["owner-kyc"], queryFn: () => apiGet<Kyc>("/owner/kyc") });
  const x = d.data;
  const verified = me?.profile.kyc_status === "verified" || me?.profile.role === "admin";
  const bookingActivity = (x?.recent_activity ?? []).filter((a) => !(a.kind === "booking" && a.status === "new")).slice(0, Math.max(0, 4 - Math.min(3, x?.recent_requests.length ?? 0)));
  const addBtn = verified
    ? <Link to="/owner/properties/new" className="btn-pill" data-testid="overview-add-property-button"><Plus className="h-4 w-4" />Add New Property</Link>
    : <Link to="/owner/profile" className="btn-pill opacity-90" data-testid="overview-add-property-button"><Lock className="h-4 w-4" />Verify to add property</Link>;
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl" data-testid="overview-welcome">Welcome back, {me?.profile.full_name.split(" ")[0] ?? ""}!</h1><p className="mt-1 text-sm text-ink-2">Here is what's happening with your properties today.</p></div>
        {addBtn}
      </div>
      <KycBanner status={me?.profile.kyc_status ?? "none"} reason={kyc.data?.rejection_reason} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card-soft p-5" data-testid="overview-card-properties">
          <div className="flex items-start justify-between"><p className="text-sm font-semibold text-ink-2">Total Properties</p><IconBubble><Building2 className="h-5 w-5" /></IconBubble></div>
          <p className="-mt-2 text-3xl font-extrabold text-ink">{x?.total_properties ?? "—"}</p>
          <p className="mt-1 text-xs text-ink-2">{x ? `${x.properties_active} Active · ${x.properties_pending} Under Review` : ""}</p>
        </div>
        <div className="card-soft p-5" data-testid="overview-card-occupancy">
          <div className="flex items-start justify-between"><p className="text-sm font-semibold text-ink-2">Occupancy Rate</p><IconBubble><Bed className="h-5 w-5" /></IconBubble></div>
          <p className="-mt-2 text-3xl font-extrabold text-ink">{x ? `${x.occupancy}%` : "—"}</p>
          <div className="mt-2 flex items-center gap-3"><p className="whitespace-nowrap text-xs text-ink-2">{x ? `${x.beds_occupied}/${x.beds_total} Beds Occupied` : ""}</p><div className="h-2 flex-1 rounded-full bg-lav-2"><div className="h-2 rounded-full bg-gradient-to-r from-violet-brand to-[#A855F7] transition-[width] duration-700" style={{ width: `${x?.occupancy ?? 0}%` }} /></div></div>
        </div>
        <div className="card-soft p-5" data-testid="overview-card-monthly">
          <div className="flex items-start justify-between"><p className="text-sm font-semibold text-ink-2">Monthly Revenue</p><IconBubble><IndianRupee className="h-5 w-5" /></IconBubble></div>
          <p className="-mt-2 text-3xl font-extrabold text-ink">{x ? inr(x.monthly_revenue) : "—"}</p>
          <p className="mt-1 text-xs text-ink-2">Expected this month: {x ? inr(x.expected_monthly) : "—"}</p>
          {x && <div className="mt-2"><Trend v={x.revenue_growth} /></div>}
        </div>
        <div className="card-soft p-5" data-testid="overview-card-requests">
          <div className="flex items-start justify-between"><p className="text-sm font-semibold text-ink-2">Pending Requests</p><IconBubble><AlertTriangle className="h-5 w-5" /></IconBubble></div>
          <div className="-mt-2 flex items-center gap-2"><p className="text-3xl font-extrabold text-ink">{x?.pending_requests ?? "—"}</p>{!!x?.pending_requests && <span className="rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[11px] font-semibold text-[#B91C1C]">Action required</span>}</div>
          <p className="mt-1 text-xs text-ink-2">{x ? `${x.pending_requests} bookings · ${x.open_complaints} open complaints` : ""}</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 xl:grid-cols-4">
        {[
          { t: "Total Tenants", v: x?.total_tenants ?? "—", s: x ? `Across ${x.properties_active} active properties` : "", ic: <Users className="h-4 w-4" />, id: "tenants" },
          { t: "Rooms & Beds", v: x ? `${x.total_rooms} rooms` : "—", s: x ? `${x.beds_total} beds · ${x.beds_occupied} occupied · ${x.beds_total - x.beds_occupied} vacant` : "", ic: <Bed className="h-4 w-4" />, id: "rooms" },
          { t: "Total Revenue", v: x ? inr(x.total_revenue) : "—", s: "All-time rent & bills collected", ic: <Wallet className="h-4 w-4" />, id: "total-revenue" },
          { t: "Due Revenue", v: x ? inr(x.due_revenue) : "—", s: x ? `${inr(x.overdue_revenue)} overdue` : "", ic: <Clock className="h-4 w-4" />, id: "due-revenue" },
        ].map((c) => (
          <div key={c.id} className="card-soft p-4" data-testid={`overview-stat-${c.id}`}>
            <p className="flex items-center gap-2 text-xs font-semibold text-ink-2"><span className="text-violet-brand">{c.ic}</span>{c.t}</p>
            <p className={cn("mt-1.5 text-xl font-extrabold text-ink", c.id === "due-revenue" && x && x.due_revenue > 0 && "text-[#B45309]")}>{c.v}</p>
            <p className="mt-0.5 text-[11px] text-ink-2">{c.s}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <div className="card-soft p-5" data-testid="overview-revenue-chart">
          <div className="flex items-center justify-between"><p className="text-lg font-bold text-ink">Revenue Overview</p><span className="rounded-lg border border-line px-3 py-1 text-xs font-semibold text-ink-2">Last 6 Months</span></div>
          <p className="mt-1 text-2xl font-extrabold text-ink">{x ? inr(x.revenue_series.reduce((s, r) => s + r.revenue, 0)) : "—"}</p>
          <RevenueBars data={x?.revenue_series ?? []} />
        </div>
        <div className="card-soft p-5" data-testid="overview-requests-panel">
          <div className="flex items-center justify-between"><p className="text-lg font-bold text-ink">Recent Booking & Tenant Requests</p><Link to="/owner/properties" className="text-xs font-semibold text-violet-brand">View all</Link></div>
          {(x?.recent_requests ?? []).slice(0, 3).map((b) => <RequestRow key={b.id} b={b} />)}
          {bookingActivity.map((a, i) => <ActivityRow key={`ra-${i}`} a={a} i={100 + i} />)}
          {x && x.recent_requests.length === 0 && bookingActivity.length === 0 && <p className="mt-4 text-sm text-ink-2">No requests yet.</p>}
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.1fr_1fr]">
        <div className="card-soft p-5" data-testid="overview-occupancy-summary">
          <p className="text-lg font-bold text-ink">Revenue & Occupancy Summary</p>
          <div className="mt-3 grid gap-5 sm:grid-cols-[auto_1fr]">
            <OccupancyDonut occupied={x?.beds_occupied ?? 0} total={x?.beds_total ?? 0} />
            <div className="grid grid-cols-2 gap-3 text-sm">
              {[["Collected (month)", x ? inr(x.monthly_revenue) : "—"], ["Expected (month)", x ? inr(x.expected_monthly) : "—"], ["Due now", x ? inr(x.due_revenue) : "—"], ["Rooms in use", x ? `${x.rooms_occupied}/${x.total_rooms}` : "—"]].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-lav-3 p-3"><p className="text-[11px] text-ink-2">{k}</p><p className="font-extrabold text-ink">{v}</p></div>))}
            </div>
          </div>
          <div className="mt-5 space-y-3">
            {(x?.property_summary ?? []).map((p) => (
              <div key={p.id} data-testid={`occupancy-row-${p.id}`}>
                <div className="flex justify-between text-xs"><span className="font-semibold text-ink">{p.name}</span><span className="text-ink-2">{p.beds_occupied}/{p.beds_total} beds · {p.occupancy}%</span></div>
                <div className="mt-1 h-2 rounded-full bg-lav-2"><div className="h-2 rounded-full bg-violet-brand transition-[width] duration-700" style={{ width: `${p.occupancy}%` }} /></div>
              </div>
            ))}
          </div>
        </div>
        <div className="card-soft p-5" data-testid="overview-activity-panel">
          <p className="text-lg font-bold text-ink">Recent Activity</p>
          {(x?.recent_activity ?? []).slice(0, 6).map((a, i) => <ActivityRow key={i} a={a} i={i} />)}
          {x && x.recent_activity.length === 0 && <p className="mt-4 text-sm text-ink-2">Nothing yet — activity appears as tenants book, pay and report issues.</p>}
        </div>
      </div>

      <div className="card-soft mt-5 p-5" data-testid="overview-property-management">
        <p className="text-lg font-bold text-ink">Property Management</p>
        {x && x.property_summary.length === 0 && <div className="mt-3"><Empty icon={<Building2 className="h-5 w-5" />} title="No properties yet" hint={verified ? "Add your first hostel or PG." : "Get verified, then add your first hostel or PG."} action={addBtn} /></div>}
        <div className="mt-2 divide-y divide-line">
          {x?.property_summary.map((p) => (
            <div key={p.id} className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 py-3 md:grid-cols-[auto_2fr_1fr_1fr_1fr_auto]" data-testid={`pm-row-${p.id}`}>
              <img src={p.image || FALLBACK_IMG} alt="" className="h-12 w-12 rounded-lg object-cover" />
              <div className="min-w-0"><p className="truncate font-bold text-ink">{p.name}</p><p className="text-xs text-ink-2">{p.city}{p.state && `, ${p.state}`}</p></div>
              <p className="text-sm text-ink md:block" data-testid={`pm-occupied-${p.id}`}>{p.beds_occupied}/{p.beds_total} Occupied</p>
              <p className="text-sm font-semibold text-ink">{inr(p.price_from)}/mo</p>
              <div><Pill tone={statusTone(p.status)}>{STATUS_LABEL[p.status] ?? p.status}</Pill></div>
              <div className="col-span-2 flex gap-2 md:col-span-1">
                <Link to={`/owner/properties/${p.id}`} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-violet-brand" data-testid={`pm-manage-${p.id}`}><Settings2 className="h-3.5 w-3.5" />Manage</Link>
                <Link to={`/owner/properties/${p.id}/edit`} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-violet-brand" data-testid={`pm-edit-${p.id}`}><Pencil className="h-3.5 w-3.5" />Edit</Link>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ============================ Owner profile & KYC ============================ */

const EMPTY_KYC: KycIn = {
  personal: { full_name: "", dob: "", gender: "", phone: "", alt_phone: "", email: "" },
  address: { line1: "", state: "", district: "", city: "", pincode: "" },
  business: { legal_name: "", brand_name: "", gstin: "", trade_license: "", business_email: "", operating_since: "", description: "" },
  identity: { id_type: "aadhaar", id_number: "", pan_number: "" },
  docs: { photo: "", id_proof: "", pan_card: "", business_doc: "" },
};
const ID_LABEL = { aadhaar: "Aadhaar Card", passport: "Passport", driving_license: "Driving Licence", voter_id: "Voter ID" } as const;

function clientKycErrors(k: KycIn): string[] {
  const e: string[] = [];
  if (k.personal.full_name.trim().length < 3) e.push("Full name");
  if (!k.personal.dob) e.push("Date of birth");
  if (!PHONE_RE.test(k.personal.phone.trim())) e.push("Valid mobile number");
  if (!k.address.line1.trim() || !k.address.state || !k.address.city.trim()) e.push("Full address");
  if (!PIN_RE.test(k.address.pincode.trim())) e.push("6-digit PIN code");
  if (!k.identity.id_number.trim()) e.push(`${ID_LABEL[k.identity.id_type]} number`);
  if (!PAN_RE.test(k.identity.pan_number.trim().toUpperCase())) e.push("PAN (ABCDE1234F)");
  if (k.business.gstin && !GSTIN_RE.test(k.business.gstin.trim().toUpperCase())) e.push("Valid GSTIN");
  if (!k.business.legal_name.trim()) e.push("Legal business / host name");
  if (!k.docs.photo) e.push("Photograph");
  if (!k.docs.id_proof) e.push("Identity document");
  if (!k.docs.pan_card) e.push("PAN card");
  return e;
}

function useBlobUrl(id: string) {
  return useQuery({ queryKey: ["file-blob", id], queryFn: () => apiBlobUrl(`/files/${id}`), enabled: !!id, staleTime: Infinity });
}

export function OwnerProfilePage() {
  const { data: me } = useMe();
  const kycQ = useQuery({ queryKey: ["owner-kyc"], queryFn: () => apiGet<Kyc>("/owner/kyc") });
  const props = useQuery({ queryKey: ["owner-props"], queryFn: () => apiGet<OwnerProperty[]>("/owner/properties") });
  const [consent,setConsent]=useState(false);
  const [k, setK] = useState<KycIn>(EMPTY_KYC);
  const [tab, setTab] = useState("business");
  useEffect(() => { if (kycQ.data) { const { personal, address, business, identity, docs } = kycQ.data; setK({ personal, address, business, identity, docs }); } }, [kycQ.data]);
  const status = kycQ.data?.status ?? "draft";
  const locked = status === "pending" || status === "verified";
  const photo = useBlobUrl(k.docs.photo);
  const set = <S extends keyof KycIn>(sec: S, patch: Partial<KycIn[S]>) => setK((cur) => ({ ...cur, [sec]: { ...cur[sec], ...patch } }));
  const refresh = () => inv("owner-kyc", "me", "notifications");
  const save = useMutation({ mutationFn: () => apiPut<Kyc>("/owner/kyc", k), onSuccess: () => { toast.success("Profile saved"); refresh(); }, onError: (e) => toast.error(errMsg(e)) });
  const submit = useMutation({
    mutationFn: async () => { await apiPut<Kyc>("/owner/kyc", k); return apiPost<Kyc>("/owner/kyc/submit?consent=true"); },
    onSuccess: () => { toast.success("Submitted for verification — we'll notify you once reviewed"); refresh(); },
    onError: (e) => { toast.error(errMsg(e)); refresh(); },
  });
  const missing = clientKycErrors(k);
  const p = props.data ?? [];
  const beds = p.reduce((s, x) => s + x.beds_total, 0);
  const occ = beds ? Math.round((p.reduce((s, x) => s + x.beds_occupied, 0) / beds) * 100) : 0;
  const rating = p.length ? (p.reduce((s, x) => s + x.rating, 0) / p.length).toFixed(1) : "—";
  const withDocs = p.filter((x) => x.status === "active").length;
  const checks: [string, boolean][] = [
    [`Identity Proof (${ID_LABEL[k.identity.id_type]} & PAN)`, !!k.docs.id_proof && !!k.docs.pan_card],
    ["Photograph", !!k.docs.photo],
    [`Property Ownership Deeds (${withDocs}/${p.length})`, p.length > 0 && withDocs === p.length],
    ["Trade Licence / GSTIN Registration", !!(k.business.gstin || k.business.trade_license)],
  ];
  const districts = INDIA[k.address.state] ?? [];

  return (
    <div>
      <p className="text-xs text-ink-2">Portal / My Account / <span className="font-semibold text-ink">Owner Profile</span></p>
      <div className="mb-5 mt-1 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">Owner Profile & Business Verification</h1><p className="mt-1 text-sm text-ink-2">Manage your personal identity, business details, documents and verified properties.</p></div>
        {!locked && <div className="flex gap-2">
          <button onClick={() => save.mutate()} disabled={save.isPending} className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:border-violet-brand" data-testid="kyc-save-button">{save.isPending ? "Saving…" : "Save Changes"}</button>
          <button onClick={() => { if (missing.length) { toast.error(`Please complete: ${missing.join(", ")}`); return; } if(!consent){toast.error("Authorize document verification first"); return;} submit.mutate(); }} disabled={submit.isPending} className="btn-pill" data-testid="kyc-submit-button"><ShieldCheck className="h-4 w-4" />{submit.isPending ? "Submitting…" : "Submit for Verification"}</button>
        </div>}
      </div>
      {!locked && <label className="my-4 flex gap-2 rounded-xl bg-lav-3 p-4 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I authorize the platform and its verification provider to check my identity and business evidence for host registration.</label>}
      <KycBanner status={status} reason={kycQ.data?.rejection_reason} />

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <div className="space-y-5">
          <div className="card-soft overflow-hidden" data-testid="owner-profile-card">
            <div className="h-20" style={{ backgroundImage: "linear-gradient(to right, var(--color-brand-bg2), var(--color-brand-bg3), var(--color-brand-line))" }} />
            <div className="-mt-12 px-5 pb-5 text-center">
              {photo.data ? <img src={photo.data} alt="" className="mx-auto h-24 w-24 rounded-full border-4 border-white object-cover shadow" data-testid="owner-profile-photo" />
                : <span className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border-4 border-white bg-violet-brand text-2xl font-extrabold text-white shadow">{initials(k.personal.full_name || me?.profile.full_name || "?")}</span>}
              <p className="mt-2 text-xl font-extrabold text-ink" data-testid="owner-profile-name">{k.personal.full_name || me?.profile.full_name}</p>
              <div className="mt-1.5 flex flex-wrap justify-center gap-2">
                {status === "verified" ? <><span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309]"><Star className="h-3 w-3 fill-current" />Verified Host</span><span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#15803D]" data-testid="owner-kyc-status-pill"><BadgeCheck className="h-3 w-3" />KYC Verified</span></>
                  : <span data-testid="owner-kyc-status-pill"><Pill tone={statusTone(status)}>{status === "pending" ? "Verification pending" : status === "rejected" ? "Needs changes" : "Not verified"}</Pill></span>}
              </div>
              {k.business.brand_name && <p className="mt-1.5 text-xs text-ink-2">{k.business.legal_name || k.business.brand_name}</p>}
              <div className="mt-4 grid grid-cols-4 gap-1 border-y border-line py-3">
                {[[p.length, "Properties"], [beds, "Total Beds"], [`${occ}%`, "Occupancy"], [rating, "Host Rating"]].map(([v, l]) => <div key={String(l)}><p className="font-extrabold text-ink">{v}</p><p className="text-[10px] text-ink-2">{l}</p></div>)}
              </div>
              <div className="mt-3 space-y-1.5 text-left text-xs text-ink-2">
                <p className="flex items-center gap-2"><Mail className="h-3.5 w-3.5" />{k.personal.email || me?.profile.email}</p>
                {k.personal.phone && <p className="flex items-center gap-2"><Phone className="h-3.5 w-3.5" />{k.personal.phone}</p>}
                {k.address.city && <p className="flex items-center gap-2"><MapPin className="h-3.5 w-3.5" />{[k.address.line1, k.address.city, k.address.state, k.address.pincode].filter(Boolean).join(", ")}</p>}
              </div>
              {status === "verified" && kycQ.data?.reviewed_at && <p className="mt-3 flex items-center gap-1.5 border-t border-line pt-3 text-left text-xs text-ink-2"><CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" />Verified Partner since {fmtDate(kycQ.data.reviewed_at)}</p>}
            </div>
          </div>
          <div className="card-soft p-5" data-testid="kyc-checklist">
            <p className="flex items-center gap-2 font-bold text-ink"><ShieldCheck className="h-4 w-4 text-violet-brand" />KYC & Legal Verification</p>
            <div className="mt-3 space-y-2">{checks.map(([l, ok]) => (
              <p key={l} className="flex items-center gap-2 text-xs">{ok ? <CheckCircle2 className="h-4 w-4 text-[#15803D]" /> : <span className="h-4 w-4 rounded-full border-2 border-line" />}<span className={cn("font-semibold", ok ? (status === "verified" ? "text-[#15803D]" : "text-ink") : "text-ink-2")}>{ok ? (status === "verified" ? "Verified" : "Provided") : "Missing"}</span><span className="text-ink">{l}</span></p>))}</div>
            {status === "verified" && <div className="mt-4 flex items-center gap-2 rounded-xl bg-lav-3 p-3"><BadgeCheck className="h-6 w-6 text-[#15803D]" /><div><p className="text-xs font-bold text-ink">Residential Nexus Verified Host</p><p className="text-[11px] text-ink-2" data-testid="owner-host-code">#{kycQ.data?.host_code}</p></div></div>}
            {!locked && missing.length > 0 && <p className="mt-3 text-[11px] text-[#B45309]" data-testid="kyc-missing-list">Still needed: {missing.join(", ")}</p>}
          </div>
        </div>

        <div className="card-soft p-5">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList variant="line" className="mb-5 w-full justify-start overflow-x-auto">
              {[["business", "Business Information"], ["personal", "Personal & Address"], ["documents", "Documents & Verification"], ["properties", "Properties Managed"]].map(([v, l]) => <TabsTrigger key={v} value={v} data-testid={`kyc-tab-${v}`}>{l}</TabsTrigger>)}
            </TabsList>
            <TabsContent value="business">
              <p className="mb-4 font-bold text-ink">Business Profile Details</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Legal Business Name" req hint="As on GST / trade licence — or your full name if you rent as an individual"><input disabled={locked} value={k.business.legal_name} onChange={(e) => set("business", { legal_name: e.target.value })} className={input} data-testid="kyc-legal-name-input" /></Field>
                <Field label="Brand / Host Name"><input disabled={locked} value={k.business.brand_name} onChange={(e) => set("business", { brand_name: e.target.value })} className={input} data-testid="kyc-brand-name-input" /></Field>
                <Field label="GSTIN / Tax Registration" hint="Optional if turnover is below GST threshold"><div className="relative"><input disabled={locked} value={k.business.gstin} onChange={(e) => set("business", { gstin: e.target.value.toUpperCase().slice(0, 15) })} placeholder="19AACCG4820K1Z2" className={input} data-testid="kyc-gstin-input" />{GSTIN_RE.test(k.business.gstin) && <span className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-semibold text-[#15803D]"><Check className="h-3 w-3" />Valid</span>}</div></Field>
                <Field label="Trade Licence No."><input disabled={locked} value={k.business.trade_license} onChange={(e) => set("business", { trade_license: e.target.value })} className={input} data-testid="kyc-trade-license-input" /></Field>
                <Field label="Business Email"><input disabled={locked} type="email" value={k.business.business_email} onChange={(e) => set("business", { business_email: e.target.value })} className={input} data-testid="kyc-business-email-input" /></Field>
                <Field label="Operating Since"><input disabled={locked} type="month" value={k.business.operating_since} onChange={(e) => set("business", { operating_since: e.target.value })} className={input} data-testid="kyc-operating-since-input" /></Field>
                <Field label="Business Description" className="sm:col-span-2"><textarea disabled={locked} rows={3} value={k.business.description} onChange={(e) => set("business", { description: e.target.value })} className={input} data-testid="kyc-business-description-input" /></Field>
              </div>
            </TabsContent>
            <TabsContent value="personal">
              <p className="mb-4 font-bold text-ink">Personal Information</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full Name (as on ID)" req><input disabled={locked} value={k.personal.full_name} onChange={(e) => set("personal", { full_name: e.target.value })} className={input} data-testid="kyc-full-name-input" /></Field>
                <Field label="Date of Birth" req><input disabled={locked} type="date" value={k.personal.dob} onChange={(e) => set("personal", { dob: e.target.value })} className={input} data-testid="kyc-dob-input" /></Field>
                <Field label="Gender"><select disabled={locked} value={k.personal.gender} onChange={(e) => set("personal", { gender: e.target.value })} className={input} data-testid="kyc-gender-select"><option value="">Select</option><option>Male</option><option>Female</option><option>Other</option></select></Field>
                <Field label="Primary Mobile" req><input disabled={locked} value={k.personal.phone} onChange={(e) => set("personal", { phone: e.target.value })} placeholder="+91 98765 43210" className={input} data-testid="kyc-phone-input" /></Field>
                <Field label="Alternate Contact"><input disabled={locked} value={k.personal.alt_phone} onChange={(e) => set("personal", { alt_phone: e.target.value })} className={input} data-testid="kyc-alt-phone-input" /></Field>
                <Field label="Email"><input disabled={locked} type="email" value={k.personal.email} onChange={(e) => set("personal", { email: e.target.value })} className={input} data-testid="kyc-email-input" /></Field>
              </div>
              <p className="mb-4 mt-6 font-bold text-ink">Residential / Registered Address</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Address Line" req className="sm:col-span-2"><input disabled={locked} value={k.address.line1} onChange={(e) => set("address", { line1: e.target.value })} placeholder="House / plot no., street, locality" className={input} data-testid="kyc-address-line-input" /></Field>
                <Field label="State" req><select disabled={locked} value={k.address.state} onChange={(e) => set("address", { state: e.target.value, district: "", city: "" })} className={input} data-testid="kyc-state-select"><option value="">Select state</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></Field>
                <Field label="District"><select disabled={locked || !k.address.state} value={k.address.district} onChange={(e) => set("address", { district: e.target.value, city: e.target.value === "__other" ? "" : cityFromDistrict(e.target.value) })} className={input} data-testid="kyc-district-select"><option value="">Select district</option>{districts.map((d) => <option key={d}>{d}</option>)}<option value="__other">Other</option></select></Field>
                <Field label="City / Town" req><input disabled={locked} value={k.address.city} onChange={(e) => set("address", { city: e.target.value })} className={input} data-testid="kyc-city-input" /></Field>
                <Field label="PIN Code" req><input disabled={locked} inputMode="numeric" value={k.address.pincode} onChange={(e) => set("address", { pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })} placeholder="700091" className={input} data-testid="kyc-pincode-input" /></Field>
              </div>
            </TabsContent>
            <TabsContent value="documents">
              <p className="mb-1 font-bold text-ink">Identity & Documents</p>
              <p className="mb-4 text-xs text-ink-2">Documents are visible only to you and the Residential Nexus verification team.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Identity Document Type" req><select disabled={locked} value={k.identity.id_type} onChange={(e) => set("identity", { id_type: e.target.value as KycIn["identity"]["id_type"] })} className={input} data-testid="kyc-id-type-select">{Object.entries(ID_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
                <Field label={`${ID_LABEL[k.identity.id_type]} Number`} req><input disabled={locked} value={k.identity.id_number} onChange={(e) => set("identity", { id_number: e.target.value.toUpperCase() })} placeholder={k.identity.id_type === "aadhaar" ? "1234 5678 9012" : ""} className={input} data-testid="kyc-id-number-input" /></Field>
                <Field label="PAN Number" req><input disabled={locked} value={k.identity.pan_number} onChange={(e) => set("identity", { pan_number: e.target.value.toUpperCase().slice(0, 10) })} placeholder="ABCDE1234F" className={input} data-testid="kyc-pan-input" /></Field>
                <div />
                <DocUpload label="Your Photograph" hint="Clear face photo, JPG/PNG" imageOnly purpose="kyc_doc" required disabled={locked} value={k.docs.photo} onChange={(id) => set("docs", { photo: id })} testid="kyc-doc-photo" />
                <DocUpload label={`${ID_LABEL[k.identity.id_type]} (front & back)`} purpose="kyc_doc" required disabled={locked} value={k.docs.id_proof} onChange={(id) => set("docs", { id_proof: id })} testid="kyc-doc-id-proof" />
                <DocUpload label="PAN Card" purpose="kyc_doc" required disabled={locked} value={k.docs.pan_card} onChange={(id) => set("docs", { pan_card: id })} testid="kyc-doc-pan" />
                <DocUpload label="GST Certificate / Trade Licence" hint="Optional now — required per property" purpose="kyc_doc" disabled={locked} value={k.docs.business_doc} onChange={(id) => set("docs", { business_doc: id })} testid="kyc-doc-business" />
              </div>
              <div className="mt-5 rounded-xl bg-lav-3 p-4 text-xs text-ink-2">
                <p className="font-bold text-ink">How verification works</p>
                <ol className="mt-1 list-decimal space-y-0.5 pl-4"><li>Fill Business, Personal & Address and Documents.</li><li>Click <b>Submit for Verification</b> — your profile locks while under review.</li><li>Our admin team checks your documents and you get an email + notification.</li><li>Once verified, you can add properties (each property is also reviewed before going live).</li></ol>
              </div>
            </TabsContent>
            <TabsContent value="properties">
              {p.length === 0 ? <Empty icon={<Building2 className="h-5 w-5" />} title="No properties yet" hint={status === "verified" ? "Add your first property." : "Get verified to start listing."} /> : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{p.map((x) => (
                  <Link key={x.id} to={`/owner/properties/${x.id}`} className="card-hover flex gap-3 rounded-xl border border-line p-3" data-testid={`kyc-property-${x.id}`}>
                    <img src={x.images[0] || FALLBACK_IMG} alt="" className="h-14 w-14 rounded-lg object-cover" />
                    <div className="min-w-0"><p className="truncate text-sm font-bold text-ink">{x.name}</p><p className="text-[11px] text-ink-2">{x.city}</p><p className="mt-1 flex items-center gap-2 text-[11px] text-ink-2">{x.beds_total} Beds · {inr(x.price_from)}/mo <Pill tone={statusTone(x.status)}>{STATUS_LABEL[x.status] ?? x.status}</Pill></p></div>
                  </Link>))}</div>)}
            </TabsContent>
          </Tabs>
          {!locked && <div className="mt-6 flex justify-end gap-2 border-t border-line pt-4">
            <button onClick={() => save.mutate()} disabled={save.isPending} className="rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink hover:border-violet-brand" data-testid="kyc-save-bottom-button">Save Changes</button>
            <button onClick={() => { if (missing.length) { toast.error(`Please complete: ${missing.join(", ")}`); return; } if(!consent){toast.error("Authorize document verification first"); return;} submit.mutate(); }} disabled={submit.isPending} className="btn-pill" data-testid="kyc-submit-bottom-button">Submit for Verification</button>
          </div>}
        </div>
      </div>
    </div>
  );
}

/* ============================ Add / edit property wizard ============================ */

const STD_BEDS: Record<RoomConfig["room_type"], number> = { single: 1, double: 2, triple: 3, custom: 4 };
const AMENITIES = ["WiFi", "AC", "Food / Mess", "Laundry", "Gym", "CCTV", "Power Backup", "Housekeeping", "Hot Water", "RO Water", "Parking", "Study Room", "Lift", "Security Guard", "Attached Washroom", "Wardrobe"];
const newConfig = (t: RoomConfig["room_type"] = "double"): RoomConfig => ({ room_type: t, label: "", beds_per_room: STD_BEDS[t], rooms_count: 1, price: 5000, price_max: null });
const EMPTY_PROP: PropertyIn = {
  name: "", type: "hostel", recommended_for: "students", city: "", state: "", district: "", pincode: "", landmark: "", address: "",
  lat: null, lng: null, maps_url: "", description: "", amenities: ["WiFi", "CCTV"], images: [], base_price: 0, gender_policy: "any", meals_available: true,
  contact_name: "", contact_phone: "", contact_email: "", room_configs: [newConfig("double")], docs: { ownership_doc: "", business_doc: "", noc_doc: "" },
};
const STEPS = ["Legal & Location", "Property Details", "Photos", "Review & Submit"];

function stepErrors(step: number, f: PropertyIn, editing: boolean): string[] {
  const e: string[] = [];
  if (step === 0) {
    if (!f.docs.ownership_doc) e.push("Property ownership document");
    if (!f.docs.business_doc) e.push("GST certificate or trade licence");
    if (!f.state) e.push("State");
    if (!f.city.trim()) e.push("City");
    if (!PIN_RE.test(f.pincode)) e.push("6-digit PIN code");
    if (!f.address.trim()) e.push("Street address");
    if (f.lat == null) e.push("Map pin");
  }
  if (step === 1) {
    if (f.name.trim().length < 2) e.push("Property name");
    if (!editing && f.room_configs.length === 0) e.push("At least one room type");
    f.room_configs.forEach((r, i) => { if (r.price <= 0 || r.rooms_count < 1) e.push(`Room type ${i + 1}: rooms & price`); if (r.price_max != null && r.price_max < r.price) e.push(`Room type ${i + 1}: max price below min`); if (r.room_type === "custom" && !r.label.trim()) e.push(`Room type ${i + 1}: custom name`); });
    if (!PHONE_RE.test(f.contact_phone.trim())) e.push("Valid contact phone");
  }
  if (step === 2 && f.images.length === 0) e.push("At least one photo");
  return e;
}

export function PropertyWizard() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const { data: me } = useMe();
  const existing = useQuery({ queryKey: ["owner-prop", id], queryFn: () => apiGet<OwnerPropertyDetail>(`/owner/properties/${id}`), enabled: editing });
  const [f, setF] = useState<PropertyIn>(EMPTY_PROP);
  const [consent,setConsent]=useState(false);
  const [step, setStep] = useState(0);
  const [customAmenity, setCustomAmenity] = useState("");
  useEffect(() => {
    if (!editing && me) setF((c) => ({ ...c, contact_name: c.contact_name || me.profile.full_name, contact_phone: c.contact_phone || me.profile.phone, contact_email: c.contact_email || me.profile.email }));
  }, [me, editing]);
  useEffect(() => {
    const d = existing.data;
    if (d) setF({ name: d.name, type: d.type, recommended_for: d.recommended_for, city: d.city, state: d.state, district: d.district, pincode: d.pincode, landmark: d.landmark, address: d.address, lat: d.lat, lng: d.lng, maps_url: d.maps_url, description: d.description, amenities: d.amenities, images: d.images, base_price: d.price_from, gender_policy: d.gender_policy, meals_available: d.meals_available, contact_name: d.contact_name, contact_phone: d.contact_phone, contact_email: d.contact_email, room_configs: [], docs: { ownership_doc: d.docs?.ownership_doc ?? "", business_doc: d.docs?.business_doc ?? "", noc_doc: d.docs?.noc_doc ?? "" } });
  }, [existing.data]);
  const set = (p: Partial<PropertyIn>) => setF((c) => ({ ...c, ...p }));
  const setRc = (i: number, p: Partial<RoomConfig>) => set({ room_configs: f.room_configs.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  const totals = useMemo(() => ({ rooms: f.room_configs.reduce((s, r) => s + r.rooms_count, 0), beds: f.room_configs.reduce((s, r) => s + r.rooms_count * r.beds_per_room, 0), from: f.room_configs.length ? Math.min(...f.room_configs.map((r) => r.price)) : 0 }), [f.room_configs]);
  const save = useMutation({
    mutationFn: () => (editing ? apiPatch<{ id: string }>(`/owner/properties/${id}?consent=true`, f) : apiPost<{ id: string; status: string }>("/owner/properties?consent=true", f)),
    onSuccess: (r) => { toast.success(editing ? "Property updated" : "Submitted for review — you'll be notified when it's live"); inv("owner-props", "owner-prop", "owner-dash", "properties", "notifications"); navigate(`/owner/properties/${r.id}`); },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (me && me.profile.role !== "admin" && me.profile.kyc_status !== "verified") {
    return (
      <div className="mx-auto max-w-xl" data-testid="property-wizard-locked">
        <div className="card-soft p-8 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-lav-2 text-violet-brand"><Lock className="h-6 w-6" /></span>
          <h1 className="mt-4 text-xl font-extrabold text-ink">{me.profile.kyc_status === "pending" ? "Profile verification pending" : "Verify your host profile first"}</h1>
          <p className="mt-2 text-sm text-ink-2">{me.profile.kyc_status === "pending" ? "You can add properties as soon as our team verifies your profile. We'll notify you by email." : "As Residential Nexus is a business platform, every host completes a one-time verification with personal details, address, photograph, identity document and PAN card."}</p>
          <Link to="/owner/profile" className="btn-pill mt-5" data-testid="property-wizard-go-profile">{me.profile.kyc_status === "pending" ? "View my profile" : "Complete profile"}<ArrowRight className="h-4 w-4" /></Link>
        </div>
      </div>
    );
  }

  const next = () => { const e = stepErrors(step, f, editing); if (e.length) { toast.error(`Please add: ${e.join(", ")}`); return; } setStep((s) => Math.min(3, s + 1)); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const districts = INDIA[f.state] ?? [];
  const query = [f.address, f.landmark, f.city, f.state, f.pincode].filter(Boolean).join(", ");

  return (
    <div>
      <Link to={editing ? `/owner/properties/${id}` : "/owner/properties"} className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 hover:text-violet-brand"><ArrowLeft className="h-3.5 w-3.5" />Back</Link>
      <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{editing ? "Edit Property" : "Add New Property"}</h1>
      <p className="mt-1 text-sm text-ink-2">{editing ? "Changes to a rejected listing re-submit it for review." : "Every listing is checked before students can see it."}</p>
      {existing.data?.status === "rejected" && <div className="mt-3 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] p-3 text-sm text-[#B91C1C]" data-testid="wizard-rejection-note"><b>Needs changes:</b> {existing.data.review_note}</div>}

      <ol className="mt-5 grid grid-cols-4 gap-2" data-testid="wizard-steps">
        {STEPS.map((s, i) => (
          <li key={s}><button type="button" onClick={() => i < step && setStep(i)} className="w-full text-left" data-testid={`wizard-step-${i}`}>
            <div className={cn("h-1.5 rounded-full transition-colors", i <= step ? "bg-violet-brand" : "bg-lav-2")} />
            <p className={cn("mt-1.5 hidden text-xs font-semibold sm:block", i === step ? "text-violet-brand" : "text-ink-2")}>{i + 1}. {s}</p>
          </button></li>))}
      </ol>
      <p className="mt-2 text-xs font-semibold text-violet-brand sm:hidden">Step {step + 1} of 4 · {STEPS[step]}</p>

      <div className="card-soft mt-5 p-5 sm:p-6" data-testid={`wizard-panel-${step}`}>
        {step === 0 && (
          <div className="space-y-6">
            <div>
              <p className="font-bold text-ink">Property & business documents</p>
              <p className="mb-3 text-xs text-ink-2">Proof that you own or are authorised to rent this property commercially. Only you and our verification team can see these.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <DocUpload label="Ownership proof" hint="Sale deed, property tax receipt or lease / rent agreement" purpose="property_doc" required value={f.docs.ownership_doc} onChange={(v) => set({ docs: { ...f.docs, ownership_doc: v } })} testid="wizard-doc-ownership" />
                <DocUpload label="GST certificate / Trade licence" hint="Business registration for running the rental" purpose="property_doc" required value={f.docs.business_doc} onChange={(v) => set({ docs: { ...f.docs, business_doc: v } })} testid="wizard-doc-business" />
                <DocUpload label="Fire / Municipal NOC" hint="Optional" purpose="property_doc" value={f.docs.noc_doc} onChange={(v) => set({ docs: { ...f.docs, noc_doc: v } })} testid="wizard-doc-noc" />
              </div>
            </div>
            <div>
              <p className="mb-3 font-bold text-ink">Address</p>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="State" req><select value={f.state} onChange={(e) => set({ state: e.target.value, district: "", city: "" })} className={input} data-testid="wizard-state-select"><option value="">Select state</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></Field>
                <Field label="District"><select disabled={!f.state} value={f.district} onChange={(e) => set({ district: e.target.value, city: e.target.value === "__other" ? "" : cityFromDistrict(e.target.value) })} className={input} data-testid="wizard-district-select"><option value="">Select district</option>{districts.map((d) => <option key={d}>{d}</option>)}<option value="__other">Other</option></select></Field>
                <Field label="City / Town" req><input value={f.city} onChange={(e) => set({ city: e.target.value })} className={input} data-testid="wizard-city-input" /></Field>
                <Field label="PIN Code" req><input inputMode="numeric" value={f.pincode} onChange={(e) => set({ pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })} placeholder="700091" className={input} data-testid="wizard-pincode-input" /></Field>
                <Field label="Street address" req className="sm:col-span-2"><input value={f.address} onChange={(e) => set({ address: e.target.value })} placeholder="Building no., street, locality" className={input} data-testid="wizard-address-input" /></Field>
                <Field label="Landmark" className="sm:col-span-2"><input value={f.landmark} onChange={(e) => set({ landmark: e.target.value })} placeholder="Near college gate / metro station" className={input} data-testid="wizard-landmark-input" /></Field>
              </div>
            </div>
            <div>
              <p className="font-bold text-ink">Location on map <span className="text-[#B91C1C]">*</span></p>
              <p className="mb-3 text-xs text-ink-2">Find the address, then drag the pin to the exact entrance — or paste the Google Maps link of your property.</p>
              <MapPicker lat={f.lat} lng={f.lng} query={query} onChange={(lat, lng, maps_url) => set({ lat, lng, maps_url })} />
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Property name" req className="sm:col-span-2"><input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Green Valley Hostel" className={input} data-testid="wizard-name-input" /></Field>
              <Field label="Property type" req><select value={f.type} onChange={(e) => set({ type: e.target.value as PropertyIn["type"] })} className={input} data-testid="wizard-type-select"><option value="hostel">Hostel</option><option value="pg">PG (Paying Guest)</option><option value="coliving">Co-living</option><option value="apartment">Shared Apartment</option></select></Field>
              <Field label="Recommended for" req><select value={f.recommended_for} onChange={(e) => set({ recommended_for: e.target.value as PropertyIn["recommended_for"] })} className={input} data-testid="wizard-recommended-select"><option value="students">Students</option><option value="working_professionals">Working professionals</option><option value="both">Students & professionals</option></select></Field>
              <Field label="Who can stay"><select value={f.gender_policy} onChange={(e) => set({ gender_policy: e.target.value as PropertyIn["gender_policy"] })} className={input} data-testid="wizard-gender-select"><option value="any">Co-ed / Anyone</option><option value="male">Boys only</option><option value="female">Girls only</option></select></Field>
              <Field label="Meals"><select value={f.meals_available ? "yes" : "no"} onChange={(e) => set({ meals_available: e.target.value === "yes" })} className={input} data-testid="wizard-meals-select"><option value="yes">Meals included / available</option><option value="no">No meals</option></select></Field>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-bold text-ink">Room types & pricing</p>
                {!editing && <div className="flex flex-wrap gap-1.5">{(["single", "double", "triple", "custom"] as const).map((t) => <button type="button" key={t} onClick={() => set({ room_configs: [...f.room_configs, newConfig(t)] })} className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold capitalize hover:border-violet-brand" data-testid={`wizard-add-room-${t}`}><Plus className="h-3 w-3" />{t === "custom" ? "Custom" : `${t} sharing`}</button>)}</div>}
              </div>
              {editing ? <p className="mt-2 rounded-xl bg-lav-3 p-3 text-xs text-ink-2">Rooms already exist for this property — add, edit or price them individually in the <b>Rooms</b> tab.</p> : (
                <div className="mt-3 space-y-3">
                  {f.room_configs.map((r, i) => (
                    <div key={i} className="grid grid-cols-2 gap-3 rounded-xl border border-line p-3 sm:grid-cols-6" data-testid={`wizard-room-config-${i}`}>
                      <Field label="Room type"><select value={r.room_type} onChange={(e) => { const t = e.target.value as RoomConfig["room_type"]; setRc(i, { room_type: t, beds_per_room: STD_BEDS[t] }); }} className={input} data-testid={`wizard-rc-type-${i}`}><option value="single">Single</option><option value="double">Double sharing</option><option value="triple">Triple sharing</option><option value="custom">Custom</option></select></Field>
                      {r.room_type === "custom" ? <Field label="Custom name"><input value={r.label} onChange={(e) => setRc(i, { label: e.target.value })} placeholder="4-bed dorm" className={input} data-testid={`wizard-rc-label-${i}`} /></Field> : <div className="hidden sm:block" />}
                      <Field label="Beds / room"><input type="number" min={1} max={8} disabled={r.room_type !== "custom"} value={r.beds_per_room} onChange={(e) => setRc(i, { beds_per_room: Math.max(1, Math.min(8, Number(e.target.value) || 1)) })} className={input} data-testid={`wizard-rc-beds-${i}`} /></Field>
                      <Field label="No. of rooms"><input type="number" min={1} max={200} value={r.rooms_count} onChange={(e) => setRc(i, { rooms_count: Math.max(1, Math.min(200, Number(e.target.value) || 1)) })} className={input} data-testid={`wizard-rc-count-${i}`} /></Field>
                      <Field label={r.price_max != null ? "Price from (₹/bed)" : "Price (₹/bed/mo)"}><input inputMode="numeric" value={r.price || ""} onChange={(e) => setRc(i, { price: Number(e.target.value.replace(/\D/g, "")) || 0 })} className={input} data-testid={`wizard-rc-price-${i}`} /></Field>
                      <div className="flex items-end gap-2">
                        {r.price_max != null ? <Field label="Price up to" className="flex-1"><input inputMode="numeric" value={r.price_max || ""} onChange={(e) => setRc(i, { price_max: Number(e.target.value.replace(/\D/g, "")) || 0 })} className={input} data-testid={`wizard-rc-price-max-${i}`} /></Field>
                          : <button type="button" onClick={() => setRc(i, { price_max: r.price })} className="mb-2.5 text-[11px] font-semibold text-violet-brand" data-testid={`wizard-rc-range-${i}`}>+ Price range</button>}
                        <button type="button" onClick={() => set({ room_configs: f.room_configs.filter((_, j) => j !== i) })} className="mb-1.5 rounded-lg p-2 text-ink-2 hover:bg-[#FEE2E2] hover:text-[#B91C1C]" aria-label="Remove" data-testid={`wizard-rc-remove-${i}`}><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-4 rounded-xl bg-lav-3 px-4 py-3 text-sm" data-testid="wizard-room-totals"><span><b>{totals.rooms}</b> rooms</span><span><b>{totals.beds}</b> beds</span><span>Starting at <b>{inr(totals.from)}</b>/month</span></div>
                </div>)}
            </div>

            <div>
              <p className="mb-3 font-bold text-ink">Contact for enquiries</p>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Contact person"><input value={f.contact_name} onChange={(e) => set({ contact_name: e.target.value })} className={input} data-testid="wizard-contact-name-input" /></Field>
                <Field label="Phone" req><input value={f.contact_phone} onChange={(e) => set({ contact_phone: e.target.value })} placeholder="+91 98765 43210" className={input} data-testid="wizard-contact-phone-input" /></Field>
                <Field label="Email"><input type="email" value={f.contact_email} onChange={(e) => set({ contact_email: e.target.value })} className={input} data-testid="wizard-contact-email-input" /></Field>
              </div>
            </div>

            <div>
              <p className="mb-2 font-bold text-ink">Amenities</p>
              <div className="flex flex-wrap gap-2">{[...new Set([...AMENITIES, ...f.amenities])].map((a) => (
                <button type="button" key={a} onClick={() => set({ amenities: f.amenities.includes(a) ? f.amenities.filter((x) => x !== a) : [...f.amenities, a] })} data-testid={`wizard-amenity-${a.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                  className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors", f.amenities.includes(a) ? "border-violet-brand bg-violet-brand text-white" : "border-line bg-white text-ink-2 hover:border-violet-brand")}>{a}</button>))}</div>
              <div className="mt-2 flex max-w-sm gap-2"><input value={customAmenity} onChange={(e) => setCustomAmenity(e.target.value)} placeholder="Add another amenity" className={input} data-testid="wizard-custom-amenity-input" />
                <button type="button" onClick={() => { const a = customAmenity.trim(); if (a && !f.amenities.includes(a)) set({ amenities: [...f.amenities, a] }); setCustomAmenity(""); }} className="rounded-full border border-line px-3 text-xs font-semibold hover:border-violet-brand" data-testid="wizard-custom-amenity-add">Add</button></div>
            </div>

            <Field label="Description" hint="Rules, timings, nearby colleges, what makes your place special"><textarea rows={4} value={f.description} onChange={(e) => set({ description: e.target.value })} className={input} data-testid="wizard-description-input" /></Field>
          </div>
        )}

        {step === 2 && (
          <div>
            <p className="font-bold text-ink">Property photos</p>
            <p className="mb-3 text-xs text-ink-2">Listings with 5+ real photos get far more booking requests. The first photo is your cover.</p>
            <ImagesUpload value={f.images} onChange={(images) => set({ images })} />
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4" data-testid="wizard-review">
            <div className="flex flex-wrap gap-4">
              <img src={f.images[0] || FALLBACK_IMG} alt="" className="h-28 w-40 rounded-xl object-cover" />
              <div className="min-w-0 flex-1"><p className="text-xl font-extrabold text-ink">{f.name}</p><p className="text-sm text-ink-2">{[f.address, f.landmark, f.city, f.district.replace("__other", ""), f.state, f.pincode].filter(Boolean).join(", ")}</p>
                <div className="mt-2 flex flex-wrap gap-1.5"><Pill tone="violet">{f.type}</Pill><Pill tone="gray">{f.recommended_for.replace("_", " ")}</Pill><Pill tone="gray">{f.gender_policy === "any" ? "Co-ed" : f.gender_policy === "male" ? "Boys" : "Girls"}</Pill>{f.meals_available && <Pill tone="green">Meals</Pill>}</div></div>
            </div>
            <div className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="rounded-xl bg-lav-3 p-4"><p className="mb-2 font-bold text-ink">Rooms</p>{editing ? <p className="text-ink-2">Managed in the Rooms tab</p> : f.room_configs.map((r, i) => <p key={i} className="text-ink-2"><b className="capitalize text-ink">{r.room_type === "custom" ? r.label : `${r.room_type} sharing`}</b> · {r.rooms_count} rooms × {r.beds_per_room} beds · {inr(r.price)}{r.price_max ? `–${inr(r.price_max)}` : ""}/bed</p>)}</div>
              <div className="rounded-xl bg-lav-3 p-4"><p className="mb-2 font-bold text-ink">Checklist</p>{[["Ownership proof", !!f.docs.ownership_doc], ["GST / trade licence", !!f.docs.business_doc], ["Map location", f.lat != null], [`${f.images.length} photos`, f.images.length > 0], [`${f.amenities.length} amenities`, f.amenities.length > 0], ["Contact phone", PHONE_RE.test(f.contact_phone.trim())]].map(([l, ok]) => <p key={String(l)} className="flex items-center gap-2 text-ink-2">{ok ? <CheckCircle2 className="h-4 w-4 text-[#15803D]" /> : <XCircle className="h-4 w-4 text-[#B91C1C]" />}{l}</p>)}</div>
            </div>
      <label className="my-4 flex gap-2 rounded-xl bg-lav-3 p-4 text-sm"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I authorize the platform and its verification provider to check the address, authority and permits for this property.</label>
            {!editing && <p className="flex items-start gap-2 rounded-xl border border-[#FCD34D] bg-[#FFFBEB] p-3 text-xs text-[#92400E]"><FileCheck2 className="mt-0.5 h-4 w-4 shrink-0" />After you submit, the property shows as <b>Under Review</b>. Track the checks in Reservations & pricing.</p>}
          </div>
        )}

        <div className="mt-6 flex justify-between gap-2 border-t border-line pt-4">
          <button type="button" disabled={step === 0} onClick={() => setStep((s) => s - 1)} className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-4 py-2 text-sm font-semibold text-ink disabled:opacity-40" data-testid="wizard-back-button"><ArrowLeft className="h-4 w-4" />Back</button>
          {step < 3 ? <button type="button" onClick={next} className="btn-pill" data-testid="wizard-next-button">Continue<ArrowRight className="h-4 w-4" /></button>
            : <button type="button" disabled={save.isPending} onClick={() => { if(!consent){toast.error("Authorize document verification first"); return;} const all = [0, 1, 2].flatMap((s) => stepErrors(s, f, editing)); if (all.length) { toast.error(`Please add: ${all.join(", ")}`); return; } save.mutate(); }} className="btn-pill" data-testid="wizard-submit-button">{save.isPending ? "Submitting…" : editing ? "Save Changes" : "Submit for Review"}</button>}
        </div>
      </div>
    </div>
  );
}
