import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, Building2, Check, CheckCircle2, Clock, FileCheck2, Lock, Pencil, Plus, ShieldCheck, Camera, MapPin, UserRound, BriefcaseBusiness, CreditCard, Save, Info } from "lucide-react";
import { apiBlobUrl, apiGet, apiPost, apiPut, errMsg } from "@/lib/api";
import type { Kyc, KycIn, OwnerProperty } from "@/lib/types";
import { DocLink, DocUpload } from "@/components/uploads";
import { Empty, Pill, statusTone } from "@/components/shell";
import { FALLBACK_IMG, fmtDate, initials } from "@/lib/format";
import { INDIA, PAN_RE, PHONE_RE, PIN_RE, STATES, GSTIN_RE, cityFromDistrict } from "@/lib/india";
import { queryClient } from "@/lib/queryClient";
import { useMe } from "@/lib/useMe";

const input="w-full min-w-0 rounded-lg border border-line bg-white px-3.5 py-3 text-sm text-ink outline-none transition focus:border-violet-brand focus:ring-2 focus:ring-violet-brand/10 disabled:bg-lav-3 disabled:text-ink-2";
const ID_LABEL={aadhaar:"Aadhaar",passport:"Passport",driving_license:"Driving Licence",voter_id:"Voter ID"} as const;
const EMPTY:KycIn={
 personal:{full_name:"",dob:"",gender:"",phone:"",alt_phone:"",email:""},
 address:{line1:"",state:"",district:"",city:"",pincode:""},
 business:{host_type:"individual",gst_registered:false,legal_name:"",brand_name:"",gstin:"",trade_license:"",business_email:"",operating_since:"",description:""},
 identity:{id_type:"aadhaar",id_number:"",pan_number:""},
 docs:{photo:"",id_proof:"",id_proof_front:"",id_proof_back:"",pan_card:"",business_doc:""}
};
const STEPS=["Personal information","Host & business info","Identity & documents","Review & submit"];
const STEP_HINTS=["Identity and contact details","Host type, name and GST details","Upload ID and PAN documents","Check and submit for approval"];
function Field({label,children,hint,required}:{label:string;children:React.ReactNode;hint?:string;required?:boolean}){
 return <label className="block min-w-0 text-[13px] font-semibold text-ink">{label}{required&&<span className="text-red-600"> *</span>}<div className="mt-2">{children}</div>{hint&&<span className="mt-1.5 block text-xs font-normal leading-5 text-ink-2">{hint}</span>}</label>;
}
function Summary({label,value}:{label:string;value:React.ReactNode}){
 return <div className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-2.5 last:border-0"><span className="text-xs text-slate-500">{label}</span><span className="max-w-[68%] text-right text-sm font-medium text-[#26384B]">{value||"—"}</span></div>;
}
function mask(v:string){
 if(!v)return "Not provided";
 const x=v.replace(/\s/g,"");
 return "•".repeat(Math.max(4,x.length-4))+x.slice(-4);
}
function usePrivateImage(id:string){
 return useQuery({queryKey:["owner-profile-image",id],queryFn:()=>apiBlobUrl("/files/"+id),enabled:!!id,staleTime:Infinity});
}
function errors(k:KycIn){
 const e:string[]=[];
 if(k.personal.full_name.trim().length<3)e.push("Full legal name");
 if(!k.personal.dob)e.push("Date of birth");
 if(!PHONE_RE.test(k.personal.phone.trim()))e.push("Valid mobile number");
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k.personal.email.trim()))e.push("Email address");
 if(!k.address.line1.trim()||!k.address.state||!k.address.city.trim())e.push("Complete residential address");
 if(!PIN_RE.test(k.address.pincode.trim()))e.push("6-digit PIN code");
 if(!k.business.brand_name.trim())e.push("Hostel / PG brand name");
 if(k.business.host_type==="registered_business"&&!k.business.legal_name.trim())e.push("Registered legal business name");
 if(k.business.gstin&&!GSTIN_RE.test(k.business.gstin.trim().toUpperCase()))e.push("Valid GSTIN");
 if(k.business.gst_registered&&!k.business.gstin.trim())e.push("GSTIN");
 if(!k.identity.id_number.trim())e.push(ID_LABEL[k.identity.id_type]+" number");
 if(!PAN_RE.test(k.identity.pan_number.trim().toUpperCase()))e.push("PAN number");
 if(!k.docs.photo)e.push("Profile photograph");
 if(!(k.docs.id_proof_front||k.docs.id_proof)||!(k.docs.id_proof_back||k.docs.id_proof))e.push("Both sides of identity proof");
 if(!k.docs.pan_card)e.push("PAN card upload");
 if(k.business.gst_registered&&!k.docs.business_doc)e.push("GST certificate");
 return e;
}

export function OwnerProfilePage(){
 const {data:me}=useMe();
 const q=useQuery({queryKey:["owner-kyc"],queryFn:()=>apiGet<Kyc>("/owner/kyc")});
 const props=useQuery({queryKey:["owner-props"],queryFn:()=>apiGet<OwnerProperty[]>("/owner/properties")});
 const [k,setK]=useState<KycIn>(EMPTY);
 const [step,setStep]=useState(0);
 const [consent,setConsent]=useState(false);
 const [editRejected,setEditRejected]=useState(false);
 useEffect(()=>{
  if(q.data){
   setK({personal:{...EMPTY.personal,...q.data.personal},address:{...EMPTY.address,...q.data.address},business:{...EMPTY.business,...q.data.business},identity:{...EMPTY.identity,...q.data.identity},docs:{...EMPTY.docs,...q.data.docs}});
  }
 },[q.data]);
 const status=q.data?.status||"draft";
 const locked=status==="pending"||status==="verified";
 const completedPercent=step===3&&errors(k).length===0?100:Math.round(step*25);
  const dashboard=status==="pending"||status==="verified"||(status==="rejected"&&!editRejected);
 const photo=usePrivateImage(k.docs.photo);
 const patch=<S extends keyof KycIn>(section:S,value:Partial<KycIn[S]>)=>setK(old=>({...old,[section]:{...old[section],...value}}));
 const refresh=()=>["owner-kyc","me","notifications","owner-props"].forEach(key=>queryClient.invalidateQueries({queryKey:[key]}));
 const save=useMutation({mutationFn:()=>apiPut<Kyc>("/owner/kyc",k),onSuccess:()=>{toast.success("Draft saved");refresh();},onError:e=>toast.error(errMsg(e))});
 const submit=useMutation({
  mutationFn:async()=>{
   const payload:KycIn={...k,business:{...k.business,legal_name:k.business.legal_name.trim()||k.personal.full_name.trim()},identity:{...k.identity,id_number:k.identity.id_number.trim().toUpperCase(),pan_number:k.identity.pan_number.trim().toUpperCase()}};
   await apiPut<Kyc>("/owner/kyc",payload);
   return apiPost<Kyc>("/owner/kyc/submit");
  },
  onSuccess:()=>{toast.success("Submitted for verification");setEditRejected(false);setStep(0);setConsent(false);refresh();},
  onError:e=>{toast.error(errMsg(e));refresh();}
 });
 const missing=errors(k);
 const validateStep=()=>{
  const groups=[
   ["Full legal name","Date of birth","Valid mobile number","Email address","Complete residential address","6-digit PIN code"],
   ["Hostel / PG brand name","Registered legal business name","Valid GSTIN","GSTIN"],
   ["Aadhaar number","Passport number","Driving Licence number","Voter ID number","Profile photograph","Both sides of identity proof","PAN number","PAN card upload","GST certificate"]
  ];
  return missing.filter(x=>groups[step]?.includes(x));
 };
 const continueStep=async()=>{
  const m=validateStep();if(m.length){toast.error("Please complete: "+m.join(", "));return;}
  try{await save.mutateAsync();setStep(s=>Math.min(3,s+1));window.scrollTo({top:0,behavior:"smooth"});}catch{/* API error is shown by mutation */}
 };
 const list=props.data||[];
 const rooms=list.reduce((n,p)=>n+p.rooms_count,0);
 const beds=list.reduce((n,p)=>n+p.beds_total,0);
 const rating=list.length?(list.reduce((n,p)=>n+p.rating,0)/list.length).toFixed(1):"—";
 const submitted=q.data?.submitted_at;
 const reviewed=q.data?.reviewed_at;
 const districtList=INDIA[k.address.state]||[];
 if(dashboard){
  const title=status==="verified"?"Residential Nexus Verified Host":status==="pending"?"Your application is under review":"A few changes are required";
  const body=status==="verified"?"Your owner identity verification is approved. Each property still goes through its own listing review.":status==="pending"?"Your details and documents have been submitted. Our verification team will update you after review.":q.data?.rejection_reason||"Please review your details and submit the updated information.";
  return <div className="mx-auto max-w-6xl space-y-6">
   <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs text-slate-400">Portal / My Account / Owner Profile</p><h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#14263D] sm:text-3xl">Your host profile</h1><p className="mt-1 text-sm text-slate-500">Your identity, verification progress and property portfolio.</p></div>{status==="rejected"?<button onClick={()=>{setEditRejected(true);setStep(0);}} className="inline-flex items-center gap-2 rounded-lg bg-[#1765C0] px-4 py-2.5 text-sm font-semibold text-white"><Pencil className="h-4 w-4"/>Update & resubmit</button>:status==="verified"?<span className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"><BadgeCheck className="h-4 w-4"/>Verified Host</span>:null}</header>
   <section className={"rounded-2xl border p-5 sm:p-6 "+(status==="verified"?"border-emerald-200 bg-emerald-50/70":status==="pending"?"border-amber-200 bg-amber-50/70":"border-orange-200 bg-orange-50/70")} data-testid="owner-verification-status">
    <div className="flex items-start gap-4"><span className={"flex h-12 w-12 shrink-0 items-center justify-center rounded-xl "+(status==="verified"?"bg-emerald-100 text-emerald-700":status==="pending"?"bg-amber-100 text-amber-700":"bg-orange-100 text-orange-700")}>{status==="verified"?<ShieldCheck className="h-6 w-6"/>:status==="pending"?<Clock className="h-6 w-6"/>:<AlertTriangle className="h-6 w-6"/>}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold text-[#14263D]">{title}</h2><Pill tone={statusTone(status)}>{status==="pending"?"Under review":status==="verified"?"Verified":"Action required"}</Pill></div><p className="mt-1 text-sm leading-6 text-slate-600">{body}</p>{status==="verified"&&<p className="mt-3 inline-flex rounded-lg bg-white px-3 py-2 text-xs font-semibold text-emerald-800">Host ID: {q.data?.host_code||"Pending assignment"}</p>}{status==="pending"&&<p className="mt-3 text-xs font-medium text-amber-800">Submitted {fmtDate(submitted)}</p>}{status==="rejected"&&<p className="mt-3 rounded-lg border border-orange-200 bg-white p-3 text-sm text-orange-900"><b>Admin feedback:</b> {q.data?.rejection_reason}</p>}</div></div>
   </section>
   <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[[list.length,"Total properties"],[rooms,"Total rooms"],[beds,"Total beds"],[rating,"Host rating"]].map(([v,l])=><div key={String(l)} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs text-slate-500">{l}</p><p className="mt-1 text-2xl font-semibold text-[#14263D]">{v}</p></div>)}</div>
   <div className="grid gap-5 lg:grid-cols-2">
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex items-center gap-3 border-b border-slate-100 pb-4">{photo.data?<img src={photo.data} alt="Owner" className="h-16 w-16 rounded-full object-cover"/>:<span className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-lg font-semibold text-[#1765C0]">{initials(k.personal.full_name||me?.profile.full_name||"?")}</span>}<div className="min-w-0"><h2 className="truncate text-lg font-semibold text-[#14263D]">{k.personal.full_name||me?.profile.full_name}</h2><p className="text-xs text-slate-500">{k.business.brand_name||"Individual host"}</p><p className="truncate text-xs text-slate-500">{k.personal.email||me?.profile.email}</p></div></div><Summary label="Mobile" value={k.personal.phone}/><Summary label="Date of birth" value={k.personal.dob}/><Summary label="Address" value={[k.address.line1,k.address.city,k.address.district,k.address.state,k.address.pincode].filter(Boolean).join(", ")}/><Summary label="Host type" value={k.business.host_type==="registered_business"?"Registered business":"Individual host / Solo owner"}/><Summary label="Operating since" value={k.business.operating_since}/><Summary label="Support email" value={k.business.business_email}/><Summary label="GST registration" value={k.business.gst_registered?(mask(k.business.gstin)):"Not registered / not applicable"}/><Summary label="Host introduction" value={k.business.description}/></section>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="font-semibold text-[#14263D]">Identity & documents</h2><p className="mt-1 text-xs text-slate-500">Sensitive numbers are masked in your profile. Uploaded documents remain private.</p><Summary label={ID_LABEL[k.identity.id_type]+" number"} value={mask(k.identity.id_number)}/><Summary label="PAN number" value={mask(k.identity.pan_number)}/><div className="mt-3 flex flex-wrap gap-x-5 gap-y-3 rounded-xl bg-slate-50 p-3"><DocLink id={k.docs.photo} label="Profile photo" testid="owner-doc-photo"/><DocLink id={k.docs.id_proof_front||k.docs.id_proof} label="ID front" testid="owner-doc-id-front"/><DocLink id={k.docs.id_proof_back||k.docs.id_proof} label="ID back" testid="owner-doc-id-back"/><DocLink id={k.docs.pan_card} label="PAN card" testid="owner-doc-pan"/>{k.docs.business_doc&&<DocLink id={k.docs.business_doc} label="GST / licence" testid="owner-doc-business"/>}</div></section>
   </div>
   <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold text-[#14263D]">Verification timeline</h2><p className="mt-1 text-xs text-slate-500">Owner-level identity verification history.</p></div><FileCheck2 className="h-5 w-5 text-[#1765C0]"/></div><div className="grid gap-4 sm:grid-cols-3"><div className="flex gap-3"><CheckCircle2 className="h-5 w-5 text-[#1765C0]"/><div><p className="text-sm font-medium">Profile created</p><p className="text-xs text-slate-500">{me?.profile.joined_at?fmtDate(me.profile.joined_at):"Account active"}</p></div></div><div className="flex gap-3"><Clock className="h-5 w-5 text-[#1765C0]"/><div><p className="text-sm font-medium">Submitted for review</p><p className="text-xs text-slate-500">{submitted?fmtDate(submitted):"Not submitted"}</p></div></div><div className="flex gap-3"><ShieldCheck className="h-5 w-5 text-[#1765C0]"/><div><p className="text-sm font-medium">{status==="verified"?"Approved":status==="rejected"?"Changes requested":"Admin decision"}</p><p className="text-xs text-slate-500">{reviewed?fmtDate(reviewed):"Awaiting review"}</p></div></div></div></section>
   <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-semibold text-[#14263D]">Associated properties</h2><p className="mt-1 text-xs text-slate-500">Each property has a separate document and listing review.</p></div>{status==="verified"&&<Link to="/owner/properties/new" className="inline-flex items-center gap-1 rounded-lg bg-[#1765C0] px-3 py-2 text-xs font-semibold text-white"><Plus className="h-3.5 w-3.5"/>Add property</Link>}</div>{list.length===0?<Empty icon={<Building2 className="h-5 w-5"/>} title="No properties yet" hint={status==="verified"?"Your first property will appear here.":"Property listings become available after owner verification."}/>:<div className="divide-y divide-slate-100">{list.map(p=><Link key={p.id} to={"/owner/properties/"+p.id} className="flex flex-wrap items-center gap-3 py-3"><img src={p.images[0]||FALLBACK_IMG} alt="" className="h-14 w-16 rounded-lg object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-[#14263D]">{p.name}</p><p className="text-xs text-slate-500">{p.city} · {p.rooms_count} rooms · {p.beds_total} beds</p></div><Pill tone={statusTone(p.status)}>{p.status.replace("_"," ")}</Pill></Link>)}</div>}</section>
  </div>;
 }
 return <div className="mx-auto max-w-5xl space-y-5">
  <header><p className="text-xs text-slate-400">Portal / My Account / Owner Verification</p><h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#14263D] sm:text-3xl">Become a verified host</h1><p className="mt-1 max-w-2xl text-sm leading-6 text-slate-500">A clear, guided process to build trust with students. Your progress is saved as you move through each step.</p></header>
  <section className={"rounded-xl border p-4 "+(status==="rejected"?"border-orange-200 bg-orange-50":"border-slate-200 bg-white")}><div className="flex items-start gap-3"><span className={"rounded-lg p-2 "+(status==="rejected"?"bg-orange-100 text-orange-700":"bg-blue-50 text-[#1765C0]")}>{status==="rejected"?<AlertTriangle className="h-4 w-4"/>:<FileCheck2 className="h-4 w-4"/>}</span><div><p className="text-sm font-semibold text-[#14263D]">{status==="rejected"?"Action required · Update your application":"Draft · Verification not submitted"}</p><p className="mt-1 text-xs leading-5 text-slate-600">{status==="rejected"?(q.data?.rejection_reason||"Update the requested information and resubmit."):"Complete the four steps below, save your progress, and submit when everything is ready."}</p></div></div></section>
  <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
   <div className="mb-5 flex items-center justify-between"><div><p className="text-sm font-semibold text-[#14263D]">Owner verification</p><p className="text-xs text-slate-500">Step {step+1} of 4</p></div><span className="text-xs font-semibold text-[#1765C0]">{Math.round((step+1)*25)}% complete</span></div>
   <div className="mb-6 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#1765C0] transition-all" style={{width:((step+1)*25)+"%"}}/></div>
   <div className="mb-7 grid grid-cols-4 gap-2">{STEPS.map((s,i)=><button key={s} type="button" onClick={()=>{if(i<step)setStep(i);}} className={"min-w-0 text-left "+(i<=step?"text-[#1765C0]":"text-slate-400")}><span className={"flex h-8 w-8 items-center justify-center rounded-full border text-xs font-semibold "+(i<step?"border-[#1765C0] bg-[#1765C0] text-white":i===step?"border-[#1765C0] bg-blue-50":"border-slate-200 bg-white")}>{i<step?<Check className="h-4 w-4"/>:i+1}</span><span className="mt-2 hidden text-xs font-semibold sm:block">{s}</span></button>)}</div>
   {step===0&&<><div className="mb-6"><p className="text-[11px] font-semibold uppercase tracking-widest text-[#1765C0]">Step 01 · Your identity</p><h2 className="mt-1 text-xl font-semibold text-[#14263D]">Let’s get to know you.</h2><p className="mt-1 text-sm text-slate-500">Enter details exactly as they appear on your government ID.</p></div><div className="grid gap-4 sm:grid-cols-2">
    <Field label="Full legal name" required><input className={input} value={k.personal.full_name} onChange={e=>{patch("personal",{full_name:e.target.value});if(!k.business.legal_name||k.business.host_type==="individual")patch("business",{legal_name:e.target.value});}} placeholder="As printed on your ID"/></Field>
    <Field label="Date of birth" required><input type="date" className={input} value={k.personal.dob} onChange={e=>patch("personal",{dob:e.target.value})}/></Field>
    <Field label="Profile photograph" hint="Clear, recent headshot. JPG, PNG or WEBP."><DocUpload label="Owner photograph / selfie" hint="Face clearly visible · Max 8 MB" imageOnly purpose="kyc_doc" required value={k.docs.photo} onChange={id=>patch("docs",{photo:id})} testid="kyc-doc-photo"/></Field>
    <Field label="Mobile number" required><input className={input} value={k.personal.phone} onChange={e=>patch("personal",{phone:e.target.value})} placeholder="+91 98765 43210"/></Field>
    <Field label="Email address" required><input type="email" className={input} value={k.personal.email||me?.profile.email||""} onChange={e=>patch("personal",{email:e.target.value})} placeholder="you@example.com"/></Field>
    <Field label="Alternate phone"><input className={input} value={k.personal.alt_phone} onChange={e=>patch("personal",{alt_phone:e.target.value})} placeholder="Optional contact"/></Field>
    <Field label="Residential address" required><input className={input} value={k.address.line1} onChange={e=>patch("address",{line1:e.target.value})} placeholder="House / flat, street and locality"/></Field>
    <Field label="State" required><select className={input} value={k.address.state} onChange={e=>patch("address",{state:e.target.value,district:"",city:""})}><option value="">Select state</option>{STATES.map(s=><option key={s}>{s}</option>)}</select></Field>
    <Field label="District"><select className={input} value={k.address.district} onChange={e=>patch("address",{district:e.target.value,city:e.target.value==="__other"?"":cityFromDistrict(e.target.value)})}><option value="">Select district</option>{districtList.map(d=><option key={d}>{d}</option>)}<option value="__other">Other</option></select></Field>
    <Field label="City / town" required><input className={input} value={k.address.city} onChange={e=>patch("address",{city:e.target.value})}/></Field>
    <Field label="PIN code" required><input inputMode="numeric" className={input} value={k.address.pincode} onChange={e=>patch("address",{pincode:e.target.value.replace(/\D/g,"").slice(0,6)})} placeholder="6-digit PIN code"/></Field>
   </div></>}
   {step===1&&<><div className="mb-6"><p className="text-[11px] font-semibold uppercase tracking-widest text-[#1765C0]">Step 02 · Hosting profile</p><h2 className="mt-1 text-xl font-semibold text-[#14263D]">Tell us about your place.</h2><p className="mt-1 text-sm text-slate-500">Solo owners can complete this step without company registration or corporate filings.</p></div><div className="mb-5 grid gap-3 sm:grid-cols-2"><button type="button" onClick={()=>patch("business",{host_type:"individual",legal_name:k.personal.full_name})} className={"rounded-xl border p-4 text-left "+(k.business.host_type==="individual"?"border-[#1765C0] bg-blue-50 ring-1 ring-[#1765C0]":"border-slate-200")}><b className="text-sm text-[#14263D]">Individual host / Solo owner</b><p className="mt-1 text-xs text-slate-500">Hosting students in your own name.</p></button><button type="button" onClick={()=>patch("business",{host_type:"registered_business"})} className={"rounded-xl border p-4 text-left "+(k.business.host_type==="registered_business"?"border-[#1765C0] bg-blue-50 ring-1 ring-[#1765C0]":"border-slate-200")}><b className="text-sm text-[#14263D]">Registered business</b><p className="mt-1 text-xs text-slate-500">For a registered hosting business.</p></button></div><div className="grid gap-4 sm:grid-cols-2">
    <Field label="Hostel / PG / home brand name" required><input className={input} value={k.business.brand_name} onChange={e=>patch("business",{brand_name:e.target.value})} placeholder="e.g. Scholar’s Den"/></Field>
    <Field label="Operating since" hint="Year you started hosting"><input type="number" min="1900" max={new Date().getFullYear()} className={input} value={k.business.operating_since.slice(0,4)} onChange={e=>patch("business",{operating_since:e.target.value.slice(0,4)})} placeholder="2022"/></Field>
    <Field label="Support email"><input type="email" className={input} value={k.business.business_email} onChange={e=>patch("business",{business_email:e.target.value})} placeholder="support@example.com"/></Field>
    <Field label="Alternate phone"><input className={input} value={k.personal.alt_phone} onChange={e=>patch("personal",{alt_phone:e.target.value})} placeholder="Optional contact"/></Field>
    <Field label="Short host introduction"><textarea rows={4} className={input} value={k.business.description} onChange={e=>patch("business",{description:e.target.value})} placeholder="A short introduction about you and your hosting style (optional)."/></Field>
   </div>{k.business.host_type==="registered_business"&&<div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4"><p className="mb-3 text-sm font-semibold">Registered business details</p><div className="grid gap-4 sm:grid-cols-2"><Field label="Legal business name" required><input className={input} value={k.business.legal_name} onChange={e=>patch("business",{legal_name:e.target.value})}/></Field><Field label="Trade licence number"><input className={input} value={k.business.trade_license} onChange={e=>patch("business",{trade_license:e.target.value})}/></Field></div></div>}<div className="mt-5 rounded-xl border border-slate-200 p-4"><label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={!!k.business.gst_registered} onChange={e=>patch("business",{gst_registered:e.target.checked,gstin:e.target.checked?k.business.gstin:""})} className="mt-0.5 h-4 w-4 accent-[#1765C0]"/><span><b className="block text-sm">I am GST registered</b><span className="text-xs text-slate-500">Enable only if you have an active GST registration.</span></span></label>{k.business.gst_registered&&<div className="mt-4"><Field label="GSTIN" required><input className={input} value={k.business.gstin} onChange={e=>patch("business",{gstin:e.target.value.toUpperCase().slice(0,15)})} placeholder="15-character GSTIN"/></Field><p className="mt-2 text-xs text-slate-500">Upload the GST certificate in the next step.</p></div>}</div>{k.business.host_type==="individual"&&<p className="mt-4 rounded-lg bg-blue-50 p-3 text-xs leading-5 text-blue-900">No company registration is required for an individual host. Your legal name is used as your host identity; GST and trade licence details are requested only when applicable.</p>}</>}
   {step===2&&<><div className="mb-6"><p className="text-[11px] font-semibold uppercase tracking-widest text-[#1765C0]">Step 03 · Secure verification</p><h2 className="mt-1 text-xl font-semibold text-[#14263D]">Verify your identity.</h2><p className="mt-1 text-sm text-slate-500">Documents are private and accessible only to you and authorised verification staff.</p></div><div className="grid gap-4 sm:grid-cols-2">
    <Field label="Primary government ID" required><select className={input} value={k.identity.id_type} onChange={e=>patch("identity",{id_type:e.target.value as KycIn["identity"]["id_type"],id_number:""})}>{Object.entries(ID_LABEL).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
    <Field label={ID_LABEL[k.identity.id_type]+" number"} required><input className={input} value={k.identity.id_number} onChange={e=>patch("identity",{id_number:e.target.value.toUpperCase()})} placeholder={k.identity.id_type==="aadhaar"?"12-digit Aadhaar number":"Enter document number"}/></Field>
    <DocUpload label="Government ID · Front" hint="Front side image or PDF · Max 8 MB" purpose="kyc_doc" required value={k.docs.id_proof_front||k.docs.id_proof} onChange={id=>patch("docs",{id_proof_front:id,id_proof:""})} testid="kyc-doc-id-front"/>
    <DocUpload label="Government ID · Back" hint="Back side image or PDF · Max 8 MB" purpose="kyc_doc" required value={k.docs.id_proof_back||k.docs.id_proof} onChange={id=>patch("docs",{id_proof_back:id,id_proof:""})} testid="kyc-doc-id-back"/>
    <Field label="PAN number" required><input className={input} value={k.identity.pan_number} onChange={e=>patch("identity",{pan_number:e.target.value.toUpperCase().slice(0,10)})} placeholder="ABCDE1234F"/></Field>
    <DocUpload label="PAN card" hint="Clear image or PDF" purpose="kyc_doc" required value={k.docs.pan_card} onChange={id=>patch("docs",{pan_card:id})} testid="kyc-doc-pan"/>
    {k.business.gst_registered&&<DocUpload label="GST certificate" hint="Required because GST registration is enabled" purpose="kyc_doc" required value={k.docs.business_doc} onChange={id=>patch("docs",{business_doc:id})} testid="kyc-doc-business"/>}
    {k.business.host_type==="registered_business"&&!k.business.gst_registered&&<DocUpload label="Trade licence / business proof" hint="Optional supporting document" purpose="kyc_doc" value={k.docs.business_doc} onChange={id=>patch("docs",{business_doc:id})} testid="kyc-doc-business"/>}
   </div><div className="mt-5 flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50/70 p-4"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#1765C0]"/><p className="text-xs leading-5 text-slate-600">Identity and PAN numbers are masked on your profile. Property ownership deeds, electricity bills and rent agreements are collected separately when you add a property.</p></div></>}
   {step===3&&<><div className="mb-6"><p className="text-[11px] font-semibold uppercase tracking-widest text-[#1765C0]">Step 04 · Final review</p><h2 className="mt-1 text-xl font-semibold text-[#14263D]">Review your information.</h2><p className="mt-1 text-sm text-slate-500">Check the details below. Use Edit to return to any section.</p></div><div className="grid gap-4 lg:grid-cols-2"><section className="rounded-xl border border-slate-200 p-4"><div className="mb-2 flex justify-between"><b className="text-sm">Personal information</b><button onClick={()=>setStep(0)} className="text-xs font-semibold text-[#1765C0]">Edit</button></div><Summary label="Legal name" value={k.personal.full_name}/><Summary label="Date of birth" value={k.personal.dob}/><Summary label="Phone / email" value={k.personal.phone+" · "+k.personal.email}/><Summary label="Address" value={[k.address.line1,k.address.city,k.address.district,k.address.state,k.address.pincode].filter(Boolean).join(", ")}/></section><section className="rounded-xl border border-slate-200 p-4"><div className="mb-2 flex justify-between"><b className="text-sm">Host information</b><button onClick={()=>setStep(1)} className="text-xs font-semibold text-[#1765C0]">Edit</button></div><Summary label="Host type" value={k.business.host_type==="individual"?"Individual host / Solo owner":"Registered business"}/><Summary label="Brand name" value={k.business.brand_name}/><Summary label="Operating since" value={k.business.operating_since}/><Summary label="GST" value={k.business.gst_registered?k.business.gstin:"Not registered / not applicable"}/></section></div><section className="mt-4 rounded-xl border border-slate-200 p-4"><div className="mb-3 flex justify-between"><b className="text-sm">Document checklist</b><button onClick={()=>setStep(2)} className="text-xs font-semibold text-[#1765C0]">Edit documents</button></div><div className="grid gap-2 sm:grid-cols-2">{[["Profile photograph",!!k.docs.photo],["Government ID front",!!(k.docs.id_proof_front||k.docs.id_proof)],["Government ID back",!!(k.docs.id_proof_back||k.docs.id_proof)],["PAN card",!!k.docs.pan_card],...(k.business.gst_registered?[["GST certificate",!!k.docs.business_doc] as [string,boolean]]:[])].map(([label,ok])=><p key={String(label)} className="flex items-center gap-2 text-xs"><span className={ok?"text-emerald-600":"text-orange-600"}>{ok?<CheckCircle2 className="h-4 w-4"/>:<AlertTriangle className="h-4 w-4"/>}</span><span>{label}</span><b className={"ml-auto "+(ok?"text-emerald-700":"text-orange-700")}>{ok?"Uploaded":"Missing"}</b></p>)}</div></section>{missing.length>0&&<p className="mt-4 rounded-lg bg-orange-50 p-3 text-xs text-orange-800">Still required: {missing.join(", ")}</p>}<label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-4"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#1765C0]"/><span className="text-xs leading-5 text-slate-600">I confirm that the information and documents provided are accurate and belong to me. I consent to Residential Nexus reviewing these details for owner identity verification.</span></label></>}
   <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5"><div className="flex gap-2">{step>0&&<button type="button" onClick={()=>setStep(s=>Math.max(0,s-1))} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700"><ArrowLeft className="h-4 w-4"/>Back</button>}<button type="button" onClick={()=>save.mutate()} disabled={save.isPending} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">{save.isPending?"Saving…":"Save draft"}</button></div>{step<3?<button type="button" onClick={()=>void continueStep()} disabled={save.isPending} className="inline-flex items-center gap-2 rounded-lg bg-[#1765C0] px-5 py-2.5 text-sm font-semibold text-white">Save & continue <ArrowRight className="h-4 w-4"/></button>:<button type="button" onClick={()=>{if(!consent){toast.error("Please confirm the declaration before submitting");return;}if(missing.length){toast.error("Please complete: "+missing.join(", "));return;}submit.mutate();}} disabled={submit.isPending} className="inline-flex items-center gap-2 rounded-lg bg-[#1765C0] px-5 py-2.5 text-sm font-semibold text-white"><ShieldCheck className="h-4 w-4"/>{submit.isPending?"Submitting…":"Submit for verification"}</button>}</div>
  </div><p className="text-center text-xs text-slate-400">Your progress is saved securely. You can return later to finish your application.</p>
 </div>;
}
