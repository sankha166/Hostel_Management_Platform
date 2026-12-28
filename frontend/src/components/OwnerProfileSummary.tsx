import { Loading, Spinner } from "@/components/Loading";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, BadgeCheck, BedDouble, Building2, CalendarDays, ChevronRight, Clock3, DoorOpen, Lock, Mail, Pencil, RefreshCw, ShieldCheck, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiDelete, apiPatch, errMsg } from "@/lib/api";
import type { Kyc, OwnerProperty } from "@/lib/types";
import { fmtDate, initials, FALLBACK_IMG } from "@/lib/format";
import { KycRecord, KycTimeline, kycHostLabel } from "@/components/KycRecord";
import { usePrivateFile } from "@/components/uploads";
import { Pill, statusTone } from "@/components/shell";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type SummaryProps = {
  record: Kyc;
  email: string;
  joinedAt?: string | null;
  properties: OwnerProperty[];
  propertiesLoading: boolean;
  propertiesError: boolean;
  onReloadProperties: () => void;
  refreshing: boolean;
  refreshError: boolean;
  onRefresh: () => void;
  onRecord: (record: Kyc) => void;
  onReverify: () => void;
  onResubmit: () => void;
};

const field = "mt-1.5 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink outline-none transition focus:border-violet-brand/60 focus:ring-2 focus:ring-violet-brand/15";
const secondary = "inline-flex items-center justify-center gap-2 rounded-lg border border-line bg-white px-3.5 py-2.5 text-sm font-medium text-ink shadow-sm transition hover:bg-lav-3 disabled:cursor-not-allowed disabled:opacity-50";
const primary = "inline-flex items-center justify-center gap-2 rounded-lg bg-violet-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-deep disabled:opacity-50";

function EditContactDialog({record,open,onClose,onRecord,onReverify}:{record:Kyc;open:boolean;onClose:()=>void;onRecord:(k:Kyc)=>void;onReverify:()=>void}){
  const [whatsapp,setWhatsapp]=useState(record.personal.whatsapp ?? "");
  const [phone,setPhone]=useState(record.personal.alt_phone);
  const [email,setEmail]=useState(record.business.business_email);
  const [bio,setBio]=useState(record.business.description);
  const save=useMutation({
    mutationFn:()=>apiPatch<Kyc>("/owner/kyc/profile",{alt_phone:phone,whatsapp,business_email:email,description:bio}),
    onSuccess:k=>{onRecord(k);toast.success("Profile updated");onClose();},
  });
  return <Dialog open={open} onOpenChange={v=>{if(!v&&!save.isPending)onClose();}}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-lg p-6 sm:max-w-lg" data-testid="edit-owner-profile-dialog" showCloseButton={!save.isPending}>
      <DialogHeader><DialogTitle className="text-lg font-semibold">Edit host profile</DialogTitle><DialogDescription>Update your support contact details and introduction without affecting your verification.</DialogDescription></DialogHeader>
      <form className="space-y-4" onSubmit={e=>{e.preventDefault();save.mutate();}}>
        <label className="block text-sm font-medium text-ink">Support email<input className={field} type="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="support@example.com" data-testid="owner-edit-support-email" disabled={save.isPending}/></label>
        <label className="block text-sm font-medium text-ink">Alternate mobile number<input className={field} type="tel" maxLength={30} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+91" data-testid="owner-edit-alt-phone" disabled={save.isPending}/></label>
        <label className="block text-sm font-medium text-ink">Public WhatsApp number
          <input className={field} type="tel" maxLength={30} value={whatsapp} onChange={e=>setWhatsapp(e.target.value)} placeholder="+91 98765 43210" data-testid="owner-edit-whatsapp" disabled={save.isPending}/>
          <span className="mt-1 block text-xs font-normal text-ink-2">Shared on all your hostel listings. Clear the number to remove the WhatsApp link.</span>
        </label>
        <label className="block text-sm font-medium text-ink">Host introduction<textarea rows={4} className={field+" resize-y"} maxLength={2000} value={bio} onChange={e=>setBio(e.target.value)} data-testid="owner-edit-description" disabled={save.isPending}/><span className="mt-1 block text-right text-xs text-ink-2">{bio.length}/2000</span></label>
        <div className="flex items-start gap-3 rounded-lg bg-lav-3 p-3.5"><Lock className="mt-0.5 h-4 w-4 shrink-0 text-violet-brand"/><div className="text-xs leading-5 text-ink-2">Change your legal name, primary phone, photograph, address, business details or identity documents through re-verification. <button type="button" className="font-semibold text-violet-brand hover:underline" disabled={save.isPending} onClick={()=>{onClose();onReverify();}}>Start re-verification</button></div></div>
        {save.isError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-200">{errMsg(save.error,"Unable to update profile.")}</p>}
        <div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={onClose} disabled={save.isPending} className={secondary}>Cancel</button><button type="submit" disabled={save.isPending} className={primary} data-testid="owner-edit-save">{save.isPending?"Saving…":"Save changes"}</button></div>
      </form>
    </DialogContent>
  </Dialog>;
}

export function OwnerProfileSummary(p:SummaryProps){
  const {record:k,email,properties:list}=p;
  const photo=usePrivateFile(k.docs.photo);
  const [editing,setEditing]=useState(false);
  const [confirmDiscard,setConfirmDiscard]=useState(false);
  const verified=k.status==="verified", pending=k.status==="pending", reverify=!!k.host_code;
  const hasDraft=verified&&!!k.revision_draft;
  const discard=useMutation({mutationFn:()=>apiDelete<Kyc>("/owner/kyc/reverification"),onSuccess:record=>{p.onRecord(record);setConfirmDiscard(false);toast.success("Re-verification draft discarded");}});
  const statusTitle=verified?"Verified host":pending?(reverify?"Re-verification in review":"Verification in review"):"Changes required";
  const statusBody=verified?"Your identity and host details have been approved.":pending?(reverify?"Your updated information is awaiting review. Existing listings keep their own status; new listings are paused.":"Your submitted details are being reviewed. You can add a property once approved."):"Update the requested details and resubmit your verification.";
  const latestVerified=k.history?.slice().reverse().find(e=>e.action==="verified")?.at||(verified?k.reviewed_at:undefined);
  const stats=[
    {label:"Properties",value:list.length,icon:Building2,tone:"bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300"},
    {label:"Rooms",value:list.reduce((n,r)=>n+r.rooms_count,0),icon:DoorOpen,tone:"bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"},
    {label:"Beds",value:list.reduce((n,r)=>n+r.beds_total,0),icon:BedDouble,tone:"bg-teal-50 text-teal-700 dark:bg-teal-950/50 dark:text-teal-300"},
    {label:"Host rating",value:list.length?(list.reduce((n,r)=>n+r.rating,0)/list.length).toFixed(1):"—",icon:Star,tone:"bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"},
  ];
  const StatusIcon=verified?BadgeCheck:pending?Clock3:AlertCircle;
  return <div className="mx-auto max-w-6xl space-y-6" data-testid="owner-profile-summary">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div><h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">My profile</h1><p className="mt-1 text-sm text-ink-2">Manage your host identity, verification and properties.</p></div>
      <button type="button" onClick={p.onRefresh} disabled={p.refreshing} className={secondary}>{p.refreshing ? <Spinner className="text-base" /> : <RefreshCw className="h-4 w-4" />}{p.refreshing?"Refreshing…":"Refresh status"}</button>
    </header>
    {p.refreshError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-200">Unable to refresh. Showing the last loaded status.</p>}
    <section className="card-soft overflow-hidden">
      <div className="relative bg-linear-to-br from-[#EEF5FE] via-[#F9FBFF] to-[#FFF5E6] px-5 py-7 sm:px-8 sm:py-8 dark:from-[#122039] dark:via-[#101A29] dark:to-[#30261B]">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="relative w-fit shrink-0">
            {photo.data?<img src={photo.data} alt="Profile photograph" className="h-24 w-24 rounded-lg object-cover shadow-md ring-4 ring-white sm:h-28 sm:w-28 dark:ring-slate-800"/>:<div className="flex h-24 w-24 items-center justify-center rounded-lg bg-white text-3xl font-semibold text-violet-brand shadow-md ring-4 ring-white/70 sm:h-28 sm:w-28 dark:ring-slate-800">{initials(k.personal.full_name||"?")}</div>}
            {verified&&<span className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white ring-4 ring-white dark:ring-slate-900"><BadgeCheck className="h-5 w-5"/></span>}
          </div>
          <div className="min-w-0 flex-1"><div className="mb-2 flex flex-wrap items-center gap-2"><Pill tone={statusTone(k.status)}>{statusTitle}</Pill>{k.host_code&&<span className="rounded-lg bg-white/75 px-2.5 py-1 text-xs font-medium text-ink-2 dark:bg-slate-800/80">{k.host_code}</span>}</div>
            <h2 className="break-words text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{k.personal.full_name||"Host"}</h2>
            <p className="mt-1 break-words text-sm font-medium text-ink">{k.business.brand_name||kycHostLabel(k)}</p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink-2"><span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5 shrink-0"/><span className="break-all">{email}</span></span>{p.joinedAt&&<span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5"/>Joined {fmtDate(p.joinedAt)}</span>}</div>
            {photo.error&&<button onClick={photo.retry} className="mt-2 text-xs font-medium text-violet-brand hover:underline">Retry photograph</button>}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end lg:flex-col lg:items-stretch">
            {verified&&<><button type="button" onClick={()=>setEditing(true)} disabled={hasDraft} title={hasDraft?"Continue or discard your saved draft first":undefined} className={primary} data-testid="owner-edit-profile"><Pencil className="h-4 w-4"/>Edit profile</button><button type="button" onClick={p.onReverify} className={secondary} data-testid="owner-reverify"><RefreshCw className="h-4 w-4"/>{hasDraft?"Continue re-verification":"Re-verify profile"}</button></>}
            {!verified&&!pending&&<button type="button" className={primary} onClick={p.onResubmit} data-testid="owner-resubmit"><Pencil className="h-4 w-4"/>Update & resubmit</button>}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line px-5 py-3.5 text-xs text-ink-2 sm:px-8"><span className="flex items-center gap-1.5"><Building2 className="h-4 w-4 text-violet-brand"/>{kycHostLabel(k)}</span><span className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5"/>Registered email is locked</span></div>
    </section>
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-testid="owner-profile-stats">{stats.map(s=><section key={s.label} className="card-soft flex items-center gap-3 p-4"><span className={"flex h-10 w-10 shrink-0 items-center justify-center rounded-lg "+s.tone}><s.icon className="h-5 w-5"/></span><div className="min-w-0"><p className="text-xs text-ink-2">{s.label}</p><p className="mt-1 text-xl font-semibold tracking-tight text-ink">{p.propertiesLoading||p.propertiesError?"—":s.value}</p></div></section>)}</div>
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)]">
      <div className="space-y-5 min-w-0"><KycRecord k={k} email={email} cards/></div>
      <aside className="space-y-5 min-w-0">
        <section className="card-soft p-5 sm:p-6" data-testid="owner-verification-status">
          <div className="flex items-start gap-3"><span className={"flex h-11 w-11 shrink-0 items-center justify-center rounded-lg "+(verified?"bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300":pending?"bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300":"bg-red-50 text-red-700 dark:bg-red-950/50 dark:text-red-300")}><StatusIcon className="h-6 w-6"/></span><div><h3 className="text-base font-semibold text-ink">{statusTitle}</h3><p className="mt-1 text-sm leading-6 text-ink-2">{statusBody}</p></div></div>
          {latestVerified&&<div className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-lav-3 px-3 py-2.5 text-xs"><span className="text-ink-2">Last approved</span><span className="font-medium text-ink">{fmtDate(latestVerified)}</span></div>}
          {pending&&k.submitted_at&&<p className="mt-4 text-xs text-ink-2">Submitted {fmtDate(k.submitted_at)}</p>}
          {k.status==="rejected"&&<div className="mt-4 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100"><p className="font-medium">Reviewer feedback</p><p className="whitespace-pre-wrap break-words">{k.rejection_reason||"Contact support for feedback."}</p></div>}
          {hasDraft&&<div className="mt-4 rounded-lg bg-lav-3 p-3.5"><p className="text-sm font-semibold text-ink">Re-verification draft saved</p><p className="mt-1 text-xs leading-5 text-ink-2">You remain verified until you submit. Continue or discard this draft to edit contact details.{k.revision_updated_at&&" Saved "+fmtDate(k.revision_updated_at)+"."}</p><button onClick={p.onReverify} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-violet-brand" data-testid="owner-reverify-continue">Continue draft <ArrowRight className="h-4 w-4"/></button><button onClick={()=>setConfirmDiscard(true)} className="mt-3 flex items-center gap-1.5 text-xs text-ink-2 hover:text-red-600" data-testid="owner-reverify-discard"><Trash2 className="h-3.5 w-3.5"/>Discard draft</button></div>}
          <div className="mt-4 flex items-start gap-2 border-t border-line pt-4 text-xs leading-5 text-ink-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/><span>Verification documents are private. Property approval is handled separately.</span></div>
        </section>
        <KycTimeline k={k} joinedAt={p.joinedAt} card/>
      </aside>
    </div>
    <section className="card-soft overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-6"><div><h3 className="text-base font-semibold text-ink">Associated properties</h3><p className="mt-1 text-xs text-ink-2">Review status of each accommodation.</p></div>{verified&&<Link to="/owner/properties/new" className={primary}>Add property <ArrowRight className="h-4 w-4"/></Link>}</div>
      {p.propertiesLoading?<Loading label="Loading properties" className="px-6 pb-6" />:p.propertiesError?<p className="px-6 pb-6 text-sm text-ink-2">Unable to load properties. <button onClick={p.onReloadProperties} className="text-violet-brand underline">Retry</button></p>:list.length===0?<div className="mx-5 mb-5 flex items-center gap-3 rounded-lg bg-lav-3 p-4 sm:mx-6"><Building2 className="h-5 w-5 text-violet-brand"/><p className="text-sm text-ink-2">No properties listed yet.</p></div>:<div className="divide-y divide-line border-t border-line">{list.map(prop=><Link key={prop.id} to={"/owner/properties/"+prop.id} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-lav-3/60 sm:px-6"><img src={prop.images[0]||FALLBACK_IMG} alt="" className="h-14 w-20 rounded-lg object-cover"/><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-ink">{prop.name}</p><p className="mt-1 text-xs text-ink-2">{prop.city} · {prop.rooms_count} rooms · {prop.beds_total} beds</p></div><Pill tone={statusTone(prop.status)}>{prop.status.replace("_"," ")}</Pill><ChevronRight className="h-4 w-4 text-ink-2"/></Link>)}</div>}
    </section>
    {editing&&<EditContactDialog record={k} open onClose={()=>setEditing(false)} onRecord={p.onRecord} onReverify={p.onReverify}/>}
    <Dialog open={confirmDiscard} onOpenChange={v=>{if(!discard.isPending)setConfirmDiscard(v);}}>
      <DialogContent className="rounded-lg p-6 sm:max-w-md" showCloseButton={!discard.isPending}><DialogHeader><DialogTitle className="text-lg font-semibold">Discard re-verification draft?</DialogTitle><DialogDescription>Your approved profile and current verification status will stay unchanged. The saved draft will be removed.</DialogDescription></DialogHeader>{discard.isError&&<p role="alert" className="text-sm text-red-700">{errMsg(discard.error)}</p>}<div className="flex flex-wrap justify-end gap-2"><button className={secondary} disabled={discard.isPending} onClick={()=>setConfirmDiscard(false)}>Keep draft</button><button className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50" disabled={discard.isPending} data-testid="owner-discard-confirm" onClick={()=>discard.mutate()}>{discard.isPending?"Discarding…":"Discard draft"}</button></div></DialogContent>
    </Dialog>
  </div>;
}
