import { Loading } from "@/components/Loading";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeCheck, ExternalLink, MapPin, Search, XCircle } from "lucide-react";
import { apiGet, apiPatch, apiPost, errMsg } from "@/lib/api";
import type { AdminProperty, Kyc } from "@/lib/types";
import { Empty, Pill, statusTone } from "@/components/shell";
import { DocLink, usePrivateFile } from "@/components/uploads";
import { KycRecord, KycTimeline, kycDocuments, kycHostLabel } from "@/components/KycRecord";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FALLBACK_IMG, fmtDate, initials } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

const inv = (...k: string[]) => k.forEach((x) => queryClient.invalidateQueries({ queryKey: [x] }));

function RejectDialog({ open, title, onClose, onConfirm, pending, error }: { open: boolean; title: string; onClose: () => void; onConfirm: (r: string) => void; pending: boolean; error?: string }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-3xl" data-testid="reject-dialog">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <p className="text-xs text-ink-2">The owner sees this reason in-app and by email, so be specific about what to fix.</p>
        <textarea rows={4} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. PAN card image is blurry — please upload a clearer scan" className="w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-violet-brand" data-testid="reject-reason-input" />
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><button disabled={pending} onClick={onClose} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
          <button disabled={pending || reason.trim().length < 5} onClick={() => onConfirm(reason)} className="rounded-full bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" data-testid="reject-confirm-button">Send back to owner</button></div>
      </DialogContent>
    </Dialog>
  );
}

type ReviewFilter="pending"|"verified"|"rejected"|"all";
const REVIEW_FILTERS:[ReviewFilter,string][]=[["pending","Awaiting review"],["verified","Verified"],["rejected","Changes requested"],["all","All submitted"]];
function ReviewProfile({k}:{k:Kyc}){
  const photo=usePrivateFile(k.docs.photo);
  return <div className="flex min-w-0 items-center gap-3">{photo.data?<img src={photo.data} alt="Submitted photograph" className="h-16 w-16 shrink-0 rounded-md object-cover"/>:<span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md bg-lav-3 text-xl font-medium text-violet-brand">{initials(k.personal.full_name||"?")}</span>}<div className="min-w-0"><h3 className="break-words text-lg font-semibold text-ink">{k.personal.full_name||"Owner"}</h3><p className="mt-1 break-words text-sm text-ink-2">{k.business.brand_name||kycHostLabel(k)}</p><p className="mt-1 break-all text-xs text-ink-2">{k.personal.email}</p>{photo.error&&<button type="button" onClick={photo.retry} className="mt-1 text-xs text-violet-brand underline">Retry photograph</button>}</div></div>;
}

export function KycQueue() {
  const [filter,setFilter]=useState<ReviewFilter>("pending");
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState<string|null>(null);
  const [rejecting,setRejecting]=useState<string|null>(null);
  const [approving,setApproving]=useState<string|null>(null);
  const [decisionError,setDecisionError]=useState("");
  const q=useQuery({queryKey:["admin-kyc",filter],queryFn:()=>apiGet<Kyc[]>(`/admin/kyc?status=${filter}`),refetchInterval:15000});
  const done=(record:Kyc)=>{
    // Switch to the decision's queue and keep the decided application open.
    queryClient.setQueryData<Kyc[]>(["admin-kyc",record.status],old=>[record,...(old||[]).filter(x=>x.owner_id!==record.owner_id)]);
    setFilter(record.status==="verified"?"verified":"rejected");setSearch("");setSelected(record.owner_id);
    setRejecting(null);setApproving(null);setDecisionError("");
    inv("admin-kyc","admin-stats","admin-users","notifications");
  };
  const failed=(e:unknown)=>{setDecisionError(errMsg(e));void q.refetch();inv("admin-stats","admin-users");};
  const verify=useMutation({mutationFn:(id:string)=>apiPost<Kyc>(`/admin/kyc/${id}/verify`),onSuccess:record=>{toast.success("Owner verified");done(record);},onError:failed});
  const reject=useMutation({mutationFn:(a:{id:string;reason:string})=>apiPost<Kyc>(`/admin/kyc/${a.id}/reject`,{reason:a.reason}),onSuccess:record=>{toast.success("Changes requested");done(record);},onError:failed});
  const busy=verify.isPending||reject.isPending;
  const list=(q.data||[]).filter(k=>[k.personal.full_name,k.personal.email,k.business.brand_name,k.host_code,k.owner_id].some(v=>(v||"").toLowerCase().includes(search.trim().toLowerCase())));
  const record=(q.data||[]).find(k=>k.owner_id===selected);
  const changeFilter=(value:ReviewFilter)=>{setFilter(value);setSelected(null);setDecisionError("");};
  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-xl font-semibold text-ink">Owner verification</h2><p className="mt-1 text-sm text-ink-2">Review submitted owner identities and supporting documents. Drafts are not shown.</p></div><button type="button" onClick={()=>void q.refetch()} disabled={q.isFetching} className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-ink disabled:opacity-50 dark:border-line">{q.isFetching?"Refreshing…":"Refresh"}</button></div>
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-line">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-line"><div className="flex flex-wrap gap-x-4 gap-y-2" aria-label="Verification status filters">{REVIEW_FILTERS.map(([value,label])=><button key={value} disabled={busy} onClick={()=>changeFilter(value)} aria-pressed={filter===value} className={cn("border-b-2 px-1 py-2 text-sm font-medium",filter===value?"border-violet-brand text-violet-brand":"border-transparent text-ink-2 hover:text-ink")} data-testid={`kyc-filter-${value}`}>{label}</button>)}</div><label className="relative block min-w-0 flex-1 sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-2"/><input value={search} onChange={e=>setSearch(e.target.value)} className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-ink outline-none focus:border-violet-brand dark:border-line" placeholder="Search name, email, brand" aria-label="Search submitted owners"/></label></div>
      {q.isLoading?<Loading label="Loading submitted applications" layout="rows" className="px-6 py-2" />:q.isError?<div role="alert" className="p-6 text-sm text-ink-2">Unable to load applications. <button onClick={()=>void q.refetch()} className="text-violet-brand underline">Retry</button></div>:list.length===0?<p className="p-6 text-sm text-ink-2">{search?"No matching applications.":filter==="pending"?"No owners awaiting review.":"No submitted applications in this status."}</p>:<div className="divide-y divide-slate-200 dark:divide-line">
        <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.75fr)_auto] gap-3 bg-lav-3/40 px-4 py-2 text-xs font-medium text-ink-2 lg:grid"><span>Applicant</span><span>Host type</span><span>Submitted</span><span>Status / action</span></div>
        {list.map(k=><div key={k.owner_id} className={cn("grid items-center gap-3 px-4 py-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,0.75fr)_auto]",selected===k.owner_id&&"bg-lav-3/60")} data-testid={`kyc-review-${k.owner_id}`}>
          <div className="min-w-0"><p className="truncate text-sm font-medium text-ink">{k.personal.full_name||"Owner"}</p><p className="mt-0.5 truncate text-xs text-ink-2">{k.personal.email}</p><p className="mt-0.5 truncate text-xs text-ink-2">{k.business.brand_name}</p></div>
          <p className="text-xs text-ink-2">{kycHostLabel(k)}</p><p className="text-xs text-ink-2">{k.submitted_at?fmtDate(k.submitted_at):"—"}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end"><Pill tone={statusTone(k.status)}>{k.status==="pending"?(k.host_code?"Re-verification":"Pending"):k.status==="rejected"?"Changes requested":"Verified"}</Pill><button type="button" onClick={()=>{setSelected(k.owner_id);setDecisionError("");}} aria-expanded={selected===k.owner_id} className="rounded-lg border border-line bg-white px-3 py-2 text-xs font-medium text-violet-brand hover:bg-lav-3" data-testid={`kyc-open-${k.owner_id}`}>{selected===k.owner_id?"Selected":"Review details"}</button></div>
        </div>)}
      </div>}
    </section>
    {record&&<section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-line" data-testid="kyc-review-detail">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-4 py-5 sm:px-6"><ReviewProfile k={record}/><div className="flex flex-col items-end gap-1"><Pill tone={statusTone(record.status)}>{record.status==="rejected"?"Changes requested":record.status==="pending"?(record.host_code?"Re-verification in review":"Under review"):"Verified"}</Pill>{record.host_code&&<span className="text-xs text-ink-2">{record.host_code}</span>}</div></div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-slate-200 px-4 py-3 text-xs text-ink-2 sm:px-6 dark:border-line"><span>Submitted: {record.submitted_at?fmtDate(record.submitted_at):"—"}</span><span>Consent: {record.consented_at?fmtDate(record.consented_at):"Not recorded (legacy)"}</span><span>{kycDocuments(record).filter(d=>d.id).length} uploaded documents</span></div>
      {record.rejection_reason&&<p className="whitespace-pre-wrap break-words border-b border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900 sm:px-6"><span className="font-medium">Reviewer feedback: </span>{record.rejection_reason}</p>}
      <KycRecord k={record} admin prefix={`kyc-review-${record.owner_id}`}/>
      <KycTimeline k={record}/>
      {record.status==="pending"&&<div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-4 sm:px-6 dark:border-line"><p className="text-xs text-ink-2">Check identity, documents and applicable registrations before making a decision.</p><div className="flex gap-2"><button type="button" disabled={busy} onClick={()=>{setDecisionError("");setRejecting(record.owner_id);}} className="inline-flex items-center gap-1.5 rounded-md border border-red-200 px-4 py-2.5 text-sm font-medium text-red-700 disabled:opacity-50" data-testid={`kyc-reject-${record.owner_id}`}><XCircle className="h-4 w-4"/>Request changes</button><button type="button" disabled={busy} onClick={()=>{setDecisionError("");setApproving(record.owner_id);}} className="inline-flex items-center gap-1.5 rounded-md bg-violet-brand px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50" data-testid={`kyc-verify-${record.owner_id}`}><BadgeCheck className="h-4 w-4"/>Approve owner</button></div></div>}
      {decisionError&&<div role="alert" className="border-t border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{decisionError}</div>}
    </section>}
    <RejectDialog key={rejecting||"closed"} open={!!rejecting} title="Request verification changes" pending={reject.isPending} error={decisionError} onClose={()=>setRejecting(null)} onConfirm={reason=>rejecting&&reject.mutate({id:rejecting,reason})}/>
    <Dialog open={!!approving} onOpenChange={open=>{if(!open&&!busy)setApproving(null);}}>
      <DialogContent className="rounded-lg"><DialogHeader><DialogTitle>Approve owner verification?</DialogTitle></DialogHeader><p className="text-sm text-ink-2">Confirm that you have checked the submitted identity and documents. The owner will receive Verified status and can submit property listings.</p>{decisionError&&<p role="alert" className="text-sm text-red-700">{decisionError}</p>}<div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={()=>setApproving(null)} className="rounded-md border border-line px-3 py-2 text-sm">Cancel</button><button type="button" disabled={busy} onClick={()=>approving&&verify.mutate(approving)} className="rounded-md bg-violet-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50" data-testid="kyc-approve-confirm">{verify.isPending?"Approving…":"Approve owner"}</button></div></DialogContent>
    </Dialog>
  </div>;
}

export function PropertyReview() {
  const props = useQuery({ queryKey: ["admin-props"], queryFn: () => apiGet<AdminProperty[]>("/admin/properties") });
  const [rejecting, setRejecting] = useState<string | null>(null);
  const done = () => { inv("admin-props", "admin-stats"); setRejecting(null); };
  const approve = useMutation({ mutationFn: (id: string) => apiPost(`/admin/properties/${id}/approve`), onSuccess: () => { toast.success("Property approved & live"); done(); }, onError: (e) => toast.error(errMsg(e)) });
  const reject = useMutation({ mutationFn: (a: { id: string; reason: string }) => apiPost(`/admin/properties/${a.id}/reject`, { reason: a.reason }), onSuccess: () => { toast.success("Sent back to owner"); done(); }, onError: (e) => toast.error(errMsg(e)) });
  const setStatus = useMutation({ mutationFn: (a: { id: string; status: string }) => apiPatch(`/admin/properties/${a.id}/status`, { status: a.status }), onSuccess: () => { toast.success("Property status updated"); done(); }, onError: (e) => toast.error(errMsg(e)) });
  if (props.isLoading) return <Loading label="Loading properties" layout="properties" />;
  if (props.isError) return <button className="btn-outline" onClick={() => props.refetch()}>Retry loading properties</button>;
  const list = props.data ?? [];
  const pending = list.filter((p) => p.status === "pending_review");
  const rest = list.filter((p) => p.status !== "pending_review");
  return (
    <div className="space-y-5">
      <div>
        <p className="mb-3 font-bold text-ink">Awaiting review ({pending.length})</p>
        {pending.length === 0 && <p className="text-sm text-ink-2">No properties waiting for approval.</p>}
        <div className="space-y-4">{pending.map((p) => (
          <div key={p.id} className="card-soft p-5" data-testid={`property-review-${p.id}`}>
            <div className="flex flex-wrap gap-4">
              <div className="flex gap-2">{(p.images.length ? p.images : [FALLBACK_IMG]).slice(0, 3).map((u) => <img key={u} src={u} alt="" className="h-20 w-24 rounded-lg object-cover" />)}</div>
              <div className="min-w-0 flex-1"><p className="text-lg font-bold text-ink">{p.name}</p><p className="text-xs text-ink-2">{p.type} · by {p.owner_name} · submitted {fmtDate(p.submitted_at)}</p>
                <p className="mt-1 text-sm">{[p.address, p.city, p.district, p.state, p.pincode].filter(Boolean).join(", ")}</p>
                <p className="text-xs text-ink-2">{p.rooms_count} rooms · {p.beds_total} beds · Contact {p.contact_phone}</p></div>
            </div>
            <div className="mt-3 flex flex-wrap gap-4 rounded-xl bg-lav-3 p-3">
              <DocLink id={p.docs.ownership_doc ?? ""} label="Ownership proof" testid={`property-review-ownership-${p.id}`} />
              <DocLink id={p.docs.business_doc ?? ""} label="GST / licence" testid={`property-review-business-${p.id}`} />
              {p.docs.noc_doc && <DocLink id={p.docs.noc_doc} label="NOC" testid={`property-review-noc-${p.id}`} />}
              {p.lat != null && <a href={p.maps_url || `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-violet-brand" data-testid={`property-review-map-${p.id}`}><MapPin className="h-3.5 w-3.5" />Check location<ExternalLink className="h-3 w-3" /></a>}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setRejecting(p.id)} className="inline-flex items-center gap-1.5 rounded-full border border-[#FCA5A5] bg-white px-4 py-2 text-sm font-semibold text-[#B91C1C]" data-testid={`property-reject-${p.id}`}><XCircle className="h-4 w-4" />Reject</button>
              <button disabled={approve.isPending} onClick={() => approve.mutate(p.id)} className="inline-flex items-center gap-1.5 rounded-full bg-[#16A34A] px-4 py-2 text-sm font-semibold text-white" data-testid={`property-approve-${p.id}`}><BadgeCheck className="h-4 w-4" />Approve & publish</button>
            </div>
          </div>))}</div>
      </div>
      <div className="card-soft overflow-x-auto p-5"><table className="w-full min-w-[680px] text-sm" data-testid="admin-properties-table">
        <thead><tr className="text-left text-xs text-ink-2"><th className="py-2">Property</th><th>City</th><th>Owner</th><th>Rooms</th><th>Occupancy</th><th>Status</th><th className="text-right">Moderate</th></tr></thead>
        <tbody>{rest.map((p) => <tr key={p.id} className="border-t border-line"><td className="py-3 font-semibold">{p.name}</td><td>{p.city}</td><td>{p.owner_name}</td><td>{p.rooms_count}</td><td>{p.occupancy}%</td><td><Pill tone={statusTone(p.status)}>{p.status.replace("_", " ")}</Pill>{p.review_note && <p className="text-[10px] text-[#B91C1C]">{p.review_note}</p>}</td>
          <td className="text-right">{(p.status === "active" || p.status === "suspended") && <button onClick={() => setStatus.mutate({ id: p.id, status: p.status === "active" ? "suspended" : "active" })} className={cn("rounded-full px-3 py-1 text-xs font-semibold", p.status === "active" ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#DCFCE7] text-[#15803D]")} data-testid={`admin-property-toggle-${p.id}`}>{p.status === "active" ? "Suspend" : "Activate"}</button>}</td></tr>)}</tbody>
      </table></div>
      <RejectDialog open={!!rejecting} title="Reject property listing" pending={reject.isPending} onClose={() => setRejecting(null)} onConfirm={(reason) => rejecting && reject.mutate({ id: rejecting, reason })} />
    </div>
  );
}
