import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeCheck, ExternalLink, MapPin, XCircle } from "lucide-react";
import { apiGet, apiPatch, apiPost, errMsg } from "@/lib/api";
import type { AdminProperty, Kyc } from "@/lib/types";
import { Empty, Pill, statusTone } from "@/components/shell";
import { DocLink } from "@/components/uploads";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FALLBACK_IMG, fmtDate } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

const inv = (...k: string[]) => k.forEach((x) => queryClient.invalidateQueries({ queryKey: [x] }));
const ID_LABEL: Record<string, string> = { aadhaar: "Aadhaar", passport: "Passport", driving_license: "Driving licence", voter_id: "Voter ID" };

function RejectDialog({ open, title, onClose, onConfirm, pending }: { open: boolean; title: string; onClose: () => void; onConfirm: (r: string) => void; pending: boolean }) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-3xl" data-testid="reject-dialog">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <p className="text-xs text-ink-2">The owner sees this reason in-app and by email, so be specific about what to fix.</p>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. PAN card image is blurry — please upload a clearer scan" className="w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-violet-brand" data-testid="reject-reason-input" />
        <div className="flex justify-end gap-2"><button onClick={onClose} className="rounded-full border border-line px-4 py-2 text-sm font-semibold">Cancel</button>
          <button disabled={pending || reason.trim().length < 5} onClick={() => onConfirm(reason)} className="rounded-full bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" data-testid="reject-confirm-button">Send back to owner</button></div>
      </DialogContent>
    </Dialog>
  );
}

export function KycQueue() {
  const [filter, setFilter] = useState("pending");
  const q = useQuery({ queryKey: ["admin-kyc", filter], queryFn: () => apiGet<Kyc[]>(`/admin/kyc?status=${filter}`) });
  const [rejecting, setRejecting] = useState<string | null>(null);
  const done = () => { inv("admin-kyc", "admin-stats", "admin-users"); setRejecting(null); };
  const verify = useMutation({ mutationFn: (id: string) => apiPost(`/admin/kyc/${id}/verify`), onSuccess: () => { toast.success("Owner verified — they've been notified"); done(); }, onError: (e) => toast.error(errMsg(e)) });
  const reject = useMutation({ mutationFn: (a: { id: string; reason: string }) => apiPost(`/admin/kyc/${a.id}/reject`, { reason: a.reason }), onSuccess: () => { toast.success("Sent back to owner with your reason"); done(); }, onError: (e) => toast.error(errMsg(e)) });
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">{["pending", "verified", "rejected", "all"].map((s) => <button key={s} onClick={() => setFilter(s)} className={cn("rounded-full border px-3 py-1 text-xs font-semibold capitalize", filter === s ? "border-violet-brand bg-violet-brand text-white" : "border-line bg-white text-ink-2")} data-testid={`kyc-filter-${s}`}>{s}</button>)}</div>
      {q.data?.length === 0 && <Empty title={filter === "pending" ? "No owners waiting for verification" : "Nothing here"} />}
      <div className="space-y-4">{q.data?.map((k) => (
        <div key={k.owner_id} className="card-soft p-5" data-testid={`kyc-review-${k.owner_id}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-lg font-bold text-ink">{k.personal.full_name}</p><p className="text-xs text-ink-2">{k.business.legal_name}{k.business.brand_name && ` · ${k.business.brand_name}`} · submitted {fmtDate(k.submitted_at)}</p></div>
            <Pill tone={statusTone(k.status)}>{k.status}</Pill>
          </div>
          <div className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
            <div><p className="text-xs font-bold uppercase text-ink-2">Personal</p><p>DOB {k.personal.dob || "—"} · {k.personal.gender || "—"}</p><p>{k.personal.phone}{k.personal.alt_phone && ` / ${k.personal.alt_phone}`}</p><p className="truncate">{k.personal.email}</p></div>
            <div><p className="text-xs font-bold uppercase text-ink-2">Address</p><p>{k.address.line1}</p><p>{[k.address.city, k.address.district, k.address.state, k.address.pincode].filter(Boolean).join(", ")}</p></div>
            <div><p className="text-xs font-bold uppercase text-ink-2">Identity & business</p><p>Host type: <b>{k.business.host_type === "registered_business" ? "Registered business" : "Individual host"}</b></p><p>{ID_LABEL[k.identity.id_type]}: <b>{k.identity.id_number}</b></p><p>PAN: <b>{k.identity.pan_number}</b></p><p>GSTIN: {k.business.gstin || "—"} · Licence: {k.business.trade_license || "—"}</p></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-4 rounded-xl bg-lav-3 p-3">
            <DocLink id={k.docs.photo} label="Photograph" testid={`kyc-review-photo-${k.owner_id}`} />
            <DocLink id={k.docs.id_proof_front || k.docs.id_proof} label={`${ID_LABEL[k.identity.id_type]} front`} testid={`kyc-review-id-front-${k.owner_id}`} />
            <DocLink id={k.docs.id_proof_back || k.docs.id_proof} label={`${ID_LABEL[k.identity.id_type]} back`} testid={`kyc-review-id-back-${k.owner_id}`} />
            <DocLink id={k.docs.pan_card} label="PAN card" testid={`kyc-review-pan-${k.owner_id}`} />
            <DocLink id={k.docs.business_doc} label={k.business.gst_registered?"GST certificate":"Business proof"} testid={`kyc-review-business-${k.owner_id}`} />
            {k.docs.trade_license_doc&&<DocLink id={k.docs.trade_license_doc} label="Trade licence / registration proof" testid={`kyc-review-trade-${k.owner_id}`} />}
          </div>
          {k.rejection_reason && <p className="mt-3 text-xs text-[#B91C1C]">Last rejection: {k.rejection_reason}</p>}
          {k.status === "pending" && <div className="mt-4 flex justify-end gap-2">
            <button onClick={() => setRejecting(k.owner_id)} className="inline-flex items-center gap-1.5 rounded-full border border-[#FCA5A5] bg-white px-4 py-2 text-sm font-semibold text-[#B91C1C]" data-testid={`kyc-reject-${k.owner_id}`}><XCircle className="h-4 w-4" />Reject</button>
            <button disabled={verify.isPending} onClick={() => verify.mutate(k.owner_id)} className="inline-flex items-center gap-1.5 rounded-full bg-[#16A34A] px-4 py-2 text-sm font-semibold text-white" data-testid={`kyc-verify-${k.owner_id}`}><BadgeCheck className="h-4 w-4" />Verify owner</button>
          </div>}
        </div>))}</div>
      <RejectDialog open={!!rejecting} title="Reject owner verification" pending={reject.isPending} onClose={() => setRejecting(null)} onConfirm={(reason) => rejecting && reject.mutate({ id: rejecting, reason })} />
    </div>
  );
}

export function PropertyReview() {
  const props = useQuery({ queryKey: ["admin-props"], queryFn: () => apiGet<AdminProperty[]>("/admin/properties") });
  const [rejecting, setRejecting] = useState<string | null>(null);
  const done = () => { inv("admin-props", "admin-stats"); setRejecting(null); };
  const approve = useMutation({ mutationFn: (id: string) => apiPost(`/admin/properties/${id}/approve`), onSuccess: () => { toast.success("Property approved & live"); done(); }, onError: (e) => toast.error(errMsg(e)) });
  const reject = useMutation({ mutationFn: (a: { id: string; reason: string }) => apiPost(`/admin/properties/${a.id}/reject`, { reason: a.reason }), onSuccess: () => { toast.success("Sent back to owner"); done(); }, onError: (e) => toast.error(errMsg(e)) });
  const setStatus = useMutation({ mutationFn: (a: { id: string; status: string }) => apiPatch(`/admin/properties/${a.id}/status`, { status: a.status }), onSuccess: () => { toast.success("Property status updated"); done(); }, onError: (e) => toast.error(errMsg(e)) });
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
