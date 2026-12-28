import { Loading } from "@/components/Loading";
import { DashboardActivity } from "@/components/DashboardActivity";
import { Allocation, ChatLink } from "@/components/Allocation";
import { CollectCash } from "@/components/CashCollection";
import { ActivityHighlights } from "@/components/NotificationBell";
import { ChargeMark } from "@/components/FinanceTools";
import { ListFilter, Inbox } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { Inventory, Portfolio, Overview } from "@/components/PropertyPanels";
import { PropertyRules } from "@/components/PropertyRules";
import { OwnerPaymentsDashboard } from "@/components/OwnerPaymentsDashboard";
import { TenantProfileButton } from "@/components/TenantProfile";
import { Mail, Phone, CalendarDays } from "lucide-react";
import { Person, Directory, Ledger } from "@/components/ResidentActions";
import { sections } from "@/components/PropertyNav";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Check, Pencil, Plus, Trash2, X, Zap } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiDelete, apiGet, apiPatch, apiPost, errMsg } from "@/lib/api";
import type {
  Booking,
  Complaint,
  OwnerCompat,
  OwnerDashboard,
  OwnerProperty,
  OwnerPropertyDetail,
  Payment,
  Room,
  RoomIn,
  Stay,
} from "@/lib/types";
import { Empty, PageHeader, Pill, StatCard, statusTone } from "@/components/shell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FALLBACK_IMG, fmtDate, inr, roomTypeLabel } from "@/lib/format";
import { queryClient, refreshPayments, refreshRecords } from "@/lib/queryClient";
import { useMe } from "@/lib/useMe";
import { PhotoStrip } from "@/components/photos";

const inv = (...keys: string[]) => keys.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
const input =
  "w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-brand";

export function RevenueChart({ data }: { data: { month: string; revenue: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={data} margin={{ left: -10, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="rv" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-brand)" stopOpacity={0.35} />
            <stop offset="100%" stopColor="var(--color-brand)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-brand-line)" vertical={false} />
        <XAxis
          dataKey="month"
          tick={{ fontSize: 11, fill: "var(--color-brand-ink2)" }}
          tickFormatter={(m: string) => m.split(" ")[0]}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fontSize: 11, fill: "var(--color-brand-ink2)" }}
          tickFormatter={(v: number) => `₹${Math.round(v / 1000)}k`}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip formatter={(v: number) => [inr(v), "Revenue"]} />
        <Area
          type="monotone"
          dataKey="revenue"
          stroke="var(--color-brand)"
          strokeWidth={2.5}
          fill="url(#rv)"
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function OccupancyDonut({ occupied, total }: { occupied: number; total: number }) {
  const pct = total ? Math.round((occupied / total) * 100) : 0;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-4">
      <div className="relative h-36 w-36 shrink-0">
        <ResponsiveContainer>
          <PieChart>
            <Pie
              data={[{ v: occupied }, { v: Math.max(0, total - occupied) }]}
              dataKey="v"
              innerRadius={45}
              outerRadius={64}
              startAngle={90}
              endAngle={-270}
              stroke="none"
            >
              <Cell fill="var(--color-brand)" />
              <Cell fill="var(--color-brand-bg2)" />
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <span
          className="absolute inset-0 flex items-center justify-center text-xl font-extrabold text-ink"
          data-testid="occupancy-donut-pct"
        >
          {pct}%
        </span>
      </div>
      <div className="min-w-0 space-y-2 text-sm">
        <p className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-violet-brand" />
          Occupied <b className="ml-2">{occupied}</b>
        </p>
        <p className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-lav-2" />
          Vacant <b className="ml-4">{total - occupied}</b>
        </p>
      </div>
    </div>
  );
}

function BookingRow({ b, payment }: { b: Booking; payment?: Payment }) {
  const act = useMutation({
    mutationFn: (a:"reject"|"release")=>a==="release"?apiPost("/bookings/"+b.id+"/release"):apiPost("/owner/bookings/"+b.id+"/reject"),
    onSuccess: (_,a)=>{toast.success(a==="release"?"Reservation released":"Request closed");refreshRecords("owner-prop","owner-props","owner-dash","owner-bookings","owner-payments","tenant-profile","dashboard-activity","notifications","convs","msgs","property","properties")},
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <div
      className="flex flex-wrap items-center gap-3 border-b border-line py-3 last:border-0"
      data-testid={`booking-row-${b.id}`}
    >
      <div className="min-w-0 grow space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-3">
          <TenantProfileButton target={{propertyId:b.property_id,studentId:b.student_id,name:b.student_name,avatar:b.avatar_url}}><Person name={b.student_name} src={b.avatar_url}/></TenantProfileButton>
          <span className="rounded-lg bg-blue-50 px-2 py-1 text-xs text-blue-700">
            {b.source === "owner"
              ? "Invitation"
              : b.priority && !b.payment_id ? "Deposit request" : b.payment_id
                ? "Deposit reservation"
                : "Booking request"}
          </span>
          {b.status === "new" && (
            <span className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">Pending</span>
          )}
        </div>
        {b.message && <p className="rounded-lg bg-lav-3 px-3 py-2 break-words">{b.message}</p>}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-2">
          <span className="inline-flex min-w-0 items-center gap-2 break-all">
            <Mail size={15} />
            {b.student_email}
          </span>
          {b.phone && (
            <span className="inline-flex items-center gap-2">
              <Phone size={15} />
              {b.phone}
            </span>
          )}
          <span className="inline-flex items-center gap-2">
            <CalendarDays size={15} />
            {fmtDate(b.move_in_date)}
          </span>
          <span>
            {b.property_name} {b.room_number && " · Room " + b.room_number} {b.bed && " · Bed " + b.bed}
          </span>
          {b.quote && (
            <span>
              {inr(b.quote.rent_amount)}/mo · Security deposit {inr(b.quote.deposit_amount)}
            </span>
          )}
        </div>
      </div>
      <ChatLink id={b.conversation_id}/>
      {b.status==="holding"&&b.deposit_paid?<Allocation b={b}/>:b.status === "holding" && (payment?.review_pending || payment?.cash_request) ? (
        <Link to={"?tab=payments&payment="+payment.id} className="btn-soft">
          {payment.review_pending ? "Review payment" : "Awaiting cash confirmation"}
        </Link>
      ) : b.status === "holding" ? (
        <div className="flex flex-wrap items-center gap-3">
        {payment&&<CollectCash payments={[payment]}/>}
        <button
          className="btn-soft"
          disabled={act.isPending}
          onClick={() => confirm("Release this unpaid reservation?") && act.mutate("release")}
        >
          Release unpaid bed
        </button>
        </div>
      ) : b.status === "invited" ? (
        <button className="btn-outline" disabled={act.isPending} onClick={() => act.mutate("reject")}>
          Cancel invitation
        </button>
      ) : b.status === "new" ? (
        <div className="flex gap-1.5">
          <Allocation b={b}/>
          <button
            onClick={() => act.mutate("reject")}
            disabled={act.isPending}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-4 py-2 text-sm text-rose-700"
            data-testid={`booking-reject-${b.id}`}
            aria-label="Reject"
          >
            <X size={15} /> Reject
          </button>
        </div>
      ) : (
        <Pill tone={statusTone(b.status)}>{b.decision || b.status}</Pill>
      )}
    </div>
  );
}

export function OwnerHome() {
  const { data: me } = useMe();
  const d = useQuery({ queryKey: ["owner-dash"], queryFn: () => apiGet<OwnerDashboard>("/owner/dashboard") });
  const x = d.data;
  return (
    <div>
      <PageHeader
        title="Owner Dashboard"
        subtitle={`Welcome back, ${me?.profile.full_name.split(" ")[0] ?? ""} 👋`}
        action={
          <Link to="/owner/properties/new" className="btn-pill" data-testid="owner-add-property-button">
            <Plus className="h-4 w-4" />
            Add Property
          </Link>
        }
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          testid="owner-stat-properties"
          label="Total Properties"
          value={x?.total_properties ?? "—"}
        />
        <StatCard
          testid="owner-stat-rooms"
          label="Total Rooms"
          value={x?.total_rooms ?? "—"}
          sub={x && `${x.beds_total} beds`}
        />
        <StatCard testid="owner-stat-occupancy" label="Occupancy" value={x ? `${x.occupancy}%` : "—"} />
        <StatCard
          testid="owner-stat-revenue"
          label="Monthly Revenue"
          value={x ? inr(x.monthly_revenue) : "—"}
          sub={x && `Outstanding ${inr(x.outstanding)}`}
        />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="card-soft p-5" data-testid="owner-revenue-chart">
          <p className="mb-2 font-bold text-ink">Revenue Overview</p>
          <RevenueChart data={x?.revenue_series ?? []} />
        </div>
        <div className="card-soft p-5">
          <div className="flex items-center justify-between">
            <p className="font-bold text-ink">Recent Requests</p>
            <Link to="/owner/properties" className="text-xs font-semibold text-violet-brand">
              View All →
            </Link>
          </div>
          {(x?.recent_requests ?? []).length === 0 ? (
            <p className="mt-3 text-sm text-ink-2">No new requests.</p>
          ) : (
            x?.recent_requests.map((b) => <BookingRow key={b.id} b={b} />)
          )}
        </div>
      </div>
      {x && x.total_properties === 0 && (
        <div className="mt-5">
          <Empty
            icon={<Building2 className="h-5 w-5" />}
            title="List your first property"
            hint="Add a hostel or PG, then add rooms — students can find and book it immediately."
            action={
              <Link to="/owner/properties/new" className="btn-pill">
                Add Property
              </Link>
            }
          />
        </div>
      )}
    </div>
  );
}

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

export function OwnerPayments() {
  const pays=useQuery({queryKey:["owner-payments"],queryFn:()=>apiGet<Payment[]>("/owner/payments"),refetchInterval:20000});
  return <div><PageHeader title="Payments & Payouts" subtitle="Track rent, tenant charges and collection accounts."/>
    {pays.isLoading?<Loading label="Loading payments" layout="payments" />:pays.isError?<button className="btn-outline" onClick={()=>pays.refetch()}>Could not load payment records. Retry</button>:<OwnerPaymentsDashboard pays={pays.data??[]}/>}
  </div>;
}

export function OwnerPropertyDetail() {
  const { id = "" } = useParams();
  const [sp] = useSearchParams();
  const tab = sections.find(([v]) => v === sp.get("tab") && v !== "edit")?.[0] || "dashboard";
  const needsTenants = ["dashboard","rooms","tenants","bills","report"].includes(tab);
  const needsBookings = ["dashboard","rooms","tenants","requests"].includes(tab);
  const needsPayments = ["dashboard","rooms","tenants","requests","payments","bills"].includes(tab);
  const needsReports = ["rooms","tenants","report"].includes(tab);
  const p = useQuery({
    refetchInterval: 20000,
    queryKey: ["owner-prop", id],
    queryFn: () => apiGet<OwnerPropertyDetail>(`/owner/properties/${id}`),
  });
  const tenants = useQuery({
    refetchInterval: 20000,
    enabled: needsTenants,
    queryKey: ["owner-tenants", id],
    queryFn: () => apiGet<Stay[]>("/owner/tenants?property_id=" + id),
  });
  const bookings = useQuery({
    refetchInterval: 20000,
    enabled: needsBookings,
    queryKey: ["owner-bookings", id],
    queryFn: () => apiGet<Booking[]>("/owner/bookings?property_id=" + id),
  });
  const pays = useQuery({
    refetchInterval: 20000,
    enabled: needsPayments,
    queryKey: ["owner-payments", id],
    queryFn: () => apiGet<Payment[]>(`/owner/payments?property_id=${id}`),
  });
  const compat = useQuery({
    refetchInterval: 20000,
    enabled: tab === "compat",
    queryKey: ["owner-compat", id],
    queryFn: () => apiGet<OwnerCompat>(`/owner/properties/${id}/compatibility`),
  });
  const comps = useQuery({
    refetchInterval: 20000,
    enabled: needsReports,
    queryKey: ["owner-complaints", id],
    queryFn: () => apiGet<Complaint[]>(`/owner/complaints?property_id=${id}`),
  });
  const [requestScope,chooseScope]=useState("all");
  const [requestQuery,searchRequests]=useState("");
  const [bill, setBill] = useState({
    stay_id: "",
    type: "electricity",
    amount: "",
    due_date: "",
    description: "",
    period: "",
  });
  const addBill = useMutation({
    mutationFn: () => apiPost("/owner/payments", { ...bill, amount: Number(bill.amount) }),
    onSuccess: () => {
      toast.success("Bill added to tenant's ledger");
      setBill({ stay_id: "", type: "electricity", amount: "", due_date: "", description: "", period: "" });
      refreshPayments();
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const upd = useMutation({
    mutationFn: (a: { id: string; status: string; notes?: string }) =>
      apiPatch(`/owner/complaints/${a.id}`, { status: a.status, resolution_notes: a.notes }),
    onSuccess: () => {
      toast.success("Ticket updated");
      inv("owner-complaints");
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const d = p.data;
  const records = [needsTenants && tenants, needsBookings && bookings, needsPayments && pays, needsReports && comps];
  if (p.isLoading || records.some(x => x && x.isLoading)) {
    const layouts = {
      dashboard: "activity", rooms: "matches", tenants: "ledger", requests: "ledger",
      payments: "payments", bills: "fields", report: "rows", compat: "matches",
      settings: "fields", edit: "fields",
    } as const;
    const section = sections.find(([key]) => key === tab)?.[1] ?? "Dashboard";
    return (
      <div>
        <PageHeader title={section} subtitle={d ? d.name + " · " + d.city : undefined} />
        <Loading label={`Loading ${section}`} layout={layouts[tab]} />
      </div>
    );
  }
  if (!d)
    return (
      <Empty
        title="Property not found"
        action={
          <Link to="/owner/properties" className="btn-pill">
            Back
          </Link>
        }
      />
    );
  if (records.some(x => x && x.isError && !x.data))
    return (
      <button className="btn-outline" onClick={() => queryClient.invalidateQueries()}>
        Could not load records. Retry
      </button>
    );
  const myTenants = (tenants.data ?? []).filter((t) => t.property_id === id && t.status !== "checked_out");
  const myBookings = (bookings.data ?? []).filter((b) => b.property_id === id);
  const stateOf=(b:Booking)=>b.status==="holding"&&b.deposit_paid?"allocate":b.status;
  const scopedRequests=myBookings.filter(b=>(requestScope==="all"||requestScope===stateOf(b))&&
    [b.student_name,b.student_email,b.room_number,b.phone].join(" ").toLowerCase().includes(requestQuery.toLowerCase().trim()));
  const requestStates=[["all","All"],["new","New"],["holding","Deposit due"],["allocate","Ready to allocate"],["invited","Invited"],["approved","Approved"],["rejected","Closed"]];
  return (
    <div>
      {d.status !== "active" && (
        <div
          className={`mb-4 rounded-2xl border p-4 text-sm ${d.status === "rejected" || d.status === "suspended" ? "border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C]" : "border-[#FCD34D] bg-[#FFFBEB] text-[#92400E]"}`}
          data-testid="property-status-banner"
        >
          <b>
            {d.status === "pending_review"
              ? "Under review"
              : d.status === "rejected"
                ? "Needs changes"
                : "Suspended"}
            :
          </b>{" "}
          {d.status === "pending_review"
            ? "Our team is verifying this property's documents and location. It becomes visible to students once approved."
            : d.status === "rejected"
              ? `${d.review_note} — edit the property to fix this and it will be re-submitted.`
              : "This listing is hidden from students. Contact support."}
        </div>
      )}
      <PageHeader
        title={sections.find(([v]) => v === tab)?.[1] || "Dashboard"}
        subtitle={d.name + " · " + d.city + (d.listed ? "" : " · Paused")}
        action={
          d.listed && d.status === "active" ? (
            <Link to={"/property/" + id} className="btn-outline">
              View property
            </Link>
          ) : undefined
        }
      />
      <Tabs value={tab}>
        <TabsContent value="dashboard">
          <DashboardActivity key={d.id} propertyId={d.id}>
          <ActivityHighlights propertyId={d.id}/>
          <Overview
            tenants={myTenants}
            p={d}
            pays={pays.data ?? []}
            count={myBookings.filter(x=>["new","allocate"].includes(stateOf(x))).length}
          />
          </DashboardActivity>
        </TabsContent>
        <TabsContent value="rooms">
          <Inventory
            p={d}
            tenants={myTenants}
            pays={pays.data ?? []}
            reports={comps.data ?? []}
            bookings={myBookings}
          />
        </TabsContent>
        <TabsContent value="tenants">
          <Directory rooms={d.rooms}
            reports={comps.data ?? []}
            bookings={myBookings}
            tenants={myTenants}
            pays={pays.data ?? []}
          />
        </TabsContent>
        <TabsContent value="requests">
          <div className="space-y-3">
            <section className="card-soft fin-head flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex items-center gap-3"><span className="fin-mark violet"><Inbox size={19}/></span>
                <div><h2 className="font-semibold">Booking requests</h2><p className="text-xs text-ink-2">{myBookings.filter(b=>["new","allocate"].includes(stateOf(b))).length} awaiting a decision</p></div></div>
              <input className="rn-field max-w-xs" aria-label="Search booking requests" value={requestQuery} onChange={e=>searchRequests(e.target.value)} placeholder="Find tenant or room"/>
              <div className="flex w-full flex-wrap gap-2">{requestStates.map(([key,label])=><button className={"fin-control "+(requestScope===key?"selected":"")} aria-pressed={requestScope===key} key={key} onClick={()=>chooseScope(key)}>{label} · {key==="all"?myBookings.length:myBookings.filter(b=>stateOf(b)===key).length}</button>)}</div>
            </section>
            {!scopedRequests.length && <Empty title={myBookings.length?"No matching requests":"No requests yet"} />}
            {scopedRequests.map((b) => (
              <div key={b.id} className="card-soft fin-request px-5 py-2" data-state={b.status}>
                <BookingRow b={b} payment={pays.data?.find((p) => p.id === b.payment_id)} />
              </div>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="settings">
          <PropertyRules key={id} p={d} />
        </TabsContent>
        <TabsContent value="payments">
          {sp.get("stay")&&<Link className="mb-4 block text-violet-brand" to="?tab=payments">← All tenants</Link>}
          <OwnerPaymentsDashboard pays={pays.data??[]} propertyId={d.id} stayId={sp.get("stay")}/>
        </TabsContent>
        <TabsContent value="bills">
          <form
            className="card-soft fin-head mb-5 grid text-sm items-end gap-4 p-5 sm:grid-cols-3"
            data-testid="add-bill-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!bill.stay_id || !bill.amount || !bill.due_date) {
                toast.error("Pick tenant, amount and due date");
                return;
              }
              addBill.mutate();
            }}
          >
            <div className="sm:col-span-3">
              <h2 className="flex items-center gap-3 text-lg font-semibold"><ChargeMark type={bill.type as Payment["type"]} compact/> New bill</h2>
              <p className="text-sm text-ink-2">Choose a tenant and the month this charge covers.</p>
            </div>
            <label className="grid gap-1 text-sm">
              Tenant
              <select
                value={bill.stay_id}
                onChange={(e) => setBill({ ...bill, stay_id: e.target.value })}
                className={input}
                data-testid="bill-tenant-select"
              >
                <option value="">Tenant…</option>
                {myTenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.student_name} · {t.room_number}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Bill type
              <select
                value={bill.type}
                onChange={(e) => setBill({ ...bill, type: e.target.value })}
                className={input}
                data-testid="bill-type-select"
              >
                {["electricity", "water", "maintenance", "mess", "other"].map((t) => (
                  <option key={t} value={t}>
                    {t[0].toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Amount (₹)
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={bill.amount}
                onChange={(e) => setBill({ ...bill, amount: e.target.value })}
                placeholder="Amount ₹"
                className={input}
                data-testid="bill-amount-input"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Billing month
              <input
                className={input}
                type="month"
                required
                value={bill.period}
                onChange={(e) => setBill({ ...bill, period: e.target.value })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Description
              <input
                className={input}
                placeholder="e.g. Meter reading, 124 units"
                maxLength={250}
                value={bill.description}
                onChange={(e) => setBill({ ...bill, description: e.target.value })}
              />
            </label>
            <label className="grid gap-1 text-sm">
              Due date
              <input
                type="date"
                value={bill.due_date}
                onChange={(e) => setBill({ ...bill, due_date: e.target.value })}
                className={input}
                data-testid="bill-due-input"
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 sm:col-span-3">
              <p className="max-w-lg text-xs text-ink-2">{d.rules?.receipt?.manual
                ? "Upload the receipt during approval or later from Bill payments."
                : "A receipt will be ready to download once payment is confirmed."}</p>
              <button disabled={addBill.isPending} className="btn-pill" data-testid="bill-add-button">
                {addBill.isPending?"Adding…":"Add bill"}
              </button>
            </div>
          </form>
          <div className="card-soft overflow-hidden">
            <Ledger title="Bill payments" pays={(pays.data ?? []).filter((x) => x.type !== "rent")} />
          </div>
        </TabsContent>
        <TabsContent value="report">
          <div className="space-y-3">
            {(comps.data ?? []).length === 0 && <Empty title="No maintenance tickets" />}
            {comps.data?.map((c) => (
              <div key={c.id} className="card-soft p-4" data-testid={`owner-complaint-${c.id}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-ink">{c.title}</p>
                    <p className="text-xs text-ink-2">
                      <TenantProfileButton target={{propertyId:c.property_id,studentId:c.student_id,name:c.student_name,avatar:myTenants.find(t=>t.student_id===c.student_id)?.resident?.avatar_url}}><Person name={c.student_name} src={myTenants.find(t=>t.student_id===c.student_id)?.resident?.avatar_url}/></TenantProfileButton>{" "}
                      · {fmtDate(c.created_at)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="chip capitalize">{c.category}</span>
                    <Pill tone={statusTone(c.priority)}>{c.priority}</Pill>
                    <Pill tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Pill>
                    {c.sla_breached && <Pill tone="red">SLA breached</Pill>}
                  </div>
                </div>
                {c.description && <p className="mt-2 text-sm text-ink-2">{c.description}</p>}
                <PhotoStrip ids={c.photo_ids} prefix={`owner-complaint-${c.id}`} />
                {c.status !== "resolved" && c.status !== "closed" && (
                  <div className="mt-3 flex gap-2">
                    {c.status === "open" && (
                      <button
                        onClick={() => upd.mutate({ id: c.id, status: "in_progress" })}
                        className="btn-soft !px-3 !py-1 !text-xs"
                        data-testid={`complaint-start-${c.id}`}
                      >
                        Start work
                      </button>
                    )}
                    <button
                      onClick={() => {
                        const n = prompt("Resolution notes");
                        if (n) upd.mutate({ id: c.id, status: "resolved", notes: n });
                      }}
                      className="btn-pill !px-3 !py-1 !text-xs"
                      data-testid={`complaint-resolve-${c.id}`}
                    >
                      Resolve
                    </button>
                  </div>
                )}
                {c.resolution_notes && <p className="mt-2 text-xs text-[#166534]">✓ {c.resolution_notes}</p>}
              </div>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="compat">
          <div className="card-soft p-5" data-testid="owner-compat-panel">
            <p className="font-bold text-ink">Roommate compatibility</p>
            <div className="mb-4 text-xs text-ink-2" data-testid="owner-compat-coverage">
              {compat.data
                ? `${compat.data.tenants_with_quiz} of ${compat.data.tenants_total} tenants took the habits quiz · answers stay private, only match % is shown`
                : compat.isError ? <button className="btn-outline" onClick={() => compat.refetch()}>Retry loading matches</button>
                : <Loading label="Loading roommate matches" layout="rows" />}
            </div>
            {compat.data && compat.data.pairs.length === 0 && (
              <Empty
                title="Not enough quiz answers yet"
                hint="Pairs appear once at least two tenants complete the quiz."
              />
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm" data-testid="owner-compat-table">
                <tbody>
                  {compat.data?.pairs.map((p, i) => (
                    <tr key={i} className="border-t border-line" data-testid={`owner-compat-row-${i}`}>
                      <td className="py-2.5 font-semibold text-ink">
                        {p.a_name} <span className="text-xs font-normal text-ink-2">· Rm {p.a_room}</span>
                      </td>
                      <td className="py-2.5 font-semibold text-ink">
                        {p.b_name} <span className="text-xs font-normal text-ink-2">· Rm {p.b_room}</span>
                      </td>
                      <td className="py-2.5">{p.same_room && <Pill tone="violet">Same room</Pill>}</td>
                      <td className="py-2.5 text-right">
                        <Pill tone={p.match >= 75 ? "green" : p.match >= 50 ? "amber" : "red"}>
                          {p.match}%
                        </Pill>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
