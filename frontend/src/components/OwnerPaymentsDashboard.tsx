import { Loading } from "@/components/Loading";
import { CollectionMark, bankName } from "./CollectionMark";
import { FileCheck2, ChartNoAxesCombined } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownToLine, ArrowRight, Banknote, Building2, Check, Clock3, CreditCard, Eye, EyeOff, Info, Landmark, LockKeyhole, Plus, QrCode, Smartphone, Trash2, Zap } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { useAction, due } from "./PropertyPanels";
import { Ledger } from "./ResidentActions";
import { exportPayments } from "./TenantProfile";
import type { OwnerProperty, Payment } from "@/lib/types";
import { inr } from "@/lib/format";

type Account = {id:string;kind:"bank"|"upi"|"qr";label:string;holder?:string;number?:string;ifsc?:string;upi?:string;qr?:string;account_type?:"savings"|"current";primary?:boolean};
type Bank = {bank:string;branch:string;address:string};
const methodIcons = {bank:Landmark,upi:Smartphone,qr:QrCode};
const accountLabel=(a:Account)=>a.kind==="bank"?(bankName(a.ifsc)||a.label)+" · •••• "+(a.number?.slice(-4)||""):a.label;
const dateKey=(p:Payment)=>(p.status==="paid"?p.paid_date||p.due_date:p.due_date)?.slice(0,10)||"";
function Field({label,hint,children}: {label:string;hint?:string;children:ReactNode}) {return <label className="block text-sm font-medium text-ink">{label}<div className="mt-1.5">{children}</div>{hint&&<span className="mt-1 block text-xs font-normal text-ink-2">{hint}</span>}</label>;}

function AccountModal({propertyId,close}: {propertyId:string;close:()=>void}) {
  const [kind,setKind]=useState<Account["kind"]>("bank"),[type,setType]=useState<"savings"|"current">("savings"),[reveal,setReveal]=useState(false),[ifsc,setIfsc]=useState(""),[primary,setPrimary]=useState(false),[number,setNumber]=useState(""),[confirmation,setConfirmation]=useState("");
  const [formError,setFormError]=useState("");
  const directory=useQuery({queryKey:["bank-directory",ifsc],queryFn:()=>apiGet<Bank>("/owner/bank-directory/"+ifsc),enabled:kind==="bank"&&/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc),retry:false,staleTime:3600000});
  const action=useAction(close);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setFormError("");
    const form=new FormData(e.currentTarget);
    if(kind==="bank"&&number!==confirmation){setFormError("Account numbers do not match.");return;}
    const payload:Record<string,unknown>={kind,label:String(form.get("label")||"").trim(),primary};
    if(kind==="bank")Object.assign(payload,{account_type:type,holder:String(form.get("holder")||"").trim(),number,ifsc});
    if(kind==="upi")payload.upi=String(form.get("upi")||"").trim();
    if(kind==="qr"){
      const file=form.get("qr");if(!(file instanceof File)||!file.size||file.size>204800||!["image/png","image/jpeg"].includes(file.type)){setFormError("Choose a PNG or JPEG under 200 KB.");return;}
      try {payload.qr=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=reject;reader.readAsDataURL(file);});}catch{setFormError("Could not read QR image.");return;}
    }
    action.mutate({run:()=>apiPost("/owner/properties/"+propertyId+"/accounts",payload),message:"Collection account saved"});
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!action.isPending)close();}}>
    <DialogContent className="!flex max-h-[92dvh] flex-col !gap-0 overflow-hidden !p-0 sm:!max-w-[820px]">
      <header className="fin-head flex items-start gap-3 border-b border-line px-5 py-5 pr-12 sm:px-7">
        <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-blue-50 text-[#1765c0]"><CollectionMark compact account={{kind,ifsc}}/></span>
        <div><DialogTitle className="text-xl font-semibold">Add collection account</DialogTitle><p className="mt-1 text-sm text-ink-2">Receive tenant payments directly to your bank, UPI ID or QR code.</p></div>
      </header>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-7">
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-line bg-lav-3 p-1">{(["bank","upi","qr"] as const).map(k=>{const Icon=methodIcons[k];return <button key={k} type="button" aria-pressed={kind===k} onClick={()=>{setKind(k);setFormError("");}} className={"flex items-center justify-center gap-2 rounded-md px-2 py-2.5 text-xs font-medium sm:text-sm "+(kind===k?"bg-[#1765c0] text-white shadow-sm":"text-ink-2 hover:text-ink")}><Icon size={16}/>{k==="bank"?"Bank account":k==="upi"?"UPI ID":"QR code"}</button>})}</div>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-4">
              {kind==="bank"&&<div><p className="mb-2 text-sm font-medium">Account type</p><div className="grid grid-cols-2 gap-2">{(["savings","current"] as const).map(t=><button type="button" aria-pressed={type===t} key={t} onClick={()=>setType(t)} className={"rounded-lg border p-3 text-left "+(type===t?"border-[#1765c0] bg-blue-50 text-[#17375f]":"border-line text-ink")}><div className="flex items-center justify-between">{t==="savings"?<Landmark size={19}/>:<Building2 size={19}/>}<span className={"grid size-4 place-items-center rounded-full border "+(type===t?"border-[#1765c0] bg-[#1765c0] text-white":"border-line")}>{type===t&&<Check size={11}/>}</span></div><p className="mt-2 text-sm font-medium capitalize">{t} account</p><p className="mt-1 text-xs text-ink-2">{t==="savings"?"Personal / individual":"Business"}</p></button>)}</div></div>}
              <Field label="Display name"><input name="label" className="rn-field" placeholder={kind==="bank"?"e.g. My savings account":"e.g. Hostel payments"} maxLength={48} required/></Field>
              {kind==="bank"?<>
                <Field label="Account holder name" hint="Use the name registered with your bank."><input name="holder" className="rn-field" maxLength={80} required autoComplete="off"/></Field>
                <Field label="Account number"><div className="relative"><input aria-label="Account number" className="rn-field !pr-11" type={reveal?"text":"password"} autoComplete="off" inputMode="numeric" pattern="[0-9]{6,24}" maxLength={24} value={number} onChange={e=>setNumber(e.target.value.replace(/\D/g,""))} required/><button type="button" aria-label={reveal?"Hide account number":"Show account number"} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-ink-2" onClick={()=>setReveal(!reveal)}>{reveal?<EyeOff size={17}/>:<Eye size={17}/>}</button></div></Field>
                <Field label="Confirm account number"><input className="rn-field" autoComplete="off" type="password" inputMode="numeric" pattern="[0-9]{6,24}" maxLength={24} value={confirmation} onChange={e=>setConfirmation(e.target.value.replace(/\D/g,""))} required/>{confirmation&&<span className={"mt-1 block text-xs "+(number===confirmation?"text-emerald-700":"text-rose-700")}>{number===confirmation?"Account numbers match":"Account numbers do not match"}</span>}</Field>
              </>:kind==="upi"?<Field label="UPI ID" hint="Enter the complete VPA used to receive payments."><input className="rn-field" name="upi" placeholder="name@bank" maxLength={100} pattern={String.raw`[A-Za-z0-9._\-]+@[A-Za-z0-9.\-]+`} required autoComplete="off"/></Field>:<Field label="Payment QR image" hint="PNG or JPEG, maximum 200 KB."><input className="rn-field" name="qr" type="file" required accept="image/png,image/jpeg"/></Field>}
            </div>
            <div className="space-y-4">
              {kind==="bank"&&<>
                <Field label="IFSC code" hint="The branch directory checks the code, not ownership of the account."><input className="rn-field uppercase" value={ifsc} onChange={e=>setIfsc(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""))} pattern="[A-Z]{4}0[A-Z0-9]{6}" maxLength={11} required placeholder="ABCD0123456"/></Field>
                {directory.isFetching?<p aria-live="polite" className="text-xs text-ink-2">Looking up IFSC…</p>:directory.data?<p className="flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-800"><Check size={16}/> IFSC found in bank directory</p>:directory.isError?<div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">Could not confirm the IFSC. Check it before saving. <button type="button" className="underline" onClick={()=>directory.refetch()}>Retry lookup</button></div>:null}
                <Field label="Bank name"><input className="rn-field" readOnly value={directory.data?.bank||""} placeholder="From IFSC lookup"/></Field>
                <Field label="Branch address"><textarea className="rn-field min-h-16 resize-none" readOnly value={[directory.data?.branch,directory.data?.address].filter(Boolean).join(" · ")} placeholder="From IFSC lookup"/></Field>
              </>}
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-line p-4"><span><span className="block text-sm font-medium">Preferred collection account</span><span className="mt-1 block text-xs text-ink-2">Show this option first for tenants of this property.</span></span><input type="checkbox" checked={primary} onChange={e=>setPrimary(e.target.checked)} className="size-5 shrink-0 accent-[#1765c0]"/></label>
            </div>
          </div>
          <div className="flex gap-2.5 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-[#17375f]"><Info size={19} className="mt-0.5 shrink-0 text-[#1765c0]"/><p><strong>Direct collection, not a verified payout account.</strong> Tenants will see these details for direct transfers. Account ownership verification (including penny-drop) and automated settlement require a configured payment gateway.</p></div>
          {formError&&<p role="alert" className="text-sm text-rose-700">{formError}</p>}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-lav-3 px-5 py-4 sm:px-7"><span className="flex items-center gap-2 text-xs text-ink-2"><LockKeyhole size={14}/> Account numbers masked in owner views</span><div className="flex gap-2"><button type="button" disabled={action.isPending} onClick={close} className="btn-outline !py-2">Cancel</button><button disabled={action.isPending} className="btn-pill !py-2">{action.isPending?"Saving…":"Save account"}<ArrowRight size={16}/></button></div></footer>
      </form>
    </DialogContent>
  </Dialog>;
}

function AccountCard({a,propertyId}: {a:Account;propertyId:string}) {
  const action=useAction(), url="/owner/properties/"+propertyId+"/accounts/"+a.id;
  const bank=a.kind==="bank"?bankName(a.ifsc):"";
  const title=bank||a.label;
  const accountType=a.account_type==="current"?"Current":a.account_type==="savings"?"Savings":"Bank account";
  const secondary=bank&&![bank,accountType,accountType+" account"].some(
    name=>name.toLowerCase()===a.label.trim().toLowerCase()
  )?a.label:"";
  return <article className="fin-account rounded-lg border border-line px-3 py-2">
    <div className="flex items-center gap-3">
      <CollectionMark account={a} expand/>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="break-words text-sm font-semibold [overflow-wrap:anywhere]">{title}</p>
          {a.primary&&<span className="fin-tag teal"><Check size={12}/> Preferred</span>}
        </div>
        {secondary&&<p className="break-words text-xs text-ink-2">{secondary}</p>}
        {a.kind==="bank"?<>
          <p className="text-xs text-ink-2">{accountType} · •••• {a.number?.slice(-4)}</p>
          <p className="text-xs text-ink-2">IFSC · {a.ifsc}</p>
        </>:<p className="break-all text-xs text-ink-2">{a.kind==="upi"?"UPI · "+a.upi:"QR code · Select to enlarge"}</p>}
        {!a.primary&&<button disabled={action.isPending} className="fin-link"
          onClick={()=>action.mutate({run:()=>apiPost(url+"/primary"),message:"Preferred account updated"})}>Set as preferred</button>}
      </div>
      <button aria-label={"Remove "+a.label} title="Remove account" className="rounded-lg p-1 text-ink-2 hover:text-rose-600"
        disabled={action.isPending} onClick={()=>confirm("Remove "+a.label+" from this property's payment options?")&&
          action.mutate({run:()=>apiDelete(url),message:"Account removed"})}><Trash2 size={16}/></button>
    </div>
  </article>;
}
function Metric({ label,value,detail,icon,tone }: {label:string;value:ReactNode;detail:ReactNode;icon:ReactNode;tone:string}){
  return <article className="card-soft fin-kpi min-w-0 p-4 sm:p-5"><div className="flex items-start justify-between gap-2"><p className="text-sm font-medium text-ink-2">{label}</p><span className={"grid size-10 shrink-0 place-items-center rounded-lg "+tone}>{icon}</span></div><p className="mt-2 break-words text-lg font-semibold tabular-nums text-ink sm:text-2xl">{value}</p><div className="mt-3 text-xs text-ink-2">{detail}</div></article>;
}
export function OwnerPaymentsDashboard({pays,propertyId,stayId}: {pays:Payment[];propertyId?:string;stayId?:string|null}) {
  const properties=useQuery({queryKey:["owner-props"],queryFn:()=>apiGet<OwnerProperty[]>("/owner/properties"),enabled:!propertyId});
  const [chosen,setChosen]=useState(""),[accountChosen,setAccountChosen]=useState(""),[period,setPeriod]=useState("all"),[open,setOpen]=useState(false);
  const [accountTarget,setAccountTarget]=useState<string|null>(null);
  const today=new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Kolkata"}), month=today.slice(0,7);
  const current=propertyId||chosen, accountProperty=propertyId||accountChosen||chosen||properties.data?.[0]?.id||"";
  const accounts=useQuery({queryKey:["accounts",accountProperty],queryFn:()=>apiGet<Account[]>("/owner/properties/"+accountProperty+"/accounts"),enabled:!!accountProperty});
  const action=useAction();
  const scoped=pays.filter(p=>(!current||p.property_id===current)&&(!stayId||p.stay_id===stayId));
  const filtered=scoped.filter(p=>period==="all"||dateKey(p).startsWith(period));
  const ledger=filtered;
  const total=filtered.filter(p=>p.status==="paid").reduce((n,p)=>n+p.amount,0);
  const outstanding=filtered.filter(due).reduce((n,p)=>n+p.amount,0);
  const reviews=filtered.filter(p=>p.review_pending);
  const receipts=filtered.filter(p=>p.status==="paid"&&p.manual&&!p.receipt_file);
  const collectedPercent=total+outstanding?Math.round(100*total/(total+outstanding)):0;
  const overdue=filtered.filter(p=>p.status==="overdue").length;
  const linked=accounts.data?.find(a=>a.primary)||accounts.data?.[0];
  const periods=Array.from(new Set([month,...scoped.map(p=>dateKey(p).slice(0,7)).filter(Boolean)])).sort().reverse();
  const [yr,mo]=month.split("-").map(Number);
  const chart=Array.from({length:6},(_,i)=>{const dt=new Date(Date.UTC(yr,mo-6+i,1)),key=dt.toISOString().slice(0,7);return {label:dt.toLocaleDateString("en-IN",{month:"short",year:"2-digit",timeZone:"UTC"}),collected:scoped.filter(p=>p.status==="paid"&&p.paid_date?.startsWith(key)).reduce((n,p)=>n+p.amount,0),due:scoped.filter(p=>due(p)&&p.due_date?.startsWith(key)).reduce((n,p)=>n+p.amount,0)};});
  function add(){if(accountProperty){setAccountTarget(accountProperty);setOpen(true);}}
  return <div className="fin-dashboard space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {!propertyId&&<select aria-label="Filter by property" className="rn-field !w-auto max-w-full" value={chosen} onChange={e=>{setChosen(e.target.value);setAccountChosen(e.target.value);setPeriod("all");}}><option value="">All properties</option>{properties.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}
        <select aria-label="Payment period" className="rn-field !w-auto" value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">All time</option>{periods.map(p=><option key={p} value={p}>{new Date(p+"-01T00:00:00Z").toLocaleDateString("en-IN",{month:"long",year:"numeric",timeZone:"UTC"})}</option>)}</select>
      </div>
      <div className="flex flex-wrap gap-2"><button className="btn-outline !py-2 text-xs" disabled={!ledger.length} onClick={()=>exportPayments(ledger)}><ArrowDownToLine size={15}/> Export CSV</button><button className="btn-outline !py-2 text-xs" disabled={action.isPending} data-testid="generate-rents-button" onClick={()=>confirm("Generate missing rent charges for the current month?")&&action.mutate({run:()=>apiPost("/owner/payments/generate-rents"+(current?"?property_id="+encodeURIComponent(current):"")),message:"Rent charges updated"})}><Zap size={15}/> Generate rent</button><button className="btn-pill !py-2 text-xs" disabled={!accountProperty} onClick={add}><Plus size={17}/> Add bank account</button></div>
    </div>
    {!propertyId&&properties.isError&&<button className="btn-outline" onClick={()=>properties.refetch()}>Could not load properties · Retry</button>}
    <div className="fin-metrics grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric label="Total collected" value={inr(total)} detail={<span className="rounded bg-emerald-50 px-2 py-1 font-medium text-emerald-700">{filtered.filter(p=>p.status==="paid").length} paid charges</span>} icon={<Banknote size={21}/>} tone="bg-emerald-50 text-emerald-700"/>
      <Metric label="Awaiting review" value={inr(reviews.reduce((sum,p)=>sum+p.amount,0))}
        detail={<a href="#finance-ledger" className="fin-link">{reviews.length} to review · {receipts.length} {receipts.length===1?"receipt":"receipts"} due</a>}
        icon={<FileCheck2 size={21}/>} tone="bg-violet-50 text-violet-700"/>
      <Metric label="Pending dues" value={inr(outstanding)} detail={<span className="rounded bg-amber-50 px-2 py-1 font-medium text-amber-800">{overdue} overdue {overdue===1?"charge":"charges"}</span>} icon={<Clock3 size={21}/>} tone="bg-amber-50 text-amber-700"/>
      <Metric label="Linked collection account" value={properties.isLoading || accounts.isLoading || accounts.isError ? "—" : linked?<span className="text-base sm:text-lg">{accountLabel(linked)}</span>:"Not linked"} detail={<div>{!propertyId&&accountProperty&&<p className="mb-1 truncate">{properties.data?.find(p=>p.id===accountProperty)?.name}</p>}<button className="font-medium text-violet-brand disabled:opacity-50" disabled={!accountProperty} onClick={()=>document.getElementById("collection-accounts")?.scrollIntoView({behavior:"smooth",block:"nearest"})}>{linked?"Manage accounts":"Add collection account"} →</button></div>} icon={linked?<CollectionMark account={linked} compact/>:<Landmark size={21}/>} tone="bg-blue-50 text-blue-700"/>
    </div>
    <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
      <section className="card-soft fin-analysis min-w-0 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="flex items-center gap-2 text-base font-semibold"><ChartNoAxesCombined size={19} className="text-violet-brand"/> Monthly collections</h2><p className="mt-1 text-xs text-ink-2">Last 6 months · collected by payment date, dues by due date</p></div><div className="flex flex-wrap gap-3 text-xs text-ink-2"><span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-[#1765c0]"/>Collected</span><span className="flex items-center gap-1.5"><i className="size-2.5 rounded-full bg-[#e6a24b]"/>Outstanding</span></div></div>
        <div className="mt-5 h-56 min-w-0"><ResponsiveContainer width="100%" height="100%"><BarChart data={chart} margin={{left:0,right:3,top:5,bottom:0}}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-brand-line)"/><XAxis dataKey="label" tick={{fontSize:11,fill:"var(--color-brand-ink2)"}} axisLine={false} tickLine={false}/><YAxis width={53} tick={{fontSize:11,fill:"var(--color-brand-ink2)"}} tickFormatter={v=>v>=1000?"₹"+(v/1000)+"k":"₹"+v} axisLine={false} tickLine={false}/><Tooltip contentStyle={{background:"var(--popover)",borderColor:"var(--border)",borderRadius:"var(--radius)"}} itemStyle={{color:"var(--foreground)"}} cursor={{fill:"var(--muted)"}} formatter={(v:number)=>inr(v)}/><Bar name="Collected" dataKey="collected" fill="#1765c0" radius={[4,4,0,0]} maxBarSize={30}/><Bar name="Outstanding" dataKey="due" fill="#e6a24b" radius={[4,4,0,0]} maxBarSize={30}/></BarChart></ResponsiveContainer></div>
        <div className="mt-4 border-t border-line pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2"><span>Collected share · {period==="all"?"all time":period}</span><strong className="text-sm text-ink">{total+outstanding?collectedPercent+"%":"No charges"}</strong></div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-lav-3"><div className="h-full rounded-full bg-gradient-to-r from-[#1765c0] to-[#13a58c] motion-safe:transition-[width] motion-safe:duration-500" style={{width:collectedPercent+"%"}}/></div>
        </div>
      </section>
      <section id="collection-accounts" className="card-soft min-w-0 space-y-3 p-4 sm:p-5">
        <div><h2 className="flex items-center gap-2 text-base font-semibold"><Landmark size={19} className="text-violet-brand"/> Collection accounts</h2><p className="mt-1 text-xs text-ink-2">Direct transfers · property-specific accounts</p></div>
        {!propertyId&&<div><label className="text-xs text-ink-2">Manage accounts for property</label><select className="rn-field mt-1" aria-label="Account property" value={accountProperty} onChange={e=>setAccountChosen(e.target.value)}>{properties.data?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}{!properties.data?.length&&<option value="">No properties available</option>}</select></div>}
        {properties.isLoading || accounts.isLoading ? <Loading label="Loading accounts" className="h-20" />:accounts.isError?<button className="btn-outline" onClick={()=>accounts.refetch()}>Retry accounts</button>:accounts.data?.length?<div className={"space-y-2 "+(accounts.data.length>3?"max-h-80 overflow-y-auto":"")}>{accounts.data.map(a=><AccountCard key={a.id} a={a} propertyId={accountProperty}/>)}</div>:<div className="rounded-lg border border-dashed border-line p-4 text-center text-sm text-ink-2"><CreditCard size={22} className="mx-auto mb-2 text-violet-brand"/>No collection account added yet.</div>}
        <button className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-[#a7c6e5] p-3 text-sm font-medium text-violet-brand hover:bg-lav-3 disabled:opacity-50" onClick={add} disabled={!accountProperty}><Plus size={16}/> Link bank account, UPI or QR</button>
        <p className="text-xs text-ink-2">Automatic payouts are not enabled. Direct transfer references are reviewed by the owner.</p>
      </section>
    </div>
    <section id="finance-ledger" className="card-soft scroll-mt-20 overflow-hidden"><Ledger pays={ledger} allPayments={pays}/></section>
    {open&&accountTarget&&<AccountModal propertyId={accountTarget} close={()=>{setOpen(false);setAccountTarget(null);}}/>}
  </div>;
}
