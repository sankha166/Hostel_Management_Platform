import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, Building2, Check, CheckCircle2, Clock, FileCheck2, Lock, Pencil, Plus, ShieldCheck, UserRound, MapPin } from "lucide-react";
import { apiGet, apiPost, apiPut, errMsg } from "@/lib/api";
import type { Kyc, KycIn, OwnerProperty } from "@/lib/types";
import { DocUpload, usePrivateFile } from "@/components/uploads";
import { KycRecord, KycTimeline } from "@/components/KycRecord";
import { Empty, Pill, statusTone } from "@/components/shell";
import { FALLBACK_IMG, fmtDate, initials } from "@/lib/format";
import { PAN_RE, PHONE_RE, PIN_RE, STATES, GSTIN_RE, districtOptions } from "@/lib/india";
import { queryClient } from "@/lib/queryClient";
import { useMe } from "@/lib/useMe";

const input="w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-ink outline-none transition focus:border-violet-brand focus:ring-1 focus:ring-violet-brand/30 disabled:bg-lav-3 disabled:text-ink-2 dark:border-line";
const ID_LABEL={aadhaar:"Aadhaar",passport:"Passport",driving_license:"Driving Licence",voter_id:"Voter ID"} as const;
const EMPTY:KycIn={
 personal:{full_name:"",dob:"",gender:"",phone:"",alt_phone:"",email:""},
 address:{line1:"",state:"",district:"",city:"",pincode:""},
 business:{host_type:"individual",gst_registered:false,legal_name:"",brand_name:"",gstin:"",trade_license:"",business_email:"",operating_since:"",description:""},
 identity:{id_type:"aadhaar",id_number:"",pan_number:""},
 docs:{photo:"",id_proof:"",id_proof_front:"",id_proof_back:"",pan_card:"",business_doc:"",trade_license_doc:""}
};
const STEPS=["Personal information","Host & business info","Identity & documents","Review & submit"];
const HOST_LABEL={individual:"Individual Host / Solo Owner",registered_business:"Residential Business / Company"} as const;
const ID_RULES={aadhaar:/^[2-9][0-9]{3}\s?[0-9]{4}\s?[0-9]{4}$/,passport:/^[A-Z][0-9]{7}$/,driving_license:/^[A-Z]{2}[0-9]{2}[\s-]?[0-9]{4,11}$/,voter_id:/^[A-Z]{3}[0-9]{7}$/};
const EMAIL_RE=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const today=()=>new Date().toISOString().slice(0,10);
const hostLabel=(k:KycIn)=>HOST_LABEL[k.business.host_type||"individual"];
function SectionHeading({title,description}:{icon?:React.ReactNode;title:string;description?:string}){
 return <div className="mb-4"><h2 className="text-base font-semibold text-ink">{title}</h2>{description&&<p className="mt-1 text-xs leading-5 text-ink-2">{description}</p>}</div>;
}
function Field({label,children,hint,required}:{label:string;children:React.ReactNode;hint?:string;required?:boolean}){
 return <label className="block min-w-0 text-[13px] font-medium text-ink">{label}{required&&<span className="text-red-600"> *</span>}<div className="mt-1.5">{children}</div>{hint&&<span className="mt-1.5 block text-xs font-normal leading-5 text-ink-2">{hint}</span>}</label>;
}
function stepErrors(k:KycIn,step:number){
 const e:string[]=[];
 if(step===0){
  if(k.personal.full_name.trim().length<3)e.push("Full legal name");
  if(!k.personal.dob||k.personal.dob>today())e.push("Valid date of birth");
  if(!PHONE_RE.test(k.personal.phone.trim()))e.push("Valid mobile number");
  if(!EMAIL_RE.test(k.personal.email))e.push("Registered email");
  if(!k.docs.photo)e.push("Profile photograph");
  if(!k.address.line1.trim()||!k.address.state||(!k.address.district.trim()||k.address.district==="__other")||!k.address.city.trim())e.push("Complete residential address");
  if(!PIN_RE.test(k.address.pincode.trim()))e.push("6-digit PIN code");
 }
 if(step===1){
  if(!k.business.brand_name.trim())e.push("Hostel / PG brand name");
  const year=Number(k.business.operating_since);
  if(!/^\d{4}$/.test(k.business.operating_since)||year<1900||year>new Date().getFullYear())e.push("Operating since (year)");
  if(k.business.host_type==="registered_business"&&!k.business.legal_name.trim())e.push("Registered legal business name");
  if(k.business.gst_registered&&!GSTIN_RE.test(k.business.gstin.trim().toUpperCase()))e.push("Valid GSTIN");
  if(k.business.business_email&&!EMAIL_RE.test(k.business.business_email.trim()))e.push("Valid support email");
  if(k.personal.alt_phone&&!PHONE_RE.test(k.personal.alt_phone.trim()))e.push("Valid alternate phone");
 }
 if(step===2){
  if(!ID_RULES[k.identity.id_type].test(k.identity.id_number.trim().toUpperCase()))e.push("Valid "+ID_LABEL[k.identity.id_type]+" number");
  if(!PAN_RE.test(k.identity.pan_number.trim().toUpperCase()))e.push("PAN number");
  if(!k.docs.id_proof_front||!k.docs.id_proof_back||k.docs.id_proof_front===k.docs.id_proof_back)e.push("Separate front and back identity documents");
  if(!k.docs.pan_card)e.push("PAN card upload");
  if(k.business.gst_registered&&!k.docs.business_doc)e.push("GST certificate");
 }
 return e;
}
function errors(k:KycIn){return [0,1,2].flatMap(step=>stepErrors(k,step));}

export function OwnerProfilePage(){
 const {data:me}=useMe();
 const q=useQuery({queryKey:["owner-kyc"],queryFn:()=>apiGet<Kyc>("/owner/kyc"),refetchInterval:query=>query.state.data?.status==="pending"?15000:false});
 const props=useQuery({queryKey:["owner-props"],queryFn:()=>apiGet<OwnerProperty[]>("/owner/properties")});
 const [k,setK]=useState<KycIn>(EMPTY);
 const [step,setStep]=useState(0);
 const [consent,setConsent]=useState(false);
 const [editRejected,setEditRejected]=useState(false);
 const [furthest,setFurthest]=useState(0);
 const [ready,setReady]=useState(false);
 const [busyUploads,setBusyUploads]=useState(0);
 const [formError,setFormError]=useState("");
 const loadedOwner=useRef<string|null>(null);
 const registeredEmail=me?.profile.email||q.data?.personal.email||"";
 const status=q.data?.status||"draft";
 const lastStatus=useRef(status);
 useEffect(()=>{if(status!==lastStatus.current){lastStatus.current=status;void queryClient.invalidateQueries({queryKey:["me"]});void queryClient.invalidateQueries({queryKey:["notifications"]});}},[status]);
 useEffect(()=>{
  if(!q.data||!me)return;
  // Do not overwrite an in-progress draft when React Query refetches.
  if(loadedOwner.current!==q.data.owner_id||q.data.status==="pending"||q.data.status==="verified"||(q.data.status==="rejected"&&!editRejected)){
   const business={...EMPTY.business,...q.data.business};
   business.gst_registered=Boolean(business.gst_registered||business.gstin);
   business.operating_since=business.operating_since.slice(0,4);
   const docs={...EMPTY.docs,...q.data.docs};
   if(!business.gst_registered&&docs.business_doc&&!docs.trade_license_doc){docs.trade_license_doc=docs.business_doc;docs.business_doc="";}
   const hydrated={personal:{...EMPTY.personal,...q.data.personal,email:me.profile.email},address:{...EMPTY.address,...q.data.address},business,identity:{...EMPTY.identity,...q.data.identity},docs};
   setK(hydrated);
   const nextIncomplete=[0,1,2].find(i=>stepErrors(hydrated,i).length>0);
   setFurthest(nextIncomplete??3);
   loadedOwner.current=q.data.owner_id;
   setReady(true);
  }
 },[q.data,me,editRejected]);
 const dashboard=status==="pending"||status==="verified"||(status==="rejected"&&!editRejected);
 const photo=usePrivateFile(k.docs.photo);
 const patch=<S extends keyof KycIn>(section:S,value:Partial<KycIn[S]>)=>{setFormError("");setConsent(false);setK(old=>({...old,[section]:{...old[section],...value}}));};
 const payload=():KycIn=>({...k,personal:{...k.personal,email:registeredEmail},business:{...k.business,legal_name:k.business.host_type==="individual"?k.personal.full_name.trim():k.business.legal_name.trim(),gstin:k.business.gst_registered?k.business.gstin.trim().toUpperCase():""},identity:{...k.identity,id_number:k.identity.id_number.trim().toUpperCase(),pan_number:k.identity.pan_number.trim().toUpperCase()},docs:{...k.docs,business_doc:k.business.gst_registered?k.docs.business_doc:"",id_proof:k.docs.id_proof_front||k.docs.id_proof_back?"":k.docs.id_proof}});
 const refresh=()=>["me","notifications","owner-props"].forEach(key=>queryClient.invalidateQueries({queryKey:[key]}));
 const save=useMutation({mutationFn:()=>apiPut<Kyc>("/owner/kyc",payload()),onSuccess:data=>{queryClient.setQueryData(["owner-kyc"],data);toast.success("Draft saved");refresh();},onError:e=>{setFormError(errMsg(e));void q.refetch();}});
 const submit=useMutation({
  mutationFn:async()=>{
   await apiPut<Kyc>("/owner/kyc",payload());
   return apiPost<Kyc>("/owner/kyc/submit",{consent});
  },
  onSuccess:data=>{queryClient.setQueryData(["owner-kyc"],data);toast.success("Submitted for verification");setEditRejected(false);setStep(0);setFurthest(0);setConsent(false);refresh();},
  onError:e=>{setFormError(errMsg(e));void q.refetch();}
 });
 const busy=save.isPending||submit.isPending||busyUploads>0;
 const uploadBusy=(active:boolean)=>setBusyUploads(n=>Math.max(0,n+(active?1:-1)));
 const effectiveK={...k,personal:{...k.personal,email:registeredEmail}};
 const missing=errors(effectiveK);
 const completedPercent=Math.min(75,Math.round([0,1,2].filter(i=>i<furthest&&stepErrors(effectiveK,i).length===0).length/4*100));
 const goTo=(i:number)=>{setFormError("");setStep(i);window.scrollTo({top:0,behavior:"smooth"});};
 const selectHost=(type:NonNullable<KycIn["business"]["host_type"]>)=>{
  if(type===(k.business.host_type||"individual"))return;
  patch("business",{host_type:type,legal_name:type==="individual"?k.personal.full_name:""});
  setFurthest(0);goTo(0);
 };
 const continueStep=async()=>{
  const m=stepErrors(effectiveK,step);if(m.length){setFormError("Please complete: "+m.join(", "));return;}
  try{await save.mutateAsync();setFurthest(s=>Math.max(s,step+1));goTo(Math.min(3,step+1));}catch{/* API error shown by mutation */}
 };
 const list=props.data||[];
 const rooms=list.reduce((n,p)=>n+p.rooms_count,0);
 const beds=list.reduce((n,p)=>n+p.beds_total,0);
 const rating=list.length?(list.reduce((n,p)=>n+p.rating,0)/list.length).toFixed(1):"—";
 const submitted=q.data?.submitted_at;
 const reviewed=q.data?.reviewed_at;
 const districtList=districtOptions(k.address.state,k.address.district);
 if(!ready||!me||!q.data){return <div className="rounded-xl border border-line bg-white p-6"><h1 className="text-xl font-semibold text-ink">Owner Verification (KYC)</h1><p className="mt-2 text-sm text-ink-2">{q.isError?"Unable to load your verification. Please try again.":"Loading your verification details…"}</p>{q.isError&&<button onClick={()=>q.refetch()} className="mt-3 rounded-lg bg-violet-brand px-4 py-2 text-sm text-white">Retry</button>}</div>;}

 if(dashboard){
  const record=q.data;
  const title=status==="verified"?"Verified host":status==="pending"?"Verification under review":"Changes required";
  const body=status==="verified"?"Your owner identity has been verified. Property listings are reviewed separately.":status==="pending"?"Your application has been received. Your information is read-only until a decision is made.":"Please address the reviewer’s feedback and resubmit your application.";
  return <div className="mx-auto max-w-6xl space-y-5">
   <header className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight text-ink">Owner profile</h1><p className="mt-1 text-sm text-ink-2">Identity verification and associated properties.</p></div><button type="button" onClick={()=>void q.refetch()} disabled={q.isFetching} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-ink disabled:opacity-50 dark:border-line">{q.isFetching?"Refreshing…":"Refresh status"}</button></header>
   {q.isError&&<p role="alert" className="text-sm text-red-700">Unable to refresh. Showing the last loaded verification status.</p>}
   <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-line">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 px-4 py-5 sm:px-6 dark:border-line">
     <div className="flex min-w-0 items-center gap-4">{photo.data?<img src={photo.data} alt="Profile photograph" className="h-16 w-16 shrink-0 rounded-md object-cover"/>:<span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md bg-lav-3 text-lg font-medium text-violet-brand">{initials(record.personal.full_name||me.profile.full_name||"?")}</span>}<div className="min-w-0"><h2 className="break-words text-lg font-semibold text-ink">{record.personal.full_name}</h2><p className="mt-0.5 break-words text-sm text-ink-2">{record.business.brand_name||hostLabel(record)}</p><p className="mt-0.5 break-all text-xs text-ink-2">{registeredEmail}</p></div></div>
     <div className="flex flex-wrap items-center gap-3"><Pill tone={statusTone(status)}>{status==="verified"?"Verified":status==="pending"?"Under review":"Action required"}</Pill>{status==="verified"&&record.host_code&&<span className="text-sm font-medium text-ink">{record.host_code}</span>}</div>
    </div>
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 bg-lav-3/40 px-4 py-4 sm:px-6 dark:border-line" data-testid="owner-verification-status">
     <div className="min-w-0 flex-1"><h3 className="flex items-center gap-2 text-sm font-semibold text-ink">{status==="verified"?<BadgeCheck className="h-4 w-4 text-emerald-600"/>:status==="pending"?<Clock className="h-4 w-4 text-amber-600"/>:<AlertTriangle className="h-4 w-4 text-red-600"/>}{title}</h3><p className="mt-1 text-sm leading-6 text-ink-2">{body}</p>{status==="rejected"&&<p className="mt-2 whitespace-pre-wrap break-words text-sm text-red-700 dark:text-red-300"><span className="font-medium">Admin feedback: </span>{record.rejection_reason||"Please contact support for the review feedback."}</p>}</div>
     {status==="rejected"&&<button onClick={()=>{setEditRejected(true);setStep(0);}} className="inline-flex items-center gap-2 rounded-md bg-violet-brand px-4 py-2.5 text-sm font-medium text-white"><Pencil className="h-4 w-4"/>Update & resubmit</button>}
    </div>
    <KycRecord k={record} email={registeredEmail}/>
    <KycTimeline k={record} joinedAt={me.profile.joined_at}/>
   </section>
   <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-line">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6 dark:border-line"><div><h2 className="text-base font-semibold text-ink">Associated properties</h2><p className="mt-1 text-xs text-ink-2">Property verification is separate from owner identity verification.</p></div>{status==="verified"&&<Link to="/owner/properties/new" className="inline-flex items-center gap-1.5 rounded-md bg-violet-brand px-3 py-2 text-sm font-medium text-white"><Plus className="h-4 w-4"/>Add property</Link>}</div>
    <div className="grid grid-cols-2 gap-y-4 border-b border-slate-200 px-4 py-4 sm:grid-cols-4 sm:px-6 dark:border-line">{[[props.isSuccess?list.length:"—","Properties"],[props.isSuccess?rooms:"—","Rooms"],[props.isSuccess?beds:"—","Beds"],[props.isSuccess?rating:"—","Host rating"]].map(([value,label])=><div key={String(label)}><p className="text-xs text-ink-2">{label}</p><p className="mt-1 text-xl font-semibold text-ink">{value}</p></div>)}</div>
    {props.isLoading?<p className="p-6 text-sm text-ink-2">Loading properties…</p>:props.isError?<div className="p-6 text-sm text-ink-2">Unable to load properties. <button className="text-violet-brand underline" onClick={()=>void props.refetch()}>Retry</button></div>:list.length===0?<div className="p-6 text-sm text-ink-2">No properties listed yet.</div>:<div className="divide-y divide-slate-200 dark:divide-line">{list.map(p=><Link key={p.id} to={"/owner/properties/"+p.id} className="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-lav-3/50 sm:px-6"><img src={p.images[0]||FALLBACK_IMG} alt="" className="h-12 w-16 rounded-md object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-ink">{p.name}</p><p className="mt-1 text-xs text-ink-2">{p.city} · {p.rooms_count} rooms · {p.beds_total} beds</p></div><Pill tone={statusTone(p.status)}>{p.status.replace("_"," ")}</Pill></Link>)}</div>}
   </section>
  </div>;
 }
 const individual=k.business.host_type!=="registered_business";
 const title=individual?"Host & property information":"Business & property information";
 return <div className="mx-auto max-w-6xl">
  <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
   <div><h1 className="text-2xl font-semibold tracking-tight text-ink">Owner Verification (KYC)</h1><p className="mt-1 text-sm text-ink-2">Complete your profile before listing a property.</p></div><span className="inline-flex items-center gap-2 text-xs text-ink-2"><Lock className="h-3.5 w-3.5"/><Pill tone={statusTone(status)}>{status==="rejected"?"Action required":"Draft"}</Pill>{q.data.updated_at&&"Saved "+fmtDate(q.data.updated_at)}</span>
  </header>
  <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-line">
   <div className="border-b border-slate-200 px-4 py-4 sm:px-6 dark:border-line" aria-label="Host type" data-testid="kyc-host-type">
    <h2 className="mb-2 text-sm font-semibold text-ink">Host type</h2>
    <div role="radiogroup" aria-label="Choose your host type" className="grid gap-2 sm:grid-cols-2">
     {(["individual","registered_business"] as const).map(type=>{
      const selected=(k.business.host_type||"individual")===type;
      return <label key={type} className={"flex min-w-0 cursor-pointer items-center gap-3 rounded-md border px-3 py-3 text-sm transition-colors "+(selected?"border-violet-brand bg-lav-3/60":"border-slate-200 hover:border-slate-400 dark:border-line")}>
       <input type="radio" name="host-type" checked={selected} onChange={()=>selectHost(type)} disabled={busy} className="h-4 w-4 shrink-0 accent-[var(--color-violet-brand)]" data-testid={"host-type-"+type}/>
       <span className="min-w-0"><span className="block font-medium text-ink">{HOST_LABEL[type]}</span><span className="mt-0.5 block text-xs text-ink-2">{type==="individual"?"Personal identity and PAN":"Company and legal registration details"}</span></span>
      </label>;
     })}
    </div>
   </div>
   {status==="rejected"&&<div className="border-b border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900 sm:px-6"><span className="font-medium">Admin feedback: </span>{q.data.rejection_reason||"Update the requested information and resubmit."}</div>}
   <nav aria-label="Verification steps" className="grid grid-cols-2 divide-x divide-y divide-slate-200 border-b border-slate-200 md:grid-cols-4 md:divide-y-0 dark:divide-line dark:border-line">
    {STEPS.map((label,i)=>{
     const done=i<3&&stepErrors(effectiveK,i).length===0&&i<furthest;
     return <button key={label} type="button" disabled={busy||i>furthest} aria-current={i===step?"step":undefined} onClick={()=>goTo(i)} className={"flex min-w-0 items-center gap-2 border-b-2 px-3 py-3 text-left sm:px-4 "+(i===step?"border-violet-brand bg-lav-3/40 text-violet-brand":"border-transparent text-ink-2")+" disabled:cursor-not-allowed disabled:opacity-70"}>
      <span className={"flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-medium "+(i===step?"border-violet-brand bg-violet-brand text-white":done?"border-emerald-600 text-emerald-600":"border-slate-300 dark:border-line")}>{done&&i!==step?<Check className="h-3.5 w-3.5"/>:i+1}</span><span className="text-xs font-medium leading-5 sm:text-sm">{i===1?"Host details":label}</span>
     </button>;
    })}
   </nav>
   <div className="@container mx-auto min-w-0 max-w-4xl px-4 py-5 sm:px-8 sm:py-6">
    <fieldset disabled={save.isPending||submit.isPending||busyUploads>0} className="min-w-0">
    <div className="mb-4 flex justify-between gap-2 text-xs text-ink-2"><span>Step {step+1} of 4</span><span>{completedPercent}% complete</span></div>
    {step===0&&<>
     <SectionHeading icon={<UserRound className="h-5 w-5"/>} title="Personal information" description="Enter details exactly as they appear on your government ID."/>
     <div className="mb-5 grid items-center gap-3 border-b border-slate-200 pb-5 @min-[540px]:grid-cols-[76px_minmax(0,1fr)] dark:border-line">
      {photo.data?<img src={photo.data} alt="Your profile photograph" className="h-[76px] w-[76px] rounded-md object-cover"/>:<span className="flex h-[76px] w-[76px] items-center justify-center rounded-md border border-slate-200 bg-lav-3/50 text-ink-2 dark:border-line"><UserRound className="h-8 w-8"/></span>}
      <div className="min-w-0"><DocUpload label="Profile photograph" hint="Recent, clear front-facing headshot · JPG, PNG or WEBP · max 8 MB" imageOnly purpose="kyc_doc" required value={k.docs.photo} onChange={id=>patch("docs",{photo:id})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-photo"/>{photo.error&&<p className="mt-1 text-xs text-red-700">{photo.error} <button type="button" onClick={photo.retry} className="underline">Retry preview</button></p>}</div>
     </div>
     <div className="grid gap-4 @min-[460px]:grid-cols-2">
       <Field label="Full legal name" required><input autoComplete="name" className={input} value={k.personal.full_name} onChange={e=>patch("personal",{full_name:e.target.value})} placeholder="As printed on your ID"/></Field>
       <Field label="Date of birth" required><input type="date" max={today()} className={input} value={k.personal.dob} onChange={e=>patch("personal",{dob:e.target.value})}/></Field>
       <Field label="Mobile number" required><input type="tel" autoComplete="tel" className={input} value={k.personal.phone} onChange={e=>patch("personal",{phone:e.target.value})} placeholder="+91 98765 43210"/></Field>
       <Field label="Registered email" required hint="This is your sign-in email and cannot be changed here."><div className="relative"><input type="email" readOnly aria-readonly="true" className={input+" read-only:bg-lav-3 read-only:text-ink-2 pr-10"} value={registeredEmail} data-testid="kyc-registered-email"/><Lock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-2"/></div></Field>
     </div>
     <div className="mt-6 border-t border-slate-200 pt-5 dark:border-line"><SectionHeading icon={<MapPin className="h-5 w-5"/>} title="Residential address" description="Your current home address, not your property's listing address."/></div>
     <div className="grid gap-4 @min-[420px]:grid-cols-2 @min-[690px]:grid-cols-4">
      <div className="@min-[420px]:col-span-2 @min-[690px]:col-span-4"><Field label="Address (house / street / locality)" required><input autoComplete="street-address" className={input} value={k.address.line1} onChange={e=>patch("address",{line1:e.target.value})} placeholder="House / flat, street and locality"/></Field></div>
      <Field label="State" required><select className={input} value={k.address.state} onChange={e=>patch("address",{state:e.target.value,district:"",city:""})} data-testid="kyc-state-select"><option value="">Select state</option>{STATES.map(s=><option key={s}>{s}</option>)}</select></Field>
      <Field label="District" required><select className={input} disabled={!k.address.state} value={k.address.district==="__other"?"":k.address.district} onChange={e=>patch("address",{district:e.target.value,city:""})} data-testid="kyc-district-select"><option value="">{k.address.state?"Select district":"Select state first"}</option>{districtList.map(d=><option key={d} value={d}>{d}</option>)}</select></Field>
      <Field label="City / town" required><input autoComplete="address-level2" className={input} value={k.address.city} onChange={e=>patch("address",{city:e.target.value})} placeholder="City"/></Field>
      <Field label="PIN code" required><input autoComplete="postal-code" inputMode="numeric" className={input} value={k.address.pincode} onChange={e=>patch("address",{pincode:e.target.value.replace(/\D/g,"").slice(0,6)})} placeholder="6-digit PIN code"/></Field>
     </div>
    </>}
    {step===1&&<>
     <SectionHeading icon={<Building2 className="h-5 w-5"/>} title={title} description={individual?"Tell students about your accommodation and hosting experience. Company-only details are not required.":"Enter the registered business details and accommodation brand."}/>
     <div className="grid gap-4 @min-[420px]:grid-cols-2">
      <Field label="Host type"><input className={input+" read-only:bg-lav-3 read-only:text-ink-2"} value={hostLabel(k)} readOnly/></Field>
      <Field label="Hostel / PG / home brand name" required><input className={input} value={k.business.brand_name} onChange={e=>patch("business",{brand_name:e.target.value})} placeholder="e.g. Scholar’s Den"/></Field>
      {!individual&&<Field label="Legal business name" required><input className={input} value={k.business.legal_name} onChange={e=>patch("business",{legal_name:e.target.value})} placeholder="Registered legal name"/></Field>}
      <Field label="Operating since" required><input type="number" min="1900" max={new Date().getFullYear()} className={input} value={k.business.operating_since.slice(0,4)} onChange={e=>patch("business",{operating_since:e.target.value.slice(0,4)})} placeholder="2022"/></Field>
      <Field label="Support email (optional)"><input type="email" className={input} value={k.business.business_email} onChange={e=>patch("business",{business_email:e.target.value})} placeholder="support@example.com"/></Field>
      <Field label="Alternate phone (optional)"><input type="tel" className={input} value={k.personal.alt_phone} onChange={e=>patch("personal",{alt_phone:e.target.value})} placeholder="+91"/></Field>
      <div className="@min-[420px]:col-span-2"><Field label="Short host introduction (optional)"><textarea rows={3} className={input} value={k.business.description} onChange={e=>patch("business",{description:e.target.value})} placeholder="Introduce yourself and your hosting style."/></Field></div>
     </div>
     <div className="mt-6 border-t border-line pt-5"><h3 className="text-base font-semibold text-ink">Applicable registrations</h3><p className="mt-1 text-xs text-ink-2">Only provide registrations that apply to your hosting business.</p></div>
     <div className="mt-4 grid gap-4 @min-[420px]:grid-cols-2">
      <div className="rounded-md border border-slate-200 p-3 dark:border-line">
       <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={!!k.business.gst_registered} onChange={e=>patch("business",{gst_registered:e.target.checked,gstin:e.target.checked?k.business.gstin:""})} className="mt-0.5 h-4 w-4 accent-[#1765C0]" data-testid="kyc-gst-registered"/><span><span className="block text-sm font-medium text-ink">I am GST registered</span><span className="mt-1 block text-xs text-ink-2">Enable only if you have an active GST registration.</span></span></label>
       {k.business.gst_registered&&<div className="mt-4"><Field label="GSTIN" required><input className={input} value={k.business.gstin} onChange={e=>patch("business",{gstin:e.target.value.toUpperCase().slice(0,15)})} placeholder="15-character GSTIN"/></Field><p className="mt-2 text-xs text-ink-2">GST certificate required in Step 3.</p></div>}
      </div>
      <div className="rounded-md border border-slate-200 p-3 dark:border-line"><Field label="Trade licence / registration number (optional)" hint="Provide if applicable; supporting proof can be uploaded in Step 3."><input className={input} value={k.business.trade_license} onChange={e=>patch("business",{trade_license:e.target.value})} placeholder="Licence or registration number"/></Field></div>
     </div>
     {individual&&<p className="mt-4 border-l-2 border-violet-brand/40 pl-3 text-xs leading-5 text-ink-2">Your legal host name is automatically taken from your personal details. No company registration is required for this flow.</p>}
    </>}
    {step===2&&<>
     <SectionHeading icon={<FileCheck2 className="h-5 w-5"/>} title="Identity & document verification" description="Upload clear images or PDFs of your identity documents. Maximum 8 MB per file."/>
     <div className="grid gap-4 @min-[420px]:grid-cols-2">
      <Field label="Primary government ID" required><select className={input} value={k.identity.id_type} onChange={e=>{patch("identity",{id_type:e.target.value as KycIn["identity"]["id_type"],id_number:""});patch("docs",{id_proof:"",id_proof_front:"",id_proof_back:""});}}>{Object.entries(ID_LABEL).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
      <Field label={ID_LABEL[k.identity.id_type]+" number"} required><input className={input} value={k.identity.id_number} onChange={e=>patch("identity",{id_number:e.target.value.toUpperCase()})} placeholder={k.identity.id_type==="aadhaar"?"12-digit Aadhaar number":"Enter document number"}/></Field>
     </div>
     <div className="mt-4 grid gap-2">
      <DocUpload label="Government ID · Front" hint="Front image or PDF" purpose="kyc_doc" required value={k.docs.id_proof_front||""} onChange={id=>patch("docs",{id_proof_front:id,id_proof:""})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-id-front"/>
      <DocUpload label="Government ID · Back" hint="Back image or PDF" purpose="kyc_doc" required value={k.docs.id_proof_back||""} onChange={id=>patch("docs",{id_proof_back:id,id_proof:""})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-id-back"/>
     </div>
     <div className="mt-6 border-t border-line pt-5"><h3 className="mb-4 font-semibold text-ink">PAN and profile photograph</h3><div className="grid gap-4 @min-[500px]:grid-cols-2">
      <Field label="PAN number" required><input className={input} value={k.identity.pan_number} onChange={e=>patch("identity",{pan_number:e.target.value.toUpperCase().slice(0,10)})} placeholder="ABCDE1234F"/></Field>
      <DocUpload label="PAN card" hint="Clear image or PDF" purpose="kyc_doc" required value={k.docs.pan_card} onChange={id=>patch("docs",{pan_card:id})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-pan"/>
      <p className="@min-[500px]:col-span-2 text-xs text-ink-2">Your profile photograph from Step 1 is included automatically.</p>
     </div></div>
     {(k.business.gst_registered||!individual||k.business.trade_license||k.docs.trade_license_doc)&&<div className="mt-6 border-t border-line pt-5"><h3 className="mb-3 font-semibold text-ink">Supporting documents</h3><div className="grid gap-2">
      {k.business.gst_registered&&<DocUpload label="GST certificate" hint="Required for GST-registered hosts" purpose="kyc_doc" required value={k.docs.business_doc} onChange={id=>patch("docs",{business_doc:id})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-business"/>}
      {(!individual||k.business.trade_license||k.docs.trade_license_doc)&&<DocUpload label="Trade licence / business proof" hint="Optional supporting document" purpose="kyc_doc" value={k.docs.trade_license_doc||""} onChange={id=>patch("docs",{trade_license_doc:id})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-trade"/>}
     </div></div>}
     <div className="mt-5 flex items-start gap-2 rounded-lg bg-lav-3 p-3.5"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-violet-brand"/><p className="text-xs leading-5 text-ink-2">ID and PAN numbers are masked in your profile. Property ownership deeds, electricity bills and rental agreements are collected separately when you add a listing.</p></div>
    </>}
    {step===3&&<>
     <SectionHeading title="Review & submit" description="Check your personal details, host information and uploaded documents before submitting."/>
     <div className="overflow-hidden rounded-md border border-slate-200 dark:border-line"><KycRecord k={effectiveK} email={registeredEmail} onEdit={goTo} prefix="review-doc"/></div>
     {missing.length>0&&<p className="mt-4 rounded-lg bg-orange-50 p-3 text-sm text-orange-800">Still required: {missing.join(", ")}</p>}
     <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-md border border-slate-200 p-3 dark:border-line"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#1765C0]" data-testid="kyc-consent"/><span className="text-sm leading-5 text-ink-2">I confirm that the information and documents provided are accurate and belong to me. I consent to Residential Nexus reviewing them for owner identity verification.</span></label>
    </>}
    </fieldset>
    {formError&&<div role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{formError}</div>}
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 dark:border-line">
     <div>{step>0&&<button type="button" onClick={()=>goTo(step-1)} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-ink disabled:opacity-50"><ArrowLeft className="h-4 w-4"/>Back</button>}</div>
     <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={()=>save.mutate()} disabled={busy} className="rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-ink disabled:opacity-50" data-testid="kyc-save-button">{save.isPending?"Saving…":"Save draft"}</button>
      {step<3?<button type="button" onClick={()=>void continueStep()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-violet-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" data-testid="kyc-continue">Save & continue <ArrowRight className="h-4 w-4"/></button>:<button type="button" onClick={()=>{if(!consent){toast.error("Please confirm the declaration before submitting");return;}if(missing.length){toast.error("Please complete: "+missing.join(", "));return;}submit.mutate();}} disabled={busy||!consent||missing.length>0} className="inline-flex items-center gap-2 rounded-lg bg-violet-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" data-testid="kyc-submit-button"><ShieldCheck className="h-4 w-4"/>{submit.isPending?"Submitting…":"Submit for verification"}</button>}
     </div>
    </div>
    {busyUploads>0&&<p role="status" className="mt-2 text-right text-xs text-ink-2">Uploading documents…</p>}
   </div>
   <div className="border-t border-slate-200 px-4 py-3 text-xs text-ink-2 sm:px-6 dark:border-line"><Lock className="mr-1.5 inline h-3.5 w-3.5"/>Your verification documents are accessible only to you and authorised reviewers.</div>
  </section>
 </div>;
}
