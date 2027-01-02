import { ProfilePhoto } from "@/components/ProfilePhoto";
import { Loading } from "@/components/Loading";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { BadgeCheck, XCircle } from "lucide-react";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import type { Kyc } from "@/lib/types";
import { Pill, statusTone } from "@/components/shell";
import { usePrivateFile } from "@/components/uploads";
import { KycRecord, KycTimeline, kycDocuments, kycHostLabel } from "@/components/KycRecord";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fmtDate } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";

const inv = (...k: string[]) => k.forEach((x) => queryClient.invalidateQueries({ queryKey: [x] }));

function RejectDialog({
  open,
  title,
  onClose,
  onConfirm,
  pending,
  error,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onConfirm: (r: string) => void;
  pending: boolean;
  error?: string;
}) {
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-lg" data-testid="reject-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <p className="text-xs text-ink-2">
          The owner sees this reason in-app and by email, so be specific about what to fix.
        </p>
        <textarea
          rows={4}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. PAN card image is blurry — please upload a clearer scan"
          className="w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-violet-brand"
          data-testid="reject-reason-input"
        />
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button
            disabled={pending}
            onClick={onClose}
            className="rounded-lg border border-line px-4 py-2 text-sm font-semibold"
          >
            Cancel
          </button>
          <button
            disabled={pending || reason.trim().length < 5}
            onClick={() => onConfirm(reason)}
            className="rounded-lg bg-[#DC2626] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            data-testid="reject-confirm-button"
          >
            Send back to owner
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ReviewProfile({ k }: { k: Kyc }) {
  const photo = usePrivateFile(k.docs.photo);
  return (
    <div className="flex min-w-0 items-center gap-3">
      <ProfilePhoto src={photo.data} alt="Submitted photograph" className="size-16 rounded-lg" />
      <div className="min-w-0">
        <h3 className="break-words text-lg font-semibold text-ink">{k.personal.full_name || "Owner"}</h3>
        <p className="mt-1 break-words text-sm text-ink-2">{k.business.brand_name || kycHostLabel(k)}</p>
        <p className="mt-1 break-all text-xs text-ink-2">{k.personal.email}</p>
        {photo.error && (
          <button type="button" onClick={photo.retry} className="mt-1 text-xs text-violet-brand underline">
            Retry photograph
          </button>
        )}
      </div>
    </div>
  );
}

export function KycDetail({ ownerId, close }: { ownerId: string; close: () => void }) {
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [approving, setApproving] = useState<string | null>(null);
  const [decisionError, setDecisionError] = useState("");
  const q = useQuery({
    queryKey: ["admin-kyc", ownerId],
    queryFn: () => apiGet<Kyc>("/admin/kyc/" + encodeURIComponent(ownerId)),
    gcTime: 0,
    staleTime: 0,
  });
  const done = () => {
    inv("admin-records", "admin-stats", "admin-users", "notifications");
    close();
  };
  const failed = (e: unknown) => {
    setDecisionError(errMsg(e));
    void q.refetch();
    inv("admin-stats", "admin-records");
  };
  const verify = useMutation({
    mutationFn: (id: string) => apiPost<Kyc>(`/admin/kyc/${id}/verify`),
    onSuccess: () => {
      toast.success("Owner verified");
      done();
    },
    onError: failed,
  });
  const reject = useMutation({
    mutationFn: (a: { id: string; reason: string }) =>
      apiPost<Kyc>(`/admin/kyc/${a.id}/reject`, { reason: a.reason }),
    onSuccess: () => {
      toast.success("Changes requested");
      done();
    },
    onError: failed,
  });
  const busy = verify.isPending || reject.isPending;
  const record = q.data;
  if (q.isLoading) return <Loading label="Loading application" layout="rows" />;
  if (!record)
    return (
      <button className="ad-btn" onClick={() => q.refetch()}>
        Retry application
      </button>
    );
  return (
    <div className="min-w-0 space-y-5">
      {record && (
        <section
          className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-line"
          data-testid="kyc-review-detail"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-4 py-5 sm:px-6">
            <ReviewProfile k={record} />
            <div className="flex flex-col items-end gap-1">
              <Pill tone={statusTone(record.status)}>
                {record.status === "rejected"
                  ? "Changes requested"
                  : record.status === "pending"
                    ? record.host_code
                      ? "Re-verification in review"
                      : "Under review"
                    : "Verified"}
              </Pill>
              {record.host_code && <span className="text-xs text-ink-2">{record.host_code}</span>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-slate-200 px-4 py-3 text-xs text-ink-2 sm:px-6 dark:border-line">
            <span>Submitted: {record.submitted_at ? fmtDate(record.submitted_at) : "—"}</span>
            <span>
              Consent: {record.consented_at ? fmtDate(record.consented_at) : "Not recorded (legacy)"}
            </span>
            <span>{kycDocuments(record).filter((d) => d.id).length} uploaded documents</span>
          </div>
          {record.rejection_reason && (
            <p className="whitespace-pre-wrap break-words border-b border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-900 sm:px-6">
              <span className="font-medium">Reviewer feedback: </span>
              {record.rejection_reason}
            </p>
          )}
          <KycRecord k={record} admin prefix={`kyc-review-${record.owner_id}`} />
          <KycTimeline k={record} />
          {record.status === "pending" && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-4 sm:px-6 dark:border-line">
              <p className="text-xs text-ink-2">
                Check identity, documents and applicable registrations before making a decision.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDecisionError("");
                    setRejecting(record.owner_id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-200 px-4 py-2.5 text-sm font-medium text-red-700 disabled:opacity-50"
                  data-testid={`kyc-reject-${record.owner_id}`}
                >
                  <XCircle className="h-4 w-4" />
                  Request changes
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setDecisionError("");
                    setApproving(record.owner_id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-violet-brand px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
                  data-testid={`kyc-verify-${record.owner_id}`}
                >
                  <BadgeCheck className="h-4 w-4" />
                  Approve owner
                </button>
              </div>
            </div>
          )}
          {decisionError && (
            <div role="alert" className="border-t border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {decisionError}
            </div>
          )}
        </section>
      )}
      <RejectDialog
        key={rejecting || "closed"}
        open={!!rejecting}
        title="Request verification changes"
        pending={reject.isPending}
        error={decisionError}
        onClose={() => setRejecting(null)}
        onConfirm={(reason) => rejecting && reject.mutate({ id: rejecting, reason })}
      />
      <Dialog
        open={!!approving}
        onOpenChange={(open) => {
          if (!open && !busy) setApproving(null);
        }}
      >
        <DialogContent className="rounded-lg">
          <DialogHeader>
            <DialogTitle>Approve owner verification?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-ink-2">
            Confirm that you have checked the submitted identity and documents. The owner will receive
            Verified status and can submit property listings.
          </p>
          {decisionError && (
            <p role="alert" className="text-sm text-red-700">
              {decisionError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setApproving(null)}
              className="rounded-md border border-line px-3 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => approving && verify.mutate(approving)}
              className="rounded-md bg-violet-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              data-testid="kyc-approve-confirm"
            >
              {verify.isPending ? "Approving…" : "Approve owner"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
