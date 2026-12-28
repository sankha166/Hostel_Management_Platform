import { Loading } from "@/components/Loading";
import { IncreaseButton, RentHistory } from "./StayDetails";
import { ChatLink, StudentSubmission } from "./Allocation";
import { stayLength } from "@/lib/format";
import { CollectCash } from "./CashCollection";
import { ChargeMark, Receipt, PreviousAttachment, MethodMark, ReviewDialog } from "./FinanceTools";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownToLine, BedDouble, CalendarDays, CreditCard, FileText, History, Mail, Phone, ShieldCheck, UserRound, Wallet, X } from "lucide-react";
import type { Booking, Complaint, Payment, Stay } from "@/lib/types";
import { apiDownload, apiGet, apiPatch, apiPost, errMsg } from "@/lib/api";
import { fmtDate, inr, initials } from "@/lib/format";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { useAction, due } from "./PropertyPanels";

export const paymentStatus = (p: Payment) => p.review_pending ? "Under review" : p.cash_request ? "Awaiting confirmation" : p.cash_collection_requested ? "Cash requested" : p.status[0].toUpperCase() + p.status.slice(1);
export function paymentMethod(p:Payment){
  const method = p.review_pending?p.review_method:p.cash_request||p.cash_collection_requested?"cash":p.method;
  const labels:Record<string,string>={stripe:"Online checkout",cash:"Cash",wallet:"Wallet",demo:"Demo",upi:"UPI",bank:"Bank transfer",qr:"QR transfer"};
  return method?(labels[method]??method):"—";
}
export function PaymentBadge({ payment }: { payment: Payment }) {
  const status = paymentStatus(payment);
  const tone = status === "Paid" ? "bg-emerald-100 text-emerald-800" : status === "Overdue" ? "bg-rose-100 text-rose-800" : status === "Waived" ? "bg-slate-100 text-slate-700" : status === "Pending" ? "bg-amber-100 text-amber-900" : "bg-blue-100 text-blue-800";
  return <span className={"inline-flex whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium "+tone}>{status}</span>;
}
export function exportPayments(pays: Payment[], filename = "payment-ledger.csv") {
  const rows = [["Tenant","Property","Description","Period","Amount INR","Due date","Paid date","Status","Method","Reference"], ...pays.map(p => [p.student_name,p.property_name,p.description,p.period,p.amount,p.due_date,p.paid_date,paymentStatus(p),paymentMethod(p),p.transaction_id||p.review_reference])];
  const content = rows.map(row => row.map(v => '"'+String(v ?? "").replace(/^([=+@\-\s])/, "'$1").replaceAll('"','""')+'"').join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF"+content],{type:"text/csv;charset=utf-8"}));
  const link = document.createElement("a"); link.href=url; link.download=filename; document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
}

type Resident = NonNullable<Stay["resident"]> & {
  guardian_relation?: string; blood_group?: string;
  alternate_name?: string; alternate_relation?: string; alternate_phone?: string;
};
type Snapshot = { resident: Resident; property_name: string; stays: Stay[]; bookings: Booking[]; payments: Payment[]; reports: Complaint[] };
type Target = { propertyId: string; studentId: string; name: string; avatar?: string; stayId?: string };
const tabs = ["Overview & allocation","Payment history","Documents","Activity log"] as const;
const unavailable = "Not provided";
function Data({label,value}: {label:string;value:ReactNode}) { return <div className="min-w-0"><dt className="text-xs text-ink-2">{label}</dt><dd className="mt-1 break-words font-medium text-ink">{value || unavailable}</dd></div>; }
function Panel({ title, icon, children }: {title:string;icon:ReactNode;children:ReactNode}) {
  return <section className="fin-analysis rounded-lg border border-line bg-card p-4 sm:p-5"><h3 className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink"><span className="text-violet-brand">{icon}</span>{title}</h3>{children}</section>;
}
function ProfilePaymentActions({p}: {p:Payment}) {
  const [open,setOpen]=useState(false);
  return <div className="flex flex-wrap items-center gap-3">
    {(p.review_pending||p.status==="paid")&&<>
      <button className="fin-link" onClick={()=>setOpen(true)}>{p.review_pending?"Review & sign":"Details"}</button>
      {open&&<ReviewDialog key={p.review_id} p={p} close={()=>setOpen(false)}/>}
    </>}
    <CollectCash payments={[p]}/>
    {p.status==="paid"&&<Receipt p={p} owner/>}
  </div>;
}

function HistoryTable({ pays }: {pays:Payment[]}) {
  return <div className="overflow-x-auto">
    <table className="rn-table min-w-[680px] text-xs">
      <thead className="bg-lav-3"><tr>{["Description","Date","Amount","Method","Status","Actions"].map(k=>
        <th key={k} scope="col">{k}</th>)}</tr></thead>
      <tbody>{pays.map(p=><tr key={p.id}>
        <td><ChargeMark type={p.type}/><span className="block text-xs">{p.description}</span>
          <small className="block text-ink-2">{p.period}</small><PreviousAttachment p={p}/></td>
        <td>{fmtDate(p.paid_date||p.due_date)}</td>
        <td className="whitespace-nowrap font-medium">{inr(p.amount)}</td>
        <td><MethodMark method={p.review_pending?p.review_method:p.cash_request||p.cash_collection_requested?"cash":p.method}/></td>
        <td><PaymentBadge payment={p}/></td>
        <td><ProfilePaymentActions p={p}/></td>
      </tr>)}</tbody>
    </table>
    {!pays.length&&<p className="p-5 text-center text-sm text-ink-2">No payment records yet.</p>}
  </div>;
}
export function TenantProfileDialog({ target, onClose, initialTab=0 }: {target:Target;onClose:()=>void;initialTab?:number}) {
  const [tab,setTab]=useState(initialTab);
  const [stayId,setStayId]=useState(target.stayId);
  const q=useQuery({queryKey:["tenant-profile",target.propertyId,target.studentId],queryFn:()=>apiGet<Snapshot>(`/owner/properties/${encodeURIComponent(target.propertyId)}/tenant-profile/${encodeURIComponent(target.studentId)}`)});
  const action=useAction();
  const x=q.data, r=x?.resident, s=x?.stays.find(v=>v.id===stayId) ?? x?.stays.find(v=>v.status!=="checked_out") ?? x?.stays[0];
  const application=x?.bookings.find(b=>b.status==="holding")??x?.bookings.find(b=>b.stay_id===s?.id&&b.status==="approved")
  const month=new Date().toLocaleDateString("en-US",{month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
  const pays=x?.payments ?? [], stayPays=s?pays.filter(p=>p.stay_id===s.id):pays;
  const rent=stayPays.find(p=>p.type==="rent"&&p.rent_month===month&&p.status!=="waived");
  const paid=stayPays.filter(p=>p.status==="paid").reduce((n,p)=>n+p.amount,0), outstanding=stayPays.filter(due).reduce((n,p)=>n+p.amount,0);
  const activity=[...(x?.bookings??[]).map(b=>({id:"b"+b.id,date:b.decided_at||b.created_at,text:(b.source==="owner"?"Invitation":"Booking")+" · "+b.status.replaceAll("_"," "),detail:b.room_number?"Room "+b.room_number:b.message})), ...(x?.stays??[]).map(t=>({id:"s"+t.id,date:t.check_in||t.created_at,text:"Stay allocated",detail:"Room "+t.room_number+(t.bed?" · Bed "+t.bed:"")})),...pays.filter(p=>p.status==="paid").map(p=>({id:"p"+p.id,date:p.paid_date,text:p.description+" · Paid",detail:inr(p.amount)})),...(x?.reports??[]).map(c=>({id:"c"+c.id,date:c.updated_at||c.created_at,text:c.title,detail:c.status.replaceAll("_"," ")}))].sort((a,b)=>(b.date??"").localeCompare(a.date??""));
  function agreement() { if(s) apiDownload("/pdf/agreement/"+s.id,`agreement-${s.id.slice(0,8)}.pdf`).catch(e=>toast.error(errMsg(e,"Download failed"))); }
  const name=r?.full_name||target.name;
  const status=s?s.status==="active"?"Active tenant":s.status==="notice_given"?"Notice given":"Checked out":x?.bookings[0]?.status?x.bookings[0].status.replaceAll("_"," "):"No active stay";
  return <Dialog open onOpenChange={open=>!open&&onClose()}>
    <DialogContent showCloseButton={false} className="!flex !max-h-[92dvh] !max-w-[min(96vw,1160px)] flex-col !gap-0 overflow-hidden !p-0">
      <header className="fin-head shrink-0 border-b border-line bg-white px-4 py-5 sm:px-7">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <span className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-full bg-[#18395f] text-lg font-semibold text-white sm:size-16">{initials(name)}{(r?.avatar_url||target.avatar)&&<img src={r?.avatar_url||target.avatar} alt="" referrerPolicy="no-referrer" onError={e=>e.currentTarget.hidden=true} className="absolute inset-0 size-full object-cover"/>}</span>
            <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><DialogTitle className="break-words text-xl font-semibold text-ink sm:text-2xl">{name}</DialogTitle>{x&&<span className={"rounded-full px-2.5 py-1 text-xs font-medium capitalize "+(s?.status==="active"?"bg-emerald-100 text-emerald-800":"bg-lav-3 text-ink-2")}>{status}</span>}</div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2 sm:text-sm">{r?.email&&<span className="inline-flex items-center gap-1 break-all"><Mail size={14}/>{r.email}</span>}{r?.phone&&<span className="inline-flex items-center gap-1"><Phone size={14}/>{r.phone}</span>}{x?.property_name&&<span>{x.property_name}</span>}</div>
            </div>
          </div>
          <button type="button" aria-label="Close tenant profile" onClick={onClose} className="rounded-lg p-2 text-ink-2 hover:bg-lav-3"><X size={20}/></button>
        </div>
        {s&&<div className="mt-4 flex flex-wrap items-center gap-2 sm:justify-end">
          {x&&x.stays.length>1&&<select aria-label="Stay" className="rn-field !w-auto" value={s.id} onChange={e=>setStayId(e.target.value)}>{x.stays.map(t=><option key={t.id} value={t.id}>Room {t.room_number} · {fmtDate(t.check_in)}</option>)}</select>}
          <ChatLink id={s.conversation_id}/>
          <IncreaseButton stay={s} key={s.id}/>
          <CollectCash payments={stayPays}/>
          <button onClick={agreement} className="btn-outline !py-2 text-xs"><ArrowDownToLine size={15}/> Agreement PDF</button>
          {s.status!=="checked_out"&&<button disabled={action.isPending||outstanding>0} title={outstanding>0?"Settle pending charges before checkout":undefined} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700 disabled:opacity-50" onClick={()=>confirm("Check out "+name+" and release the bed?")&&action.mutate({run:()=>apiPost("/owner/stays/"+s.id+"/checkout"),message:"Tenant checked out"})}>Check out tenant</button>}
        </div>}
      </header>
      <nav className="flex shrink-0 gap-4 overflow-x-auto border-b border-line bg-white px-4 sm:px-7" aria-label="Tenant sections">{tabs.map((t,i)=><button key={t} aria-pressed={i===tab} onClick={()=>setTab(i)} className={"shrink-0 border-b-2 px-1 py-3 text-sm font-medium "+(i===tab?"border-[#1765c0] text-[#1765c0]":"border-transparent text-ink-2 hover:text-ink")}>{t}</button>)}</nav>
      <div className="min-h-0 flex-1 overflow-y-auto bg-lav p-4 sm:p-6">
        {q.isLoading?<Loading label="Loading tenant profile" layout="profile" className="p-5" />:q.isError?<div className="rounded-lg border border-line bg-card p-5"><p>Could not load this tenant profile.</p><button className="btn-outline mt-3" onClick={()=>q.refetch()}>Retry</button></div>:x&&<>
          {tab===0&&<div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2.5fr)]">
            <div className="space-y-4"><Panel title="Personal information" icon={<UserRound size={18}/>}><dl className="grid gap-3"><Data label="Email" value={r?.email}/><Data label="Phone" value={r?.phone}/><Data label="College" value={r?.college}/><Data label="Course" value={r?.course}/><Data label="City" value={r?.city}/><Data label="Guardian" value={[r?.guardian_name,r?.guardian_relation,r?.guardian_phone].filter(Boolean).join(" · ")}/>
            {r?.alternate_name&&<Data label="Second guardian" value={[r.alternate_name,r.alternate_relation,r.alternate_phone].filter(Boolean).join(" · ")}/>}
            {r?.blood_group&&<Data label="Blood group (self-reported)" value={r.blood_group}/>}</dl></Panel><Panel title="Recent activity" icon={<History size={18}/>}><div className="space-y-4">{activity.slice(0,4).map(a=><div key={a.id} className="border-l-2 border-blue-200 pl-3"><p className="text-xs text-ink-2">{fmtDate(a.date)}</p><p className="mt-1 font-medium">{a.text}</p><p className="text-xs text-ink-2">{a.detail}</p></div>)}{!activity.length&&<p className="text-ink-2">No activity yet.</p>}</div><button onClick={()=>setTab(3)} className="mt-4 text-xs font-medium text-violet-brand">View activity log →</button></Panel></div>
            <div className="min-w-0 space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                <Panel title="Room allocation" icon={<BedDouble size={18}/>}>{s?<><p className="text-lg font-semibold">Room {s.room_number||"—"}{s.bed?" · Bed "+s.bed:""}</p><p className="mt-1 text-xs capitalize text-ink-2">{s.room_type} · Floor {s.floor}</p><dl className="mt-4 space-y-3 border-t border-line pt-3"><Data label="Move-in" value={fmtDate(s.check_in)}/><Data label="Length of stay" value={stayLength(s)}/><Data label="Expected checkout" value={s.expected_check_out?fmtDate(s.expected_check_out):"Not scheduled"}/></dl></>:<p className="text-ink-2">No stay allocated yet.</p>}</Panel>
                <Panel title="Monthly rent" icon={<Wallet size={18}/>}>{s?<><p className="text-lg font-semibold">{inr(s.rent_amount)}<span className="text-xs font-normal text-ink-2"> / month</span></p><dl className="mt-4 space-y-3"><Data label="Security deposit" value={inr(s.deposit_amount)}/><Data label="Agreement" value={s.agreement_signed?"Signed "+fmtDate(s.agreement_signed):"Signature pending"}/></dl></>:<p className="text-ink-2">No monthly rent assigned.</p>}</Panel>
                <Panel title="Current rent status" icon={<CalendarDays size={18}/>}><p className="text-xs text-ink-2">{month}</p>{rent?<><p className="my-2 text-lg font-semibold">{inr(rent.amount)}</p><PaymentBadge payment={rent}/><p className="mt-2 text-xs text-ink-2">{rent.status==="paid"?"Paid "+fmtDate(rent.paid_date):"Due "+fmtDate(rent.due_date)}</p><div className="mt-3"><ProfilePaymentActions p={rent}/></div></>:<p className="mt-2 text-ink-2">Not billed</p>}</Panel>
              </div>
              {s&&<RentHistory stay={s}/>}
              <Panel title="Recent payments & charges" icon={<CreditCard size={18}/>}><HistoryTable pays={stayPays.slice(0,5)}/><button onClick={()=>setTab(1)} className="mt-3 font-medium text-violet-brand">View payment history →</button></Panel>
              {x.reports.length>0&&<Panel title="Maintenance reports" icon={<FileText size={18}/>}>{x.reports.map(c=><div key={c.id} className="border-b border-line py-3 last:border-0"><p className="font-medium">{c.title} · <span className="capitalize text-ink-2">{c.status.replaceAll("_"," ")}</span></p><p className="mt-1 text-xs text-ink-2">{c.description}</p>{["open","in_progress"].includes(c.status)&&<button disabled={action.isPending} className="btn-soft mt-2" onClick={()=>{const notes=prompt("How was this resolved?");if(notes?.trim())action.mutate({run:()=>apiPatch("/owner/complaints/"+c.id,{status:"resolved",resolution_notes:notes}),message:"Issue resolved"});}}>Mark solved</button>}</div>)}</Panel>}
            </div>
          </div>}
          {tab===1&&<Panel title="Payment history · this property" icon={<CreditCard size={18}/>}><div className="mb-4 flex justify-end"><button className="btn-outline !py-2" onClick={()=>exportPayments(pays,"tenant-payments.csv")}><ArrowDownToLine size={15}/> Export CSV</button></div><HistoryTable pays={pays}/></Panel>}
          {tab===2&&<Panel title="Stay documents" icon={<ShieldCheck size={18}/>}><div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-4"><div><p className="font-medium">Rental agreement</p><p className="mt-1 text-xs text-ink-2">{s?s.agreement_signed?"Signed "+fmtDate(s.agreement_signed):"Signature pending":"No stay allocated"}</p></div>{s&&<button className="btn-outline" onClick={agreement}>Download PDF</button>}</div>{application?.submitted&&(application.status==="holding"||s?.status!=="checked_out")?<div className="mt-4"><StudentSubmission bid={application.id}/></div>:<p className="mt-4 text-xs text-ink-2">No admission documents shared for this stay.</p>}</Panel>}
          {tab===3&&<Panel title="Activity log" icon={<History size={18}/>}><div className="space-y-4">{activity.map(a=><div key={a.id} className="border-l-2 border-blue-200 pl-4"><p className="text-xs text-ink-2">{fmtDate(a.date)}</p><p className="mt-1 font-medium">{a.text}</p><p className="text-xs text-ink-2">{a.detail}</p></div>)}{!activity.length&&<p className="text-ink-2">No recorded activity.</p>}</div></Panel>}
        </>}
      </div>
      {x&&<footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-line bg-white px-4 py-3 sm:px-7"><div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-ink-2"><span>Collected <strong className="ml-1 text-sm text-ink">{inr(paid)}</strong></span><span>Outstanding <strong className="ml-1 text-sm text-ink">{inr(outstanding)}</strong></span></div><button className="btn-pill !py-2" onClick={()=>setTab(1)}>View all payments ({pays.length}) →</button></footer>}
    </DialogContent>
  </Dialog>;
}
export function TenantProfileButton({target,children,className,initialTab}: {target:Target;children:ReactNode;className?:string;initialTab?:number}) {
  const [open,setOpen]=useState(false);
  if(!target.studentId||!target.propertyId)return <>{children}</>;
  return <><button type="button" className={className??"text-left text-violet-brand hover:underline"} onClick={e=>{e.stopPropagation();setOpen(true);}}>{children}</button>{open&&<TenantProfileDialog target={target} onClose={()=>setOpen(false)} initialTab={initialTab}/>}</>;
}
