import { Building2, CheckCircle2, FileText, ShieldCheck, UserRound } from "lucide-react";
import type { Kyc, KycIn } from "@/lib/types";
import { DocLink } from "@/components/uploads";
import { fmtDate } from "@/lib/format";

export const KYC_ID_LABEL={aadhaar:"Aadhaar",passport:"Passport",driving_license:"Driving licence",voter_id:"Voter ID"} as const;
export const kycHostLabel=(k:KycIn)=>k.business.host_type==="registered_business"?"Residential Business / Company":"Individual Host / Solo Owner";
export function maskKyc(v:string){const text=v.replace(/\s/g,"");return text?("•".repeat(Math.max(4,text.length-4))+text.slice(-4)):"Not provided";}
export function kycAddress(k:KycIn){return [k.address.line1,k.address.city,k.address.district,k.address.state,k.address.pincode].filter(Boolean).join(", ");}
export function kycDocuments(k:KycIn){
  const d=k.docs;
  const rows=[{key:"photo",label:"Profile photograph",id:d.photo,required:true},
    ...(d.id_proof&&!d.id_proof_front&&!d.id_proof_back?[{key:"legacy-id",label:"Government ID (previous upload)",id:d.id_proof,required:true}]:[
      {key:"id-front",label:KYC_ID_LABEL[k.identity.id_type]+" · Front",id:d.id_proof_front||"",required:true},
      {key:"id-back",label:KYC_ID_LABEL[k.identity.id_type]+" · Back",id:d.id_proof_back||"",required:true}]),
    {key:"pan",label:"PAN card",id:d.pan_card,required:true}];
  if(k.business.gst_registered||d.business_doc)rows.push({key:"business",label:k.business.gst_registered?"GST certificate":"Business proof",id:d.business_doc,required:!!k.business.gst_registered});
  if(d.trade_license_doc||k.business.trade_license||k.business.host_type==="registered_business")rows.push({key:"trade",label:"Trade licence / registration proof",id:d.trade_license_doc||"",required:false});
  return rows;
}

export function RecordField({label,value}:{label:string;value?:React.ReactNode}){
  return <div className="min-w-0"><dt className="text-xs font-medium text-ink-2">{label}</dt><dd className="mt-1 break-words text-sm leading-5 text-ink">{value||"—"}</dd></div>;
}
export function RecordSection({title,action,children,card=false,icon}:{title:string;action?:React.ReactNode;children:React.ReactNode;card?:boolean;icon?:React.ReactNode}){
  return <section className={card?"card-soft min-w-0 p-5 sm:p-6":"border-b border-line px-4 py-5 last:border-b-0 sm:px-6"}><div className="mb-5 flex items-center justify-between gap-3"><div className="flex items-center gap-2.5">{card&&icon&&<span className="flex h-9 w-9 items-center justify-center rounded-lg bg-lav-3 text-violet-brand">{icon}</span>}<h3 className="text-base font-semibold text-ink">{title}</h3></div>{action}</div>{children}</section>;
}
export function KycRecord({k,admin=false,email,onEdit,prefix="owner-doc",cards=false}:{k:KycIn;admin?:boolean;email?:string;onEdit?:(step:number)=>void;prefix?:string;cards?:boolean}){
  const idTitle=KYC_ID_LABEL[k.identity.id_type];
  const edit=(i:number)=>onEdit?<button type="button" onClick={()=>onEdit(i)} className="text-sm font-medium text-violet-brand hover:underline">Edit</button>:null;
  const sensitive=(v:string)=>admin?v:maskKyc(v);
  return <>
    <RecordSection title="Personal information" card={cards} icon={<UserRound className="h-4 w-4"/>} action={edit(0)}><dl className={"grid gap-x-6 gap-y-4 sm:grid-cols-2 "+(cards?"":"lg:grid-cols-3")}>
      <RecordField label="Full legal name" value={k.personal.full_name}/><RecordField label="Date of birth" value={k.personal.dob}/><RecordField label="Mobile number" value={k.personal.phone}/>
      <RecordField label="Public WhatsApp" value={k.personal.whatsapp || "Not shared"}/>
      <RecordField label="Registered email" value={email||k.personal.email}/>
      {k.personal.gender&&<RecordField label="Gender" value={k.personal.gender}/>}
      <div className="sm:col-span-2"><RecordField label="Residential address" value={kycAddress(k)}/></div>
    </dl></RecordSection>
    <RecordSection title="Host details" card={cards} icon={<Building2 className="h-4 w-4"/>} action={edit(1)}><dl className={"grid gap-x-6 gap-y-4 sm:grid-cols-2 "+(cards?"":"lg:grid-cols-3")}>
      <RecordField label="Host type" value={kycHostLabel(k)}/><RecordField label="Brand name" value={k.business.brand_name}/><RecordField label="Operating since" value={k.business.operating_since}/>
      {k.business.host_type==="registered_business"&&<RecordField label="Registered legal name" value={k.business.legal_name}/>}
      <RecordField label="Support email" value={k.business.business_email}/><RecordField label="Alternate phone" value={k.personal.alt_phone}/><RecordField label="GST registration" value={k.business.gst_registered?"Registered":"Not registered / not applicable"}/>
      {k.business.gst_registered&&<RecordField label="GSTIN" value={sensitive(k.business.gstin)}/>}
      <RecordField label="Trade licence" value={k.business.trade_license}/>
      <div className={"sm:col-span-2 "+(cards?"":"lg:col-span-3")}><RecordField label="Host introduction" value={k.business.description}/></div>
    </dl></RecordSection>
    <RecordSection title="Identity & documents" card={cards} icon={<ShieldCheck className="h-4 w-4"/>} action={edit(2)}>
      <dl className="mb-4 grid gap-4 sm:grid-cols-2"><RecordField label={idTitle+" number"} value={sensitive(k.identity.id_number)}/><RecordField label="PAN number" value={sensitive(k.identity.pan_number)}/></dl>
      <div className="divide-y divide-line rounded-lg border border-line">
        {kycDocuments(k).map(d=><div key={d.key} className="flex flex-wrap items-center gap-3 px-3 py-3 text-sm">
          {d.id?<CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600"/>:<FileText className="h-4 w-4 shrink-0 text-ink-2"/>}
          <span className="min-w-0 flex-1 font-medium text-ink">{d.label}</span>
          <span className={"text-xs "+(d.id?"text-emerald-700 dark:text-emerald-400":d.required?"text-amber-700 dark:text-amber-400":"text-ink-2")}>{d.id?"Uploaded":d.required?"Missing":"Optional"}</span>
          {d.id&&<DocLink id={d.id} label="Preview" testid={prefix+"-"+d.key}/>}
        </div>)}
      </div>
      {!admin&&<p className="mt-2 text-xs text-ink-2">Identity numbers are masked in this view. Documents are private.</p>}
    </RecordSection>
  </>;
}

export function KycTimeline({k,joinedAt,card=false}:{k:Kyc;joinedAt?:string|null;card?:boolean}){
  const events=k.history?.length?k.history:[
    ...(k.submitted_at?[{action:"submitted" as const,at:k.submitted_at,reason:""}]:[]),
    ...(k.reviewed_at&&(k.status==="verified"||k.status==="rejected")?[{action:k.status,at:k.reviewed_at,reason:k.rejection_reason}]:[])
  ];
  const labels={submitted:"Submitted for verification",verified:"Verification approved",rejected:"Changes requested",profile_updated:"Contact profile updated",reverification_submitted:"Submitted for re-verification"};
  return <RecordSection title="Verification history" card={card}><ol className="ml-1 space-y-5 border-l border-line pl-5">
    {joinedAt&&<li className="relative"><span className="absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-slate-400 ring-4 ring-white dark:ring-slate-900"/><p className="text-sm font-medium text-ink">Account created</p><p className="text-xs text-ink-2">{fmtDate(joinedAt)}</p></li>}
    {events.map((event,i)=><li key={event.at+"-"+i} className="relative"><span className={"absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white dark:ring-slate-900 "+(event.action==="verified"?"bg-emerald-500":event.action==="rejected"?"bg-amber-500":"bg-sky-500")}/><div className="flex flex-wrap justify-between gap-1"><p className="text-sm font-medium text-ink">{labels[event.action]}</p><span className="text-xs text-ink-2">{fmtDate(event.at)}</span></div>{event.reason&&<p className="mt-1 text-sm text-ink-2 whitespace-pre-wrap break-words">{event.reason}</p>}</li>)}
    {events.length===0&&<li className="text-sm text-ink-2">No application submitted yet.</li>}
  </ol></RecordSection>;
}
