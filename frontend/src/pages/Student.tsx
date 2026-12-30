import { PropertyImage } from "@/components/PropertyImage";
import { studentDashboardQuery } from "@/lib/dashboardQueries";
import { stayCounts, StayUpdate, UnreadBadge, useAlerts, useHighlights } from "@/components/NotificationBell";
import { Loading } from "@/components/Loading";
import { DashboardActivity } from "@/components/DashboardActivity";
import { RentHistory } from "@/components/StayDetails";
import { StayOverview } from "@/components/StayOverview";
import { stayLength } from "@/lib/format";
import { ChargeMark, PreviousAttachment, Receipt } from "@/components/FinanceTools";
import {PayButton} from "@/components/Collections"
import {StudentActions} from "@/components/ResidentActions"
import { Link, useSearchParams } from "react-router-dom";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowRight, CalendarDays, Clock, CreditCard, Download, Eye, FileText, Heart,
  Minus, Plus, ReceiptText, Search, ShoppingBag, Sparkles, Star, Wallet as WalletIcon, Home,
} from "lucide-react";
import { apiDownload, apiGet, apiPost, errMsg } from "@/lib/api";
import type { Complaint, FoodCategory, FoodCook, FoodDish, FoodOrder, Payment, PropertyCard, Recommendation, StudentDashboard, WalletState } from "@/lib/types";
import { Empty, PageHeader, Pill, PropertyCardView, StatCard, statusTone } from "@/components/shell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FALLBACK_IMG, fmtDate, fmtDateTime, inr, roomTypeLabel } from "@/lib/format";
import { startCheckout } from "@/lib/pay";
import { queryClient, refreshRecords } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { PhotoPicker, PhotoStrip } from "@/components/photos";
import { PublicFooter, PublicHeader } from "@/components/public";
import { AuthModalLink } from "@/components/AuthModalLink";
import { useMe } from "@/lib/useMe";

const useDash = () => useQuery({ ...studentDashboardQuery, refetchInterval: 15000 });

function NoStay() {
  const bookings=useQuery({queryKey:["my-bookings"],queryFn:()=>apiGet<{status:string}[]>("/student/bookings")})
  if (bookings.isLoading) return <Loading label="Checking bookings" layout="row" className="card-soft p-5" />;
  if(bookings.data?.some(b=>b.status==="new"||b.status==="holding"||b.status==="accepted"||b.status==="invited"))return null

  return <Empty icon={<Home className="h-5 w-5" />} title="You don't have an active stay yet" hint="Find a hostel and send a booking request — once the owner approves, your stay, rent and bills appear here." action={<Link to="/explore" className="btn-pill" data-testid="no-stay-explore-button">Explore Hostels</Link>} />;
}

export function StudentHome() {
  const d = useDash();

  const s = d.data?.stay;
  return (
    <div className="student-home">
      <PageHeader title="Dashboard" subtitle="Your current stay and payment history" />
      <StudentActions/>
      {d.isLoading ? <Loading label="Loading your stay" layout="dashboard" /> : d.isError && !d.data ? <button className="btn-outline" onClick={() => d.refetch()}>Retry loading your stay</button> : !s ? <NoStay /> : (
        <DashboardActivity header={
          <section className="card-soft student-stay mb-4 flex flex-wrap items-center gap-3 p-3 sm:gap-4" data-testid="student-hero-banner">
            <PropertyImage loading="lazy" src={s.property?.images?.[0] || FALLBACK_IMG} alt="" className="size-16 rounded-lg object-cover sm:w-24" />
            <div className="min-w-0 flex-1 basis-40">
              <h2 className="font-semibold text-ink">{s.property_name}</h2>
              <p className="mt-1 text-xs leading-5 text-ink-2">Room {s.room_number} · Floor {s.floor} · {roomTypeLabel(s.room_type)} · {stayLength(s)}</p>
            </div>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Link className="btn-outline flex-1 whitespace-nowrap text-xs sm:flex-none" to="/student/stay?tab=report"><AlertTriangle size={15}/>Report an issue</Link>
              <Link className="btn-pill flex-1 whitespace-nowrap text-xs sm:flex-none" to="/student/stay">My Stay<ArrowRight size={15}/></Link>
            </div>
          </section>
        }>
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard testid="stat-monthly-rent" label="Monthly Rent" icon={<CreditCard className="h-4 w-4" />} value={inr(s.rent_amount)} />
            <StatCard testid="stat-next-due" label="Next Due Date" icon={<CalendarDays className="h-4 w-4" />} value={d.data?.next_due ? fmtDate(d.data.next_due.due_date) : "All paid"} />
            <StatCard testid="stat-days-left" label="Days Remaining" icon={<Clock className="h-4 w-4" />} value={d.data?.next_due ? `${d.data.next_due.days_remaining} Days` : "—"} />
            <StatCard testid="stat-wallet" label="Wallet Balance" icon={<WalletIcon className="h-4 w-4" />} value={inr(d.data?.wallet_balance, 2)} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            {d.data?.next_due && (
              <div className="card-soft student-due p-5" data-testid="dashboard-rent-due-card">
                <p className="text-sm font-semibold text-ink-2">Next Payment Due · {d.data.next_due.rent_month}</p>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="text-3xl font-extrabold text-ink">{inr(d.data.next_due.amount)}</p>
                  <PayButton p={d.data.next_due} testid="dashboard-pay-now-button"/>
                </div>
                <p className="mt-1 text-xs text-ink-2">Due on {fmtDate(d.data.next_due.due_date)}</p>
              </div>
            )}
            <div className="card-soft student-shortcuts p-5">
              <p className="font-bold text-ink">Quick Actions</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[["/student/stay?tab=rent", "Pay Rent", <CreditCard key="c" className="h-4 w-4" />], ["/student/stay?tab=agreement", "View Agreement", <FileText key="f" className="h-4 w-4" />], ["/student/stay?tab=report", "Report an Issue", <AlertTriangle key="a" className="h-4 w-4" />], ["/student/smart-match", "Smart Match", <Sparkles key="s" className="h-4 w-4" />]].map(([to, l, ic]) => (
                  <Link key={to as string} to={to as string} className="flex min-w-0 items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors sm:text-sm" data-testid={`quick-action-${(l as string).toLowerCase().replace(/\s+/g, "-")}`}>{ic}{l}</Link>
                ))}
              </div>
            </div>
          </div>
        </div>
        </DashboardActivity>
      )}
    </div>
  );
}

export function MyStay() {
  const [sp, setSp] = useSearchParams();
  const sign=useMutation({mutationFn:(data:{id:string;name:string})=>apiPost("/student/stays/"+data.id+"/sign",{name:data.name}),onSuccess:()=>{toast.success("Agreement signed");refreshRecords("student-dash","dashboard-activity","notifications")},onError:e=>toast.error(errMsg(e))})
  const tab = sp.get("tab") || "overview";
  const alerts = useAlerts();
  const counts = stayCounts(alerts.data);
  const show = useHighlights();
  const d = useDash();
  const pays = useQuery({ queryKey: ["student-payments"], enabled: tab==="rent" || tab==="bills" || (!!d.data && !d.data.stay), queryFn: () => apiGet<Payment[]>("/student/payments") });
  const comps = useQuery({ queryKey: ["student-complaints"], enabled: tab==="report", queryFn: () => apiGet<Complaint[]>("/student/complaints") });

  const [form, setForm] = useState<{ category: string; title: string; description: string; photo_ids: string[] }>({ category: "auto", title: "", description: "", photo_ids: [] });
  const [uploading, setUploading] = useState(false);
  const report = useMutation({
    mutationFn: () => apiPost<Complaint>("/student/complaints", form),
    onSuccess: (c) => { toast.success(`Report submitted — ${c.category} · ${c.priority} priority · SLA ${c.sla_hours}h`); setForm({ category: "auto", title: "", description: "", photo_ids: [] }); queryClient.invalidateQueries({ queryKey: ["student-complaints"] }); queryClient.invalidateQueries({queryKey:["dashboard-activity"]}); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const s = d.data?.stay;
  const paymentStatus = pays.isLoading
    ? <Loading label="Loading payments" layout="ledger" />
    : pays.isError && !pays.data
      ? <button className="btn-outline" onClick={() => pays.refetch()}>Retry loading payments</button>
      : null;
  const rents = (pays.data ?? []).filter((p) => p.type === "rent");
  const bills = (pays.data ?? []).filter((p) => p.type !== "rent");
  const nextRent = rents.filter((p) => p.status !== "paid" && p.status !== "waived" && !p.review_pending && !p.cash_request).sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  const dl = (path: string, name: string) => apiDownload(path, name).catch(() => toast.error("Download failed"));
  return (
    <div>
      <PageHeader title="My Stay" />
      {!s&&!d.isLoading&&pays.data?.some(p=>p.status==="paid"&&p.stay_id)&&<section className="card-soft mb-5 p-5"><h2 className="mb-3 font-semibold">Previous payments</h2>{pays.data.filter(p=>p.status==="paid"&&p.stay_id).map(p=><div key={p.id} className="flex flex-wrap justify-between gap-3 py-2 text-sm"><span>{p.property_name} · {p.description} · {inr(p.amount)}</span><Receipt p={p}/></div>)}</section>}
      <StudentActions/>
      {!s && d.data && <StayUpdate tab={tab}/>}
      {d.isLoading ? <Loading label="Loading your stay" layout="stay" /> : d.isError && !d.data ? <button className="btn-outline" onClick={() => d.refetch()}>Retry loading your stay</button> : !s ? <NoStay /> : (
        <Tabs value={tab} onValueChange={(v) => setSp({ tab: String(v) })}>
          <TabsList variant="line" className="mb-3 grid !h-auto w-full grid-cols-5 gap-0 p-0 sm:mb-5">
            {([
              ["overview","Overview","Overview",Home],
              ["rent","Rent Payment","Rent",CreditCard],
              ["agreement","Agreement","Agreement",FileText],
              ["bills","Bills","Bills",ReceiptText],
              ["report","Report","Report",AlertTriangle],
            ] as const).map(([v,label,short,Icon])=>(
              <TabsTrigger key={v} value={v} data-testid={"stay-tab-"+v} aria-label={show && counts[v] ? `${label}, ${counts[v]} unread` : label}
                className="h-auto min-w-0 flex-col gap-1 px-0 py-2 text-[10px] min-[360px]:text-[11px] data-active:text-blue-700 after:bg-blue-700 sm:flex-row sm:gap-2 sm:text-sm">
                <span className="relative inline-flex items-center gap-1.5"><Icon size={16}/>
                  <UnreadBadge count={counts[v] ?? 0} label={label}/></span>
                <span className="sm:hidden">{short}</span><span className="hidden sm:block">{label}</span>
              </TabsTrigger>
            ))}
          </TabsList>
          <StayUpdate tab={tab}/>
          <TabsContent value="overview">
            <StayOverview key={s.id} stay={s} payments={pays.data} onTab={tab=>setSp({tab})}/>
          </TabsContent>
          <TabsContent value="rent">
            <RentHistory stay={s}/>
            {paymentStatus}
            {nextRent && (
              <div className="grad-violet mb-5 flex flex-col gap-4 rounded-2xl p-6 text-white sm:flex-row sm:items-center sm:justify-between" data-testid="next-rent-card">
                <div><p className="text-sm text-white/75">Next Payment Due</p><p className="text-4xl font-extrabold">{inr(nextRent.amount)}</p><p className="text-sm text-white/75">Due on {fmtDate(nextRent.due_date)} {nextRent.status === "overdue" && "· OVERDUE"}</p></div>
                <PayButton p={nextRent} testid="rent-pay-now-button"/>
              </div>
            )}
            {!paymentStatus && <div className="card-soft overflow-hidden">
              <p className="p-5 pb-2 font-bold text-ink">Payment History</p>
              <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm" data-testid="rent-history-table">
                <thead><tr className="text-left text-xs text-ink-2"><th className="px-5 py-2">Date</th><th>Description</th><th>Amount</th><th>Status</th><th className="pr-5 text-right">Action</th></tr></thead>
                <tbody>{rents.map((p) => (
                  <tr key={p.id} className="border-t border-line"><td className="px-5 py-3">{fmtDate(p.paid_date || p.due_date)}</td><td><ChargeMark type={p.type}/><small className="block">{p.description}</small><PreviousAttachment p={p}/></td><td className="font-semibold">{inr(p.amount)}</td><td><Pill tone={statusTone(p.status)}>{p.review_pending?"Under review":p.cash_request?"Owner verification":p.cash_collection_requested?"Cash requested":p.status==="paid"&&p.method==="cash"?"Paid · Cash":p.status}</Pill></td>
                    <td className="pr-5 text-right">{p.status === "paid" ? <Receipt p={p}/> : p.status==="waived"?"—":<PayButton p={p}/>}</td></tr>
                ))}</tbody>
              </table></div>
            </div>}
          </TabsContent>
          <TabsContent value="agreement">
            <RentHistory stay={s}/>
            <div className="card-soft p-5" data-testid="agreement-card">
              <div className="flex flex-wrap items-center gap-4">
                <span className="flex h-14 w-12 items-center justify-center rounded-lg bg-[#FEE2E2] text-xs font-extrabold text-[#B91C1C]">PDF</span>
                <div className="flex-1"><p className="font-bold text-ink">Room Agreement</p><p className="text-xs text-ink-2">{s.agreement_signed?"Signed on "+fmtDate(s.agreement_signed):"Allocation record"}</p></div>
                <Pill tone={s.agreement_signed?"green":"amber"}>{s.agreement_signed?"Signed":"Signature pending"}</Pill>
              </div>
              <div className="mt-4 flex gap-2">
                <button onClick={() => dl(`/pdf/agreement/${s.id}`, "room-agreement.pdf")} className="btn-pill !py-2" data-testid="agreement-view-button"><Eye className="h-4 w-4" />View</button>
                <button onClick={() => dl(`/pdf/agreement/${s.id}`, "room-agreement.pdf")} className="btn-soft !py-2" data-testid="agreement-download-button"><Download className="h-4 w-4" />Download</button>
              </div>
              {!s.agreement_signed&&<form className="mt-4 flex flex-wrap gap-3" onSubmit={e=>{e.preventDefault();sign.mutate({id:s.id,name:String(new FormData(e.currentTarget).get("name"))})}}><label className="text-sm">After reviewing the PDF, type your registered name to accept the agreement<input required className="rn-field" name="name"/></label><button disabled={sign.isPending} className="btn-pill">Sign agreement</button></form>}
              <p className="mt-5 font-bold text-ink">Agreement Details</p>
              {[["Property", s.property_name],["Bed",String(s.bed||"—")], ["Room", `${s.room_number} (${roomTypeLabel(s.room_type)})`], ["Duration", `${fmtDate(s.check_in)} – ${fmtDate(s.expected_check_out)}`], ["Original rent", inr(s.original_rent??s.rent_amount)], ["Deposit", inr(s.deposit_amount)]].map(([k, v]) => (
                <div key={k} className="flex justify-between border-b border-line py-2.5 text-sm last:border-0"><span className="text-ink-2">{k}</span><span className="font-semibold text-ink">{v}</span></div>
              ))}
            </div>
          </TabsContent>
          <TabsContent value="bills">
            <div className="space-y-3" data-testid="bills-list">
              {paymentStatus ?? <p className="flex items-center gap-2 font-bold text-ink">Bills & receipts <span className="fin-tag slate">{bills.length} total</span></p>}
              {!paymentStatus && bills.length === 0 && <Empty title="No bills yet" />}
              {bills.map((b) => (
                <div key={b.id} className="card-soft rounded-lg flex flex-wrap items-center gap-4 p-4" data-testid={`bill-row-${b.id}`}>
                  <ChargeMark type={b.type} compact/>
                  <div className="min-w-[120px] flex-1"><p className="font-semibold text-ink">{b.description}</p><PreviousAttachment p={b}/><span className="mt-1 block text-xs capitalize text-ink-2">{b.type} · {b.review_pending?"Under review":b.cash_request?"Owner verification":b.cash_collection_requested?"Cash requested":b.status==="paid"&&b.method==="cash"?"Paid · Cash":b.status}</span><p className="text-xs text-ink-2">{b.period&&b.period+" · "}{b.status === "paid" ? "Paid " + fmtDate(b.paid_date) : "Due " + fmtDate(b.due_date)}</p></div>
                  <p className="font-extrabold text-ink">{inr(b.amount)}</p>
                  {b.status === "paid" ? <Receipt p={b}/> : b.status==="waived"?<span>Waived</span>:<PayButton p={b} testid={"bill-pay-"+b.id}/>}
                </div>
              ))}
            </div>
          </TabsContent>
          <TabsContent value="report">
            <div className="grid gap-5 lg:grid-cols-2">
              <form className="card-soft space-y-3 p-5" data-testid="report-form" onSubmit={(e) => { e.preventDefault(); if (uploading || report.isPending) return; if (!form.title.trim()) { toast.error("Add a short title"); return; } report.mutate(); }}>
                <div className="flex items-center gap-3 border-b border-line pb-4"><span className="fin-mark amber"><AlertTriangle size={18}/></span>
                  <div><h2 className="font-semibold text-ink">Report an issue</h2><p className="text-xs text-ink-2">{s.property_name} · Room {s.room_number}</p></div>
                </div>
                <label id="issue-type" className="block text-xs font-medium text-ink">Issue type</label>
                <Select disabled={report.isPending} value={form.category} onValueChange={(v: string) => setForm({ ...form, category: v })}>
                  <SelectTrigger aria-labelledby="issue-type" className="w-full rounded-lg" data-testid="report-category-select"><SelectValue>{(v) => ({ auto: "Auto-detect (smart)", plumbing: "Plumbing", electrical: "Electrical", cleaning: "Cleaning", furniture: "Furniture", wifi: "WiFi", security: "Security", food: "Food", other: "Other" } as Record<string, string>)[v as string]}</SelectValue></SelectTrigger>
                  <SelectContent>{["auto", "plumbing", "electrical", "cleaning", "furniture", "wifi", "security", "food", "other"].map((c) => <SelectItem key={c} value={c}>{c === "auto" ? "Auto-detect (smart)" : c[0].toUpperCase() + c.slice(1)}</SelectItem>)}</SelectContent>
                </Select>
                <label className="block text-xs font-medium" htmlFor="issue-title">Title</label>
                <input id="issue-title" disabled={report.isPending} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title (e.g. Tap leaking in bathroom)" className="w-full rounded-xl border border-line px-3 py-2.5 text-sm outline-none focus:border-violet-brand" data-testid="report-title-input" />
                <label className="block text-xs font-medium" htmlFor="issue-description">Description</label>
                <textarea id="issue-description" disabled={report.isPending} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={4} placeholder="Describe your issue..." className="w-full rounded-xl border border-line px-3 py-2.5 text-sm outline-none focus:border-violet-brand" data-testid="report-description-input" />
                <PhotoPicker key={report.data?.id} busy={uploading} onBusy={setUploading} disabled={report.isPending} value={form.photo_ids} onChange={(ids) => setForm((f) => ({ ...f, photo_ids: ids }))} />
                <button disabled={uploading || report.isPending} className="btn-pill w-full" data-testid="report-submit-button">{uploading ? "Updating photos…" : report.isPending ? "Submitting…" : "Submit Report"}</button>
              </form>
              <div className="space-y-3" data-testid="my-complaints-list">
                <p className="font-bold text-ink">My Reports</p>
                {comps.isLoading ? <Loading label="Loading reports" layout="rows" className="card-soft px-5" /> : comps.isError ? <button className="btn-outline" onClick={()=>comps.refetch()}>Retry loading reports</button> : !comps.data?.length && <Empty title="No reports yet" />}
                {comps.data?.map((c) => (
                  <div key={c.id} className="card-soft p-4" data-testid={`complaint-${c.id}`}>
                    <div className="flex items-start justify-between gap-2"><p className="min-w-0 break-words font-semibold text-ink">{c.title}</p><Pill tone={statusTone(c.status)}>{c.status.replace("_", " ")}</Pill></div>
                    <div className="mt-2 flex flex-wrap gap-1.5"><span className="chip capitalize">{c.category}</span><Pill tone={statusTone(c.priority)}>{c.priority}</Pill><span className="chip">SLA {c.sla_hours}h</span>{c.sla_breached && <Pill tone="red">SLA breached</Pill>}</div>
                    {c.description&&<p className="mt-3 whitespace-pre-wrap break-words text-sm text-ink-2">{c.description}</p>}
                    <PhotoStrip ids={c.photo_ids} prefix={`complaint-${c.id}`} />
                    {c.resolution_notes && <p className="mt-2 rounded-lg bg-[#DCFCE7]/60 p-2 text-xs text-[#166534]">✓ {c.resolution_notes}</p>}
                    <p className="mt-2 text-[11px] text-ink-2">{fmtDateTime(c.created_at)}</p>
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

export function SmartMatch() {
  const [sp] = useSearchParams();
  const propertyId = sp.get("property");
  const [f, setF] = useState({ city: "", max_budget: "6000", room_type: "any", amenities: [] as string[], floor: "" });
  const [applied, setApplied] = useState(f);
  const qs = new URLSearchParams();
  if (applied.city && !propertyId) qs.set("city", applied.city);
  if (applied.max_budget) qs.set("max_budget", applied.max_budget);
  if (applied.room_type !== "any") qs.set("room_type", applied.room_type);
  if (applied.amenities.length) qs.set("amenities", applied.amenities.join(","));
  if (applied.floor) qs.set("preferred_floor", applied.floor);
  const q = useQuery({ queryKey: ["smart", propertyId, qs.toString()], queryFn: () => apiGet<Recommendation[]>(`${propertyId ? `/smart-match/property/${propertyId}` : "/smart-match"}?${qs}`) });
  const AM = ["WiFi", "AC", "Food", "Laundry", "Gym"];
  return (
    <div>
      <PageHeader title="Smart Match" subtitle="Explainable room recommendations scored on budget, preferences, ratings and demand" />
      <form className="card-soft mb-5 grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-5" data-testid="smart-match-form" onSubmit={(e) => { e.preventDefault(); setApplied(f); }}>
        {!propertyId && <input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} placeholder="City (any)" className="rounded-xl border border-line px-3 py-2.5 text-sm outline-none focus:border-violet-brand" data-testid="smart-city-input" />}
        <input value={f.max_budget} onChange={(e) => setF({ ...f, max_budget: e.target.value.replace(/\D/g, "") })} placeholder="Max budget ₹" className="rounded-xl border border-line px-3 py-2.5 text-sm outline-none focus:border-violet-brand" data-testid="smart-budget-input" />
        <Select value={f.room_type} onValueChange={(v: string) => setF({ ...f, room_type: v })}>
          <SelectTrigger className="w-full rounded-xl" data-testid="smart-room-type-select"><SelectValue>{(v) => ({ any: "Any room type", single: "Single", double: "2 Sharing", triple: "3 Sharing" } as Record<string, string>)[v as string]}</SelectValue></SelectTrigger>
          <SelectContent>{[["any", "Any room type"], ["single", "Single"], ["double", "2 Sharing"], ["triple", "3 Sharing"]].map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
        </Select>
        <input value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value.replace(/\D/g, "") })} placeholder="Preferred floor" className="rounded-xl border border-line px-3 py-2.5 text-sm outline-none focus:border-violet-brand" data-testid="smart-floor-input" />
        <button className="btn-pill" data-testid="smart-match-submit"><Sparkles className="h-4 w-4" />Find Matches</button>
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-5">{AM.map((a) => (
          <button type="button" key={a} onClick={() => setF({ ...f, amenities: f.amenities.includes(a) ? f.amenities.filter((x) => x !== a) : [...f.amenities, a] })} data-testid={`smart-amenity-${a.toLowerCase()}`}
            className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition-colors", f.amenities.includes(a) ? "border-violet-brand bg-violet-brand text-white" : "border-line text-ink-2")}>{a}</button>
        ))}</div>
      </form>
      {q.isLoading && <Loading label="Finding room matches" layout="matches" />}
      {q.data?.length === 0 && <Empty title="No rooms match those constraints" hint="Raise your budget or relax the room type." />}
      <div className="grid gap-4 lg:grid-cols-2" data-testid="smart-results">
        {q.data?.map((r) => (
          <div key={r.room_id} className="card-soft card-hover flex flex-col gap-4 p-4 sm:flex-row" data-testid={`match-card-${r.room_id}`}>
            <PropertyImage loading="lazy" src={r.property_image || FALLBACK_IMG} alt="" className="h-36 w-full rounded-xl object-cover sm:h-auto sm:w-36" />
            <div className="flex-1">
              <div className="flex items-start justify-between gap-2"><div><p className="font-bold text-ink">{r.property_name}</p><p className="text-xs text-ink-2">{r.property_city} · {r.room_type==="custom"?r.label:roomTypeLabel(r.room_type)}</p></div>
                <span className="shrink-0 rounded-full bg-violet-brand px-3 py-1 text-sm font-extrabold text-white" data-testid={`match-pct-${r.room_id}`}>{r.match_percentage}%</span></div>
              <p className="mt-1 text-lg font-extrabold text-violet-brand">{inr(r.rent_amount)}<span className="text-xs font-medium text-ink-2">/month · {r.beds_left} left · Deposit {inr(r.deposit_amount)}</span></p>
              <ul className="mt-2 space-y-1">{r.reasoning.map((x) => <li key={x} className="flex gap-1.5 text-xs text-ink-2"><Star className="mt-0.5 h-3 w-3 shrink-0 fill-violet-brand text-violet-brand" />{x}</li>)}</ul>
              <div className="mt-3 flex gap-2"><Link to={`/property/${r.property_id}`} className="btn-soft !py-1.5 !text-xs">Review rules & book</Link></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FoodPage({ browseOnly = false }: { browseOnly?: boolean }) {
  const [cat, setCat] = useState("all");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  const [view, setView] = useState<"browse" | "orders">("browse");
  const { data: currentUser } = useMe();
  const canOrder = currentUser?.profile.role === "student";
  const cats = useQuery({ queryKey: ["food-cats"], queryFn: () => apiGet<FoodCategory[]>("/food/categories") });
  const cooks = useQuery({ queryKey: ["food-cooks"], queryFn: () => apiGet<FoodCook[]>("/food/cooks") });
  const menu = useQuery({ queryKey: ["food-menu", cat], queryFn: () => apiGet<FoodDish[]>(`/food/menu?category=${cat}`) });
  const orders = useQuery({ queryKey: ["food-orders"], queryFn: () => apiGet<FoodOrder[]>("/food/orders"), enabled: canOrder });
  const wallet = useQuery({ queryKey: ["wallet"], queryFn: () => apiGet<WalletState>("/wallet"), enabled: canOrder });
  const dishes = (menu.data ?? []).filter((d) => !search || d.name.toLowerCase().includes(search.toLowerCase()));
  const all = menu.data ?? [];
  const cartItems = Object.entries(cart).map(([id, qty]) => ({ d: all.find((x) => x.id === id), qty })).filter((x) => x.d);
  const cookId = cartItems[0]?.d?.cook_id;
  const total = cartItems.reduce((s, x) => s + (x.d?.price ?? 0) * x.qty, 0);
  const add = (d: FoodDish, n: number) => {
    if (n > 0 && cookId && d.cook_id !== cookId) { toast.info("Your cart has items from another cook — order one kitchen at a time"); return; }
    setCart((c) => { const v = (c[d.id] ?? 0) + n; const nx = { ...c }; if (v <= 0) delete nx[d.id]; else nx[d.id] = v; return nx; });
  };
  const place = useMutation({
    mutationFn: () => apiPost<FoodOrder>("/food/orders", { cook_id: cookId, items: cartItems.map((x) => ({ dish_id: x.d!.id, qty: x.qty })) }),
    onSuccess: () => { toast.success("Order placed! Paid from wallet."); setCart({}); queryClient.invalidateQueries({ queryKey: ["food-orders"] }); queryClient.invalidateQueries({ queryKey: ["wallet"] }); setView("orders"); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <>
      {browseOnly && <PublicHeader />}
      <div className={browseOnly ? "app-page-background min-h-screen bg-lav" : ""}>
      {browseOnly && <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6 lg:px-8"><PageHeader title="Home Food Delivery" subtitle="Browse home-cooked meals from local cooks. Sign in as a student when you are ready to order." /></div>}
      <div className={browseOnly ? "mx-auto max-w-7xl px-4 pb-10 sm:px-6 lg:px-8" : ""}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        {canOrder && <div className="flex rounded-full bg-white p-1 shadow-sm">{(["browse", "orders"] as const).map((v) => <button key={v} onClick={() => setView(v)} data-testid={`food-view-${v}`} className={cn("rounded-full px-4 py-1.5 text-sm font-semibold capitalize", view === v ? "bg-violet-brand text-white" : "text-ink-2")}>{v === "browse" ? "Browse" : "My Orders"}</button>)}</div>}
        <label className="order-last flex min-w-0 basis-full items-center gap-2 rounded-full border border-line bg-white px-4 py-2 sm:order-none sm:flex-1"><Search className="h-4 w-4 text-ink-2" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search cuisines, dishes..." className="w-full bg-transparent text-sm outline-none" data-testid="food-search-input" /></label>
        {canOrder && <span className="text-sm font-semibold text-ink-2" data-testid="food-wallet-balance">Wallet: <b className="text-violet-brand">{wallet.data ? inr(wallet.data.balance, 2) : "—"}</b></span>}
      </div>
      {view === "orders" ? (
        <div className="space-y-3" data-testid="food-orders-list">{orders.isLoading ? <Loading label="Loading orders" layout="rows" className="card-soft px-5" /> : orders.data?.length === 0 && <Empty title="No orders yet" />}{orders.data?.map((o) => (
          <div key={o.id} className="card-soft flex flex-wrap items-center gap-3 p-4"><ShoppingBag className="h-5 w-5 text-violet-brand" /><div className="flex-1"><p className="font-bold text-ink">{o.cook_name}</p><p className="text-xs text-ink-2">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")} · {fmtDateTime(o.created_at)}</p></div><p className="font-extrabold">{inr(o.total)}</p><Pill tone={statusTone(o.status)}>{o.status.replace(/_/g, " ")}</Pill></div>
        ))}</div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
          <div className="min-w-0 space-y-6">
            <div className="grad-violet rounded-2xl p-6 text-white"><h2 className="text-2xl font-extrabold">Delicious Home-Cooked Meals, Delivered to You</h2><p className="mt-1 text-sm text-white/75">Order from trusted home cooks near your hostel. Pay instantly from your wallet.</p></div>
            <div><p className="font-bold text-ink">Popular Categories</p>
              <div className="mt-3 flex gap-3 overflow-x-auto pb-1">{cats.isLoading ? <Loading label="Loading food categories" layout="categories" /> : [{ id: "all", label: "All", emoji: "🍽️" }, ...(cats.data ?? [])].map((c) => (
                <button key={c.id} onClick={() => setCat(c.id)} data-testid={`food-category-${c.id}`} className={cn("flex w-20 shrink-0 flex-col items-center rounded-2xl border p-3 text-xs font-semibold transition-colors", cat === c.id ? "border-violet-brand bg-lav-3 text-violet-brand" : "border-line bg-white text-ink-2")}><span className="text-2xl">{c.emoji}</span>{c.label}</button>
              ))}</div></div>
            <div><p className="font-bold text-ink">Top Home Cooks</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">{cooks.isLoading ? <Loading label="Loading home cooks" layout="cooks" className="col-span-full" /> : cooks.data?.map((c) => (
                <div key={c.id} className="card-soft flex items-center gap-3 p-3" data-testid={`cook-card-${c.id}`}><img src={c.avatar_url} alt="" className="h-12 w-12 rounded-full object-cover" /><div className="min-w-0"><p className="truncate text-sm font-bold text-ink">{c.name}</p><p className="text-xs text-ink-2">⭐ {c.rating} ({c.orders_count}) · {c.delivery_time_mins} min</p><p className="text-[11px] font-semibold text-[#16A34A]">Free delivery</p></div></div>
              ))}</div></div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" data-testid="food-menu-grid">{menu.isLoading && <Loading label="Loading menu" layout="menu" className="col-span-full" />}{dishes.map((d) => (
              <div key={d.id} className="card-soft overflow-hidden" data-testid={`dish-card-${d.id}`}>
                <img src={d.image_url} alt={d.name} className="h-32 w-full object-cover" loading="lazy" />
                <div className="p-3"><div className="flex items-start justify-between gap-2"><p className="text-sm font-bold text-ink">{d.name}</p><span className={cn("mt-1 h-3 w-3 shrink-0 rounded-sm border-2", d.veg ? "border-[#16A34A]" : "border-[#DC2626]")} /></div><p className="text-xs text-ink-2">{d.cook_name}</p>
                  <div className="mt-2 flex items-center justify-between"><p className="font-extrabold text-violet-brand">{inr(d.price)}</p>
                    {cart[d.id] ? <div className="flex items-center gap-2"><button onClick={() => add(d, -1)} className="rounded-full bg-lav-2 p-1" data-testid={`dish-minus-${d.id}`}><Minus className="h-3 w-3" /></button><span className="text-sm font-bold">{cart[d.id]}</span><button onClick={() => add(d, 1)} className="rounded-full bg-violet-brand p-1 text-white" data-testid={`dish-plus-${d.id}`}><Plus className="h-3 w-3" /></button></div>
                      : <button onClick={() => add(d, 1)} className="btn-soft !px-3 !py-1 !text-xs" data-testid={`dish-add-${d.id}`}>Add</button>}</div></div>
              </div>
            ))}</div>
          </div>
          <aside className="card-soft h-fit p-5 lg:sticky lg:top-24" data-testid="food-cart">
            <p className="font-bold text-ink">Your Cart</p>
            {cartItems.length === 0 ? <p className="mt-2 text-sm text-ink-2">Add dishes to start an order.</p> : (
              <>{cartItems.map((x) => <div key={x.d!.id} className="mt-2 flex justify-between text-sm"><span>{x.qty}× {x.d!.name}</span><span className="font-semibold">{inr(x.d!.price * x.qty)}</span></div>)}
                <div className="mt-3 flex justify-between border-t border-line pt-3 font-extrabold"><span>Total</span><span data-testid="cart-total">{inr(total)}</span></div>
                {canOrder ? <>
                  <button onClick={() => place.mutate()} disabled={place.isPending} className="btn-pill mt-4 w-full" data-testid="place-order-button">{place.isPending ? "Placing…" : "Pay from Wallet & Order"}</button>
                  {wallet.data && wallet.data.balance < total && <Link to="/student/wallet" className="mt-2 block text-center text-xs font-semibold text-violet-brand">Low balance — add money →</Link>}
                </> : !currentUser ? <AuthModalLink to="/login" className="btn-pill mt-4 w-full">Sign in to place your order</AuthModalLink> : <p className="mt-4 text-center text-xs text-ink-2">Ordering is available to student accounts.</p>}</>
            )}
          </aside>
        </div>
      )}
      </div>
      </div>
      {browseOnly && <PublicFooter />}
    </>
  );
}

export function WalletPage() {
  const w = useQuery({ queryKey: ["wallet"], queryFn: () => apiGet<WalletState>("/wallet") });
  const [pkg, setPkg] = useState("topup_1000");
  const top = useMutation({
    mutationFn: () => startCheckout({ wallet_package: pkg }),
    onSuccess: (r) => { if (r === "paid") { toast.success("Money added to wallet"); queryClient.invalidateQueries({ queryKey: ["wallet"] }); } },
    onError: (e) => toast.error(errMsg(e, "Top-up failed")),
  });
  if (!w.data) return (
    <div>
      <PageHeader title="My Wallet" />
      {w.isError ? <button className="btn-outline" onClick={() => w.refetch()}>Retry loading wallet</button>
        : <Loading label="Loading wallet" layout="wallet" />}
    </div>
  );
  return (
    <div>
      <PageHeader title="My Wallet" />
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <div className="grad-violet rounded-2xl p-6 text-white" data-testid="wallet-balance-card">
          <p className="text-sm text-white/75">Wallet Balance</p>
          <p className="text-4xl font-extrabold" data-testid="wallet-balance">{inr(w.data?.balance, 2)}</p>
          <p className="text-xs text-white/75">Available Balance</p>
          <div className="mt-5 flex flex-wrap gap-2">{[["topup_500", "₹500"], ["topup_1000", "₹1,000"], ["topup_2000", "₹2,000"], ["topup_5000", "₹5,000"]].map(([k, l]) => (
            <button key={k} onClick={() => setPkg(k)} data-testid={`wallet-package-${k}`} className={cn("rounded-full border px-3 py-1 text-xs font-semibold transition-colors", pkg === k ? "border-white bg-white text-violet-deep" : "border-white/40 text-white")}>{l}</button>
          ))}</div>
          <div className="mt-4 flex gap-2"><button onClick={() => top.mutate()} disabled={top.isPending} className="rounded-full bg-white px-5 py-2 text-sm font-bold text-violet-deep" data-testid="wallet-add-money-button"><Plus className="mr-1 inline h-4 w-4" />{top.isPending ? "Opening…" : "Add Money"}</button>
            <button onClick={() => toast.info("Withdrawals are processed by the owner/admin against your deposit at check-out")} className="rounded-full border border-white/50 px-5 py-2 text-sm font-semibold" data-testid="wallet-withdraw-button">Withdraw</button></div>
        </div>
        <div className="card-soft p-5" data-testid="wallet-summary">
          <p className="font-bold text-ink">Wallet Summary</p>
          {[["Total Added", w.data?.total_added], ["Total Spent", w.data?.total_spent], ["This Month", w.data?.spent_this_month]].map(([k, v]) => <div key={k as string} className="flex justify-between border-b border-line py-3 text-sm last:border-0"><span className="text-ink-2">{k}</span><span className="font-bold">{inr(v as number)}</span></div>)}
        </div>
      </div>
      <div className="card-soft mt-5 p-5" data-testid="wallet-transactions">
        <p className="font-bold text-ink">Recent Transactions</p>
        {(w.data?.transactions ?? []).length === 0 && <p className="mt-2 text-sm text-ink-2">No transactions yet.</p>}
        {w.data?.transactions.map((t) => (
          <div key={t.id} className="flex items-center gap-3 border-b border-line py-3 last:border-0">
            <span className={cn("flex h-9 w-9 items-center justify-center rounded-xl", t.type === "credit" ? "bg-[#DCFCE7] text-[#15803D]" : "bg-lav-3 text-violet-brand")}>{t.type === "credit" ? <Plus className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}</span>
            <div className="flex-1"><p className="text-sm font-semibold text-ink">{t.description}</p><p className="text-xs text-ink-2">{fmtDate(t.created_at)}</p></div>
            <p className={cn("text-sm font-bold", t.type === "credit" ? "text-[#16A34A]" : "text-[#DC2626]")}>{t.type === "credit" ? "+" : "−"} {inr(t.amount)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function WishlistPage() {
  const q = useQuery({ queryKey: ["wishlist"], queryFn: () => apiGet<PropertyCard[]>("/wishlist") });
  const toggle = useMutation({ mutationFn: (id: string) => apiPost(`/wishlist/${id}`), onSuccess: () => { toast.success("Removed from wishlist"); queryClient.invalidateQueries({ queryKey: ["wishlist"] }); queryClient.invalidateQueries({ queryKey: ["wishlist-ids"] }); } });
  return (
    <div>
      <PageHeader title="My Wishlist" subtitle={q.data ? `${q.data.length} saved properties` : undefined} />
      {q.isLoading && <Loading label="Loading wishlist" layout="properties" />}
      {q.isError && <button className="btn-outline" onClick={() => q.refetch()}>Retry loading wishlist</button>}
      {q.data?.length === 0 && <Empty icon={<Heart className="h-5 w-5" />} title="No saved properties" hint="Tap the heart on any hostel to save it here." action={<Link to="/explore" className="btn-pill">Explore Hostels</Link>} />}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{q.data?.map((p) => <PropertyCardView key={p.id} p={p} wished onWish={(id) => toggle.mutate(id)} />)}</div>
    </div>
  );
}
