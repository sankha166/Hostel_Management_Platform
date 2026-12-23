import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, Building2, Check, CheckCircle2, Clock, FileCheck2, Lock, Pencil, Plus, ShieldCheck, UserRound, MapPin } from "lucide-react";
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
 docs:{photo:"",id_proof:"",id_proof_front:"",id_proof_back:"",pan_card:"",business_doc:"",trade_license_doc:""}
};
const STEPS=["Personal information","Host & business info","Identity & documents","Review & submit"];
const STEP_HINTS=["Identity and contact details","Brand and hosting details","Upload ID and PAN documents","Check and submit for approval"];
const HOST_LABEL={individual:"Individual Host / Solo Owner",registered_business:"Residential Business / Company"} as const;
const ID_RULES={aadhaar:/^[2-9][0-9]{3}\s?[0-9]{4}\s?[0-9]{4}$/,passport:/^[A-Z][0-9]{7}$/,driving_license:/^[A-Z]{2}[0-9]{2}[\s-]?[0-9]{4,11}$/,voter_id:/^[A-Z]{3}[0-9]{7}$/};
const EMAIL_RE=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const today=()=>new Date().toISOString().slice(0,10);
const hostLabel=(k:KycIn)=>HOST_LABEL[k.business.host_type||"individual"];
function addressText(k:KycIn){return [k.address.line1,k.address.city,k.address.district,k.address.state,k.address.pincode].filter(Boolean).join(", ");}
function SectionHeading({icon,title,description}:{icon:React.ReactNode;title:string;description?:string}){
 return <div className="mb-5 flex items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-lav-3 text-violet-brand">{icon}</span><div className="min-w-0"><h2 className="text-xl font-semibold tracking-tight text-ink">{title}</h2>{description&&<p className="mt-1 text-sm leading-5 text-ink-2">{description}</p>}</div></div>;
}
function documentRows(k:KycIn):[string,boolean][]{
 return [["Profile photograph",!!k.docs.photo],["Government ID front",!!k.docs.id_proof_front],["Government ID back",!!k.docs.id_proof_back],["PAN card",!!k.docs.pan_card],...(k.business.gst_registered?[["GST certificate",!!k.docs.business_doc] as [string,boolean]]:[])];
}
function Field({label,children,hint,required}:{label:string;children:React.ReactNode;hint?:string;required?:boolean}){
 return <label className="block min-w-0 text-[13px] font-medium text-ink">{label}{required&&<span className="text-red-600"> *</span>}<div className="mt-2">{children}</div>{hint&&<span className="mt-1.5 block text-xs font-normal leading-5 text-ink-2">{hint}</span>}</label>;
}
function Summary({label,value}:{label:string;value:React.ReactNode}){
 return <div className="flex flex-wrap justify-between gap-2 border-b border-line py-2.5 last:border-0"><span className="text-xs text-ink-2">{label}</span><span className="min-w-0 max-w-[68%] break-words text-right text-sm font-medium text-ink">{value||"—"}</span></div>;
}
function mask(v:string){
 if(!v)return "Not provided";
 const x=v.replace(/\s/g,"");
 return "•".repeat(Math.max(4,x.length-4))+x.slice(-4);
}
function usePrivateImage(id:string){
 return useQuery({queryKey:["owner-profile-image",id],queryFn:()=>apiBlobUrl("/files/"+id),enabled:!!id,staleTime:Infinity});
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
 const q=useQuery({queryKey:["owner-kyc"],queryFn:()=>apiGet<Kyc>("/owner/kyc")});
 const props=useQuery({queryKey:["owner-props"],queryFn:()=>apiGet<OwnerProperty[]>("/owner/properties")});
 const [k,setK]=useState<KycIn>(EMPTY);
 const [step,setStep]=useState(0);
 const [consent,setConsent]=useState(false);
 const [editRejected,setEditRejected]=useState(false);
 const [furthest,setFurthest]=useState(0);
 const [ready,setReady]=useState(false);
 const [busyUploads,setBusyUploads]=useState(0);
 const loadedOwner=useRef<string|null>(null);
 const registeredEmail=me?.profile.email||q.data?.personal.email||"";
 const status=q.data?.status||"draft";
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
 const photo=usePrivateImage(k.docs.photo);
 const patch=<S extends keyof KycIn>(section:S,value:Partial<KycIn[S]>)=>{setConsent(false);setK(old=>({...old,[section]:{...old[section],...value}}));};
 const payload=():KycIn=>({...k,personal:{...k.personal,email:registeredEmail},business:{...k.business,legal_name:k.business.host_type==="individual"?k.personal.full_name.trim():k.business.legal_name.trim(),gstin:k.business.gst_registered?k.business.gstin.trim().toUpperCase():""},identity:{...k.identity,id_number:k.identity.id_number.trim().toUpperCase(),pan_number:k.identity.pan_number.trim().toUpperCase()},docs:{...k.docs,business_doc:k.business.gst_registered?k.docs.business_doc:"",id_proof:k.docs.id_proof_front||k.docs.id_proof_back?"":k.docs.id_proof}});
 const refresh=()=>["me","notifications","owner-props"].forEach(key=>queryClient.invalidateQueries({queryKey:[key]}));
 const save=useMutation({mutationFn:()=>apiPut<Kyc>("/owner/kyc",payload()),onSuccess:data=>{queryClient.setQueryData(["owner-kyc"],data);toast.success("Draft saved");refresh();},onError:e=>toast.error(errMsg(e))});
 const submit=useMutation({
  mutationFn:async()=>{
   await apiPut<Kyc>("/owner/kyc",payload());
   return apiPost<Kyc>("/owner/kyc/submit",{consent});
  },
  onSuccess:data=>{queryClient.setQueryData(["owner-kyc"],data);toast.success("Submitted for verification");setEditRejected(false);setStep(0);setFurthest(0);setConsent(false);refresh();},
  onError:e=>{toast.error(errMsg(e));}
 });
 const busy=save.isPending||submit.isPending||busyUploads>0;
 const uploadBusy=(active:boolean)=>setBusyUploads(n=>Math.max(0,n+(active?1:-1)));
 const effectiveK={...k,personal:{...k.personal,email:registeredEmail}};
 const missing=errors(effectiveK);
 const completedPercent=Math.min(75,Math.round([0,1,2].filter(i=>i<furthest&&stepErrors(effectiveK,i).length===0).length/4*100));
 const goTo=(i:number)=>{setStep(i);window.scrollTo({top:0,behavior:"smooth"});};
 const selectHost=(type:NonNullable<KycIn["business"]["host_type"]>)=>{
  if(type===(k.business.host_type||"individual"))return;
  patch("business",{host_type:type,legal_name:type==="individual"?k.personal.full_name:""});
  setFurthest(0);goTo(0);
 };
 const continueStep=async()=>{
  const m=stepErrors(effectiveK,step);if(m.length){toast.error("Please complete: "+m.join(", "));return;}
  try{await save.mutateAsync();setFurthest(s=>Math.max(s,step+1));goTo(Math.min(3,step+1));}catch{/* API error shown by mutation */}
 };
 const list=props.data||[];
 const rooms=list.reduce((n,p)=>n+p.rooms_count,0);
 const beds=list.reduce((n,p)=>n+p.beds_total,0);
 const rating=list.length?(list.reduce((n,p)=>n+p.rating,0)/list.length).toFixed(1):"—";
 const submitted=q.data?.submitted_at;
 const reviewed=q.data?.reviewed_at;
 const districtList=INDIA[k.address.state]||[];
 if(!ready||!me||!q.data){return <div className="rounded-xl border border-line bg-white p-6"><h1 className="text-xl font-semibold text-ink">Owner Verification (KYC)</h1><p className="mt-2 text-sm text-ink-2">{q.isError?"Unable to load your verification. Please try again.":"Loading your verification details…"}</p>{q.isError&&<button onClick={()=>q.refetch()} className="mt-3 rounded-lg bg-violet-brand px-4 py-2 text-sm text-white">Retry</button>}</div>;}

 if(dashboard){
  const title=status==="verified"?"Residential Nexus Verified Host":status==="pending"?"Your application is under review":"A few changes are required";
  const body=status==="verified"?"Your owner identity verification is approved. Each property still goes through its own listing review.":status==="pending"?"Your details and documents have been submitted. Our verification team will update you after review.":"Review the feedback below, correct your details and submit again.";
  return <div className="mx-auto max-w-7xl space-y-5">
   <header className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs text-slate-400">Portal / My Account / Owner Profile</p><h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Your host profile</h1><p className="mt-1 text-sm text-slate-500">Your identity, verification progress and property portfolio.</p></div>{status==="rejected"?<button onClick={()=>{setEditRejected(true);setStep(0);}} className="inline-flex items-center gap-2 rounded-lg bg-violet-brand px-4 py-2.5 text-sm font-semibold text-white"><Pencil className="h-4 w-4"/>Update & resubmit</button>:status==="verified"?<span className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800"><BadgeCheck className="h-4 w-4"/>Verified Host</span>:null}</header>
   <section className={"rounded-2xl border p-5 sm:p-6 "+(status==="verified"?"border-emerald-200 bg-emerald-50/70":status==="pending"?"border-amber-200 bg-amber-50/70":"border-orange-200 bg-orange-50/70")} data-testid="owner-verification-status">
    <div className="flex items-start gap-4"><span className={"flex h-12 w-12 shrink-0 items-center justify-center rounded-xl "+(status==="verified"?"bg-emerald-100 text-emerald-700":status==="pending"?"bg-amber-100 text-amber-700":"bg-orange-100 text-orange-700")}>{status==="verified"?<ShieldCheck className="h-6 w-6"/>:status==="pending"?<Clock className="h-6 w-6"/>:<AlertTriangle className="h-6 w-6"/>}</span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold text-ink">{title}</h2><Pill tone={statusTone(status)}>{status==="pending"?"Under review":status==="verified"?"Verified":"Action required"}</Pill></div><p className="mt-1 text-sm leading-6 text-slate-600">{body}</p>{status==="verified"&&<p className="mt-3 inline-flex rounded-lg bg-white px-3 py-2 text-xs font-semibold text-emerald-800">Host ID: {q.data?.host_code||"Pending assignment"}</p>}{status==="pending"&&<p className="mt-3 text-xs font-medium text-amber-800">Submitted {fmtDate(submitted)}</p>}{status==="rejected"&&<p className="mt-3 rounded-lg border border-orange-200 bg-white p-3 text-sm text-orange-900"><b>Admin feedback:</b> {q.data?.rejection_reason}</p>}</div></div>
   </section>
   <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[[list.length,"Total properties"],[rooms,"Total rooms"],[beds,"Total beds"],[rating,"Host rating"]].map(([v,l])=><div key={String(l)} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs text-slate-500">{l}</p><p className="mt-1 text-2xl font-semibold text-ink">{v}</p></div>)}</div>
   <div className="grid gap-5 lg:grid-cols-2">
    <section className="rounded-xl border border-line bg-white p-5 shadow-sm"><div className="flex items-center gap-3 border-b border-slate-100 pb-4">{photo.data?<img src={photo.data} alt="Owner" className="h-16 w-16 rounded-full object-cover"/>:<span className="flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-lg font-semibold text-violet-brand">{initials(k.personal.full_name||me?.profile.full_name||"?")}</span>}<div className="min-w-0"><h2 className="truncate text-lg font-semibold text-ink">{k.personal.full_name||me?.profile.full_name}</h2><p className="text-xs text-slate-500">{k.business.brand_name||"Individual host"}</p><p className="truncate text-xs text-slate-500">{registeredEmail}</p></div></div><Summary label="Mobile" value={k.personal.phone}/><Summary label="Date of birth" value={k.personal.dob}/><Summary label="Address" value={[k.address.line1,k.address.city,k.address.district,k.address.state,k.address.pincode].filter(Boolean).join(", ")}/></section>
    <section className="rounded-xl border border-line bg-white p-5 shadow-sm"><h2 className="mb-3 font-semibold text-ink">Host details</h2><Summary label="Brand name" value={k.business.brand_name}/><Summary label="Host type" value={hostLabel(k)}/><Summary label="Operating since" value={k.business.operating_since}/><Summary label="Support email" value={k.business.business_email}/><Summary label="GST registration" value={k.business.gst_registered?(mask(k.business.gstin)):"Not registered / not applicable"}/><Summary label="Host introduction" value={k.business.description}/><Summary label="Alternate phone" value={k.personal.alt_phone}/>{k.business.host_type==="registered_business"&&<Summary label="Legal business name" value={k.business.legal_name}/>}<Summary label="Trade licence" value={k.business.trade_license}/></section>
    <section className="rounded-xl border border-line bg-white p-5 shadow-sm lg:col-span-2"><h2 className="font-semibold text-ink">Identity & documents</h2><p className="mt-1 text-xs text-slate-500">Sensitive numbers are masked in your profile. Uploaded documents remain private.</p><Summary label={ID_LABEL[k.identity.id_type]+" number"} value={mask(k.identity.id_number)}/><Summary label="PAN number" value={mask(k.identity.pan_number)}/><div className="mt-3 flex flex-wrap gap-x-5 gap-y-3 rounded-xl bg-slate-50 p-3"><DocLink id={k.docs.photo} label="Profile photo" testid="owner-doc-photo"/><DocLink id={k.docs.id_proof_front||k.docs.id_proof} label="ID front" testid="owner-doc-id-front"/><DocLink id={k.docs.id_proof_back||k.docs.id_proof} label="ID back" testid="owner-doc-id-back"/><DocLink id={k.docs.pan_card} label="PAN card" testid="owner-doc-pan"/>{k.docs.business_doc&&<DocLink id={k.docs.business_doc} label={k.business.gst_registered?"GST certificate":"Business proof"} testid="owner-doc-business"/>}{k.docs.trade_license_doc&&<DocLink id={k.docs.trade_license_doc} label="Trade licence" testid="owner-doc-trade"/>}</div></section>
   </div>
   <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex items-center justify-between"><div><h2 className="font-semibold text-ink">Verification timeline</h2><p className="mt-1 text-xs text-slate-500">Owner-level identity verification history.</p></div><FileCheck2 className="h-5 w-5 text-violet-brand"/></div><div className="grid gap-4 sm:grid-cols-3"><div className="flex gap-3"><CheckCircle2 className="h-5 w-5 text-violet-brand"/><div><p className="text-sm font-medium">Profile created</p><p className="text-xs text-slate-500">{me?.profile.joined_at?fmtDate(me.profile.joined_at):"Account active"}</p></div></div><div className="flex gap-3"><Clock className="h-5 w-5 text-violet-brand"/><div><p className="text-sm font-medium">Submitted for review</p><p className="text-xs text-slate-500">{submitted?fmtDate(submitted):"Not submitted"}</p></div></div><div className="flex gap-3"><ShieldCheck className="h-5 w-5 text-violet-brand"/><div><p className="text-sm font-medium">{status==="verified"?"Approved":status==="rejected"?"Changes requested":"Admin decision"}</p><p className="text-xs text-slate-500">{reviewed?fmtDate(reviewed):"Awaiting review"}</p></div></div></div></section>
   <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-semibold text-ink">Associated properties</h2><p className="mt-1 text-xs text-slate-500">Each property has a separate document and listing review.</p></div>{status==="verified"&&<Link to="/owner/properties/new" className="inline-flex items-center gap-1 rounded-lg bg-violet-brand px-3 py-2 text-xs font-semibold text-white"><Plus className="h-3.5 w-3.5"/>Add property</Link>}</div>{list.length===0?<Empty icon={<Building2 className="h-5 w-5"/>} title="No properties yet" hint={status==="verified"?"Your first property will appear here.":"Property listings become available after owner verification."}/>:<div className="divide-y divide-slate-100">{list.map(p=><Link key={p.id} to={"/owner/properties/"+p.id} className="flex flex-wrap items-center gap-3 py-3"><img src={p.images[0]||FALLBACK_IMG} alt="" className="h-14 w-16 rounded-lg object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{p.name}</p><p className="text-xs text-slate-500">{p.city} · {p.rooms_count} rooms · {p.beds_total} beds</p></div><Pill tone={statusTone(p.status)}>{p.status.replace("_"," ")}</Pill></Link>)}</div>}</section>
  </div>;
 }
 const individual=k.business.host_type!=="registered_business";
 const title=individual?"Host & property information":"Business & property information";
 return <div className="mx-auto max-w-7xl space-y-5">
  <header className="flex flex-wrap items-center justify-between gap-4">
   <div><h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Owner Verification (KYC)</h1><p className="mt-1 text-sm leading-6 text-ink-2">Verify your identity to list properties and welcome students on Residential Nexus.</p></div>
   <div className="flex items-center gap-2.5 rounded-lg border border-line bg-white px-4 py-3 text-xs text-ink-2"><ShieldCheck className="h-5 w-5 shrink-0 text-violet-brand"/><div><p className="font-semibold text-ink">Private verification</p><p>Documents are only accessible to you and authorised staff.</p></div></div>
  </header>
  <section className="rounded-xl border border-line bg-white p-4 sm:p-5" aria-label="Host type" data-testid="kyc-host-type">
   <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-base font-semibold text-ink">Choose your host type</h2><p className="mt-1 text-xs text-ink-2">Select how you operate your accommodation. Your verification requirements will adapt.</p></div><Pill tone={statusTone(status)}>{status==="rejected"?"Action required":"Draft"}</Pill></div>
   <div role="radiogroup" aria-label="Choose your host type" className="grid gap-3 sm:grid-cols-2">
    {(["individual","registered_business"] as const).map(type=>{
     const selected=(k.business.host_type||"individual")===type;
     return <label key={type} className={"relative flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors focus-within:ring-2 focus-within:ring-violet-brand/30 "+(selected?"border-violet-brand bg-lav-3 ring-1 ring-violet-brand":"border-line hover:border-violet-brand/60")}>
      <input type="radio" name="host-type" checked={selected} onChange={()=>selectHost(type)} disabled={busy} className="mt-1 h-4 w-4 shrink-0 accent-[#1765C0]" data-testid={"host-type-"+type}/>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-white text-violet-brand">{type==="individual"?<UserRound className="h-5 w-5"/>:<Building2 className="h-5 w-5"/>}</span>
      <span className="min-w-0"><span className="block text-sm font-semibold text-ink">{HOST_LABEL[type]}</span><span className="mt-1 block text-xs leading-5 text-ink-2">{type==="individual"?"For owners hosting students in their own name. Personal ID and PAN; GST only if registered.":"For registered hostel, PG or accommodation companies. Includes legal business details and applicable registrations."}</span></span>
     </label>;
    })}
   </div>
   {status==="rejected"&&<div className="mt-4 flex gap-2 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/><p><strong>Admin feedback:</strong> {q.data.rejection_reason||"Update the requested information and resubmit."}</p></div>}
  </section>
  <div className="grid items-start gap-5 xl:grid-cols-[230px_minmax(0,1fr)]">
   <aside className="min-w-0 rounded-xl border border-line bg-white p-4 sm:p-5 xl:sticky xl:top-20">
    <div className="flex justify-between gap-2"><h2 className="text-sm font-semibold text-ink">Verification progress</h2><span className="text-xs text-ink-2">{completedPercent}%</span></div>
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-lav-3"><div className="h-full rounded-full bg-violet-brand transition-all" style={{width:completedPercent+"%"}}/></div>
    <p className="mt-2 text-xs text-ink-2">Step {step+1} of 4</p>
    <nav aria-label="Verification steps" className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-1">
     {STEPS.map((label,i)=>{
      const done=i<3&&stepErrors(effectiveK,i).length===0&&i<furthest;
      return <button key={label} type="button" disabled={busy||i>furthest} aria-current={i===step?"step":undefined} onClick={()=>goTo(i)} className={"flex min-w-0 items-start gap-2.5 rounded-lg p-2.5 text-left "+(i===step?"bg-lav-3 text-violet-brand":"text-ink")+" disabled:cursor-not-allowed"}>
       <span className={"flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold "+(i===step?"border-violet-brand bg-violet-brand text-white":done?"border-emerald-600 bg-emerald-600 text-white":"border-line text-ink-2")}>{done&&i!==step?<Check className="h-3.5 w-3.5"/>:i+1}</span>
       <span className="min-w-0"><span className="block text-xs font-semibold leading-5">{i===1?(individual?"Host & property info":"Business & property info"):label}</span><span className="mt-0.5 hidden text-xs leading-5 text-ink-2 xl:block">{STEP_HINTS[i]}</span></span>
      </button>;
     })}
    </nav>
    <div className="mt-5 hidden rounded-lg bg-lav-3 p-3.5 xl:block"><div className="flex items-center gap-2 text-sm font-semibold text-ink"><ShieldCheck className="h-5 w-5 shrink-0 text-violet-brand"/>Why verify?</div><div className="mt-3 space-y-2 text-xs leading-5 text-ink-2">{["List and manage properties","Build trust with students","Earn your Verified Host badge"].map(label=><p key={label} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/>{label}</p>)}</div></div>
   </aside>
   <section className="@container min-w-0 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-6">
    <fieldset disabled={save.isPending||submit.isPending||busyUploads>0} className="min-w-0">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs"><span className="rounded-full bg-lav-3 px-3 py-1.5 font-medium text-violet-brand">Step {step+1} of 4</span><span className="flex items-center gap-1.5 text-ink-2">{individual?<UserRound className="h-4 w-4"/>:<Building2 className="h-4 w-4"/>}{hostLabel(k)}</span></div>
    {step===0&&<>
     <SectionHeading icon={<UserRound className="h-5 w-5"/>} title="Personal information" description="Enter details exactly as they appear on your government ID."/>
     <div className="grid items-start gap-5 @min-[680px]:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
      <div className="rounded-xl border border-line bg-lav-3/40 p-3.5">
       <div className="mb-3 flex items-center gap-3">{photo.data?<img src={photo.data} alt="Your profile photograph" className="h-16 w-16 shrink-0 rounded-lg object-cover"/>:<span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-lav-3 text-violet-brand"><UserRound className="h-8 w-8"/></span>}<div><p className="text-sm font-medium text-ink">Profile photograph <span className="text-red-600">*</span></p><p className="mt-1 text-xs text-ink-2">Clear, recent front-facing headshot.</p></div></div>
       <DocUpload label="Upload photo" hint="JPG, PNG, WEBP · Max 8 MB" imageOnly purpose="kyc_doc" required value={k.docs.photo} onChange={id=>patch("docs",{photo:id})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-photo"/>
      </div>
      <div className="grid gap-4 @min-[460px]:grid-cols-2">
       <Field label="Full legal name" required><input autoComplete="name" className={input} value={k.personal.full_name} onChange={e=>patch("personal",{full_name:e.target.value})} placeholder="As printed on your ID"/></Field>
       <Field label="Date of birth" required><input type="date" max={today()} className={input} value={k.personal.dob} onChange={e=>patch("personal",{dob:e.target.value})}/></Field>
       <Field label="Mobile number" required><input type="tel" autoComplete="tel" className={input} value={k.personal.phone} onChange={e=>patch("personal",{phone:e.target.value})} placeholder="+91 98765 43210"/></Field>
       <Field label="Registered email" required hint="This is your sign-in email and cannot be changed here."><div className="relative"><input type="email" readOnly aria-readonly="true" className={input+" read-only:bg-lav-3 read-only:text-ink-2 pr-10"} value={registeredEmail} data-testid="kyc-registered-email"/><Lock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-2"/></div></Field>
      </div>
     </div>
     <div className="mt-6 border-t border-line pt-5"><SectionHeading icon={<MapPin className="h-5 w-5"/>} title="Residential address" description="Your current home address, not your property's listing address."/></div>
     <div className="grid gap-4 @min-[420px]:grid-cols-2 @min-[780px]:grid-cols-4">
      <div className="@min-[420px]:col-span-2 @min-[780px]:col-span-4"><Field label="Address (house / street / locality)" required><input autoComplete="street-address" className={input} value={k.address.line1} onChange={e=>patch("address",{line1:e.target.value})} placeholder="House / flat, street and locality"/></Field></div>
      <Field label="State" required><select className={input} value={k.address.state} onChange={e=>patch("address",{state:e.target.value,district:"",city:""})}><option value="">Select state</option>{STATES.map(s=><option key={s}>{s}</option>)}</select></Field>
      <Field label="District" required><input list="kyc-districts" className={input} value={k.address.district==="__other"?"":k.address.district} onChange={e=>patch("address",{district:e.target.value,city:districtList.includes(e.target.value)?cityFromDistrict(e.target.value):k.address.city})} placeholder="Select or enter district"/><datalist id="kyc-districts">{districtList.map(d=><option key={d} value={d}/>)}</datalist></Field>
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
      <div className="rounded-lg border border-line p-4">
       <label className="flex cursor-pointer items-start gap-3"><input type="checkbox" checked={!!k.business.gst_registered} onChange={e=>patch("business",{gst_registered:e.target.checked,gstin:e.target.checked?k.business.gstin:""})} className="mt-0.5 h-4 w-4 accent-[#1765C0]" data-testid="kyc-gst-registered"/><span><span className="block text-sm font-medium text-ink">I am GST registered</span><span className="mt-1 block text-xs text-ink-2">Enable only if you have an active GST registration.</span></span></label>
       {k.business.gst_registered&&<div className="mt-4"><Field label="GSTIN" required><input className={input} value={k.business.gstin} onChange={e=>patch("business",{gstin:e.target.value.toUpperCase().slice(0,15)})} placeholder="15-character GSTIN"/></Field><p className="mt-2 text-xs text-ink-2">GST certificate required in Step 3.</p></div>}
      </div>
      <div className="rounded-lg border border-line p-4"><Field label="Trade licence / registration number (optional)" hint="Provide if applicable; supporting proof can be uploaded in Step 3."><input className={input} value={k.business.trade_license} onChange={e=>patch("business",{trade_license:e.target.value})} placeholder="Licence or registration number"/></Field></div>
     </div>
     {individual&&<p className="mt-4 rounded-lg bg-lav-3 p-3 text-xs leading-5 text-ink-2">Your legal host name is automatically taken from your personal details. No company registration is required for this flow.</p>}
    </>}
    {step===2&&<>
     <SectionHeading icon={<FileCheck2 className="h-5 w-5"/>} title="Identity & document verification" description="Upload clear images or PDFs of your identity documents. Maximum 8 MB per file."/>
     <div className="grid gap-4 @min-[420px]:grid-cols-2">
      <Field label="Primary government ID" required><select className={input} value={k.identity.id_type} onChange={e=>{patch("identity",{id_type:e.target.value as KycIn["identity"]["id_type"],id_number:""});patch("docs",{id_proof:"",id_proof_front:"",id_proof_back:""});}}>{Object.entries(ID_LABEL).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
      <Field label={ID_LABEL[k.identity.id_type]+" number"} required><input className={input} value={k.identity.id_number} onChange={e=>patch("identity",{id_number:e.target.value.toUpperCase()})} placeholder={k.identity.id_type==="aadhaar"?"12-digit Aadhaar number":"Enter document number"}/></Field>
     </div>
     <div className="mt-4 grid gap-3 @min-[700px]:grid-cols-2">
      <DocUpload label="Government ID · Front" hint="Front image or PDF" purpose="kyc_doc" required value={k.docs.id_proof_front||""} onChange={id=>patch("docs",{id_proof_front:id,id_proof:""})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-id-front"/>
      <DocUpload label="Government ID · Back" hint="Back image or PDF" purpose="kyc_doc" required value={k.docs.id_proof_back||""} onChange={id=>patch("docs",{id_proof_back:id,id_proof:""})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-id-back"/>
     </div>
     <div className="mt-6 border-t border-line pt-5"><h3 className="mb-4 font-semibold text-ink">PAN and profile photograph</h3><div className="grid gap-4 @min-[500px]:grid-cols-2">
      <Field label="PAN number" required><input className={input} value={k.identity.pan_number} onChange={e=>patch("identity",{pan_number:e.target.value.toUpperCase().slice(0,10)})} placeholder="ABCDE1234F"/></Field>
      <DocUpload label="PAN card" hint="Clear image or PDF" purpose="kyc_doc" required value={k.docs.pan_card} onChange={id=>patch("docs",{pan_card:id})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-pan"/>
      <div className="@min-[500px]:col-span-2"><DocUpload label="Profile photograph / selfie" hint="Your Step 1 photograph is reused here" purpose="kyc_doc" imageOnly required value={k.docs.photo} onChange={id=>patch("docs",{photo:id})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-photo-review"/></div>
     </div></div>
     {(k.business.gst_registered||!individual||k.business.trade_license||k.docs.trade_license_doc)&&<div className="mt-6 border-t border-line pt-5"><h3 className="mb-3 font-semibold text-ink">Supporting documents</h3><div className="grid gap-3 @min-[700px]:grid-cols-2">
      {k.business.gst_registered&&<DocUpload label="GST certificate" hint="Required for GST-registered hosts" purpose="kyc_doc" required value={k.docs.business_doc} onChange={id=>patch("docs",{business_doc:id})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-business"/>}
      {(!individual||k.business.trade_license||k.docs.trade_license_doc)&&<DocUpload label="Trade licence / business proof" hint="Optional supporting document" purpose="kyc_doc" value={k.docs.trade_license_doc||""} onChange={id=>patch("docs",{trade_license_doc:id})} onBusyChange={uploadBusy} disabled={save.isPending||submit.isPending} testid="kyc-doc-trade"/>}
     </div></div>}
     <div className="mt-5 flex items-start gap-2 rounded-lg bg-lav-3 p-3.5"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-violet-brand"/><p className="text-xs leading-5 text-ink-2">ID and PAN numbers are masked in your profile. Property ownership deeds, electricity bills and rental agreements are collected separately when you add a listing.</p></div>
    </>}
    {step===3&&<>
     <SectionHeading icon={<ShieldCheck className="h-5 w-5"/>} title="Review & submit" description="Check your details, documents and consent before submitting for admin review."/>
     <div className="grid gap-4 @min-[650px]:grid-cols-2">
      <section className="rounded-xl border border-line p-4"><div className="mb-2 flex justify-between gap-2"><h3 className="text-sm font-semibold text-ink">Personal information</h3><button type="button" onClick={()=>goTo(0)} className="text-xs font-medium text-violet-brand">Edit</button></div><Summary label="Full legal name" value={k.personal.full_name}/><Summary label="Date of birth" value={k.personal.dob}/><Summary label="Phone" value={k.personal.phone}/><Summary label="Registered email" value={registeredEmail}/><Summary label="Address" value={addressText(k)}/></section>
      <section className="rounded-xl border border-line p-4"><div className="mb-2 flex justify-between gap-2"><h3 className="text-sm font-semibold text-ink">Host details</h3><button type="button" onClick={()=>goTo(1)} className="text-xs font-medium text-violet-brand">Edit</button></div><Summary label="Host type" value={hostLabel(k)}/><Summary label="Brand name" value={k.business.brand_name}/><Summary label="Operating since" value={k.business.operating_since}/><Summary label="Introduction" value={k.business.description}/><Summary label="Support email" value={k.business.business_email}/><Summary label="Alternate phone" value={k.personal.alt_phone}/>{!individual&&<Summary label="Legal business name" value={k.business.legal_name}/>}<Summary label="GST" value={k.business.gst_registered?mask(k.business.gstin):"Not applicable"}/><Summary label="Trade licence" value={k.business.trade_license}/></section>
     </div>
     <section className="mt-4 rounded-xl border border-line p-4"><div className="mb-3 flex justify-between gap-2"><h3 className="text-sm font-semibold text-ink">Document checklist</h3><button type="button" onClick={()=>goTo(2)} className="text-xs font-medium text-violet-brand">Edit documents</button></div><Summary label={ID_LABEL[k.identity.id_type]+" number"} value={mask(k.identity.id_number)}/><Summary label="PAN" value={mask(k.identity.pan_number)}/><div className="mt-3 grid gap-2 @min-[500px]:grid-cols-2">{documentRows(k).map(([label,ok])=><p key={label} className="flex items-center gap-2 rounded-lg bg-lav-3/40 p-2.5 text-xs text-ink">{ok?<CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600"/>:<AlertTriangle className="h-4 w-4 shrink-0 text-orange-600"/>}<span>{label}</span><span className={"ml-auto font-medium "+(ok?"text-emerald-700":"text-orange-700")}>{ok?"Uploaded":"Missing"}</span></p>)}{k.docs.trade_license_doc&&<p className="flex items-center gap-2 rounded-lg bg-lav-3/40 p-2.5 text-xs"><CheckCircle2 className="h-4 w-4 text-emerald-600"/>Trade licence <span className="ml-auto text-emerald-700">Uploaded</span></p>}</div></section>
     {missing.length>0&&<p className="mt-4 rounded-lg bg-orange-50 p-3 text-sm text-orange-800">Still required: {missing.join(", ")}</p>}
     <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-lg border border-line p-4"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#1765C0]" data-testid="kyc-consent"/><span className="text-sm leading-5 text-ink-2">I confirm that the information and documents provided are accurate and belong to me. I consent to Residential Nexus reviewing them for owner identity verification.</span></label>
    </>}
    </fieldset>
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
     <div>{step>0&&<button type="button" onClick={()=>goTo(step-1)} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-ink disabled:opacity-50"><ArrowLeft className="h-4 w-4"/>Back</button>}</div>
     <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={()=>save.mutate()} disabled={busy} className="rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-ink disabled:opacity-50" data-testid="kyc-save-button">{save.isPending?"Saving…":"Save draft"}</button>
      {step<3?<button type="button" onClick={()=>void continueStep()} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-violet-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" data-testid="kyc-continue">Save & continue <ArrowRight className="h-4 w-4"/></button>:<button type="button" onClick={()=>{if(!consent){toast.error("Please confirm the declaration before submitting");return;}if(missing.length){toast.error("Please complete: "+missing.join(", "));return;}submit.mutate();}} disabled={busy||!consent||missing.length>0} className="inline-flex items-center gap-2 rounded-lg bg-violet-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" data-testid="kyc-submit-button"><ShieldCheck className="h-4 w-4"/>{submit.isPending?"Submitting…":"Submit for verification"}</button>}
     </div>
    </div>
    {busyUploads>0&&<p role="status" className="mt-2 text-right text-xs text-ink-2">Uploading documents…</p>}
   </section>
  </div>
 </div>;
}
