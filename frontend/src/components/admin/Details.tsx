import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowUpRight, MapPin } from "lucide-react";
import { DocLink } from "@/components/uploads";
import { PhotoStrip } from "@/components/photos";
import { PropertyImage } from "@/components/PropertyImage";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { KycDetail } from "@/components/AdminReview";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiPost, apiPatch, errMsg } from "@/lib/api";
import { refreshRecords } from "@/lib/queryClient";
import { adminLink, label, type Queue } from "@/lib/admin";
import { fmtDate, fmtDateTime, inr } from "@/lib/format";
import { useMe } from "@/lib/useMe";
import type { AdminProperty, AdminUser, Complaint } from "@/lib/types";
import type { RecordItem } from "./Records";
import { State } from "./Shared";

function Facts({ values }: { values: Record<string, string | number | null | undefined> }) {
  return (
    <dl className="ad-facts">
      {Object.entries(values).map(([title, value]) => (
        <div key={title}>
          <dt className="ad-muted">{title}</dt>
          <dd>{value || value === 0 ? value : "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
function Action({
  title,
  prompt,
  disabled = false,
  save,
  close,
}: {
  title: string;
  prompt?: string;
  disabled?: boolean;
  save: () => Promise<unknown>;
  close: () => void;
}) {
  const [confirm, set] = useState(false);
  const change = useMutation({
    mutationFn: save,
    onSuccess: () => {
      toast.success("Changes saved");
      close();
    },
    onSettled: () =>
      refreshRecords(
        "admin-records",
        "admin-stats",
        "owner-props",
        "owner-dash",
        "owner-complaints",
        "notifications",
        "properties",
        "property",
        "property-search-facets",
        "cities",
        "dashboard-activity",
      ),
  });
  return (
    <div>
      {confirm && (
        <p role="alert" className="mb-3 text-sm">
          {prompt}
        </p>
      )}
      {change.error && (
        <p role="alert" className="mb-3 text-sm text-red-600 dark:text-red-300">
          {errMsg(change.error)}
        </p>
      )}
      <div className="ad-controls justify-end">
        {confirm && (
          <button className="ad-btn" disabled={change.isPending} onClick={() => set(false)}>
            Cancel
          </button>
        )}
        <button
          className="ad-btn primary"
          disabled={disabled || change.isPending}
          onClick={() => (prompt && !confirm ? set(true) : change.mutate())}
        >
          {change.isPending ? "Saving…" : confirm ? "Confirm change" : title}
        </button>
      </div>
    </div>
  );
}
function Account({ item: r, close }: { item: AdminUser; close: () => void }) {
  const { data } = useMe();
  const [role, set] = useState<string>(r.role);
  return (
    <>
      <div className="flex items-center gap-3">
        <ProfilePhoto src={r.avatar_url} />
        <div className="min-w-0">
          <b>{r.full_name}</b>
          <p className="ad-muted">{r.email}</p>
        </div>
      </div>
      <Facts
        values={{
          Phone: r.phone,
          Joined: fmtDate(r.joined_at),
          "Account ID": r.user_id,
          "Current role": label(r.role),
        }}
      />
      {r.user_id === data?.profile.user_id ? (
        <p className="ad-muted">You cannot change your own role.</p>
      ) : (
        <>
          <label>
            Account role
            <select
              className="mt-1 w-full"
              data-testid={"admin-role-select-" + r.user_id}
              value={role}
              onChange={(e) => set(e.target.value)}
            >
              {["student", "owner", "admin"].map((v) => (
                <option value={v} key={v}>
                  {label(v)}
                </option>
              ))}
            </select>
          </label>
          <Action
            key={role}
            title="Change role"
            prompt={
              "Change " +
              r.email +
              " from " +
              label(r.role) +
              " to " +
              label(role) +
              "? This ends their current sessions." +
              (role === "admin" ? " This grants full administrative access." : "")
            }
            disabled={role === r.role}
            save={() => apiPatch("/admin/users/" + r.user_id + "/role", { role })}
            close={close}
          />
        </>
      )}
    </>
  );
}
function Property({ item: r, close }: { item: AdminProperty; close: () => void }) {
  const [reject, set] = useState(false);
  const [reason, write] = useState("");
  const path = "/admin/properties/" + r.id;
  const target = r.status === "active" ? "suspended" : "active";
  return (
    <>
      <div className="ad-row">
        <b>{r.name}</b>
        <State value={r.status} />
      </div>
      {r.images?.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          {r.images.map((img, i) => (
            <PropertyImage
              key={i}
              src={img}
              loading="lazy"
              alt={"Property photo " + (i + 1)}
              className="h-32 rounded-lg"
            />
          ))}
        </div>
      )}
      <Facts
        values={{
          Owner: r.owner_name,
          Phone: r.contact_phone,
          Type: label(r.type),
          Address: [r.address, r.city, r.district, r.state, r.pincode].filter(Boolean).join(", "),
          Inventory: r.rooms_count + " rooms · " + r.beds_total + " beds",
          Occupancy: r.occupancy + "%",
          Created: fmtDate(r.created_at),
          Submitted: fmtDate(r.submitted_at),
        }}
      />
      <div className="ad-controls">
        {r.lat != null && r.lng != null && (
          <a
            className="ad-link"
            href={"https://www.google.com/maps/search/?api=1&query=" + r.lat + "," + r.lng}
            target="_blank"
            rel="noreferrer"
          >
            <MapPin size={15} />
            View location
          </a>
        )}
        <Link className="ad-link" to={adminLink("analytics") + "&property_id=" + encodeURIComponent(r.id)}>
          Property analytics
          <ArrowUpRight size={15} />
        </Link>
      </div>
      <div className="ad-controls">
        {r.docs?.ownership_doc ? (
          <DocLink
            id={r.docs.ownership_doc}
            label="Ownership proof"
            testid={"property-review-ownership-" + r.id}
          />
        ) : (
          <span className="ad-muted">No ownership proof attached</span>
        )}
        {r.docs?.business_doc && (
          <DocLink
            id={r.docs.business_doc}
            label="GST / licence"
            testid={"property-review-business-" + r.id}
          />
        )}
        {r.docs?.noc_doc && (
          <DocLink id={r.docs.noc_doc} label="NOC" testid={"property-review-noc-" + r.id} />
        )}
      </div>
      {r.review_note && <p>Review note · {r.review_note}</p>}
      {r.status === "pending_review" ? (
        <>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={reject} onChange={(e) => set(e.target.checked)} />
            Request changes from owner
          </label>
          {reject && (
            <label>
              Reason for returning this listing
              <textarea
                className="mt-1 w-full"
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(e) => write(e.target.value)}
                placeholder="Explain what to fix in at least 5 characters"
              />
            </label>
          )}
          <Action
            key={String(reject)}
            title={reject ? "Request changes" : "Approve listing"}
            disabled={reject && reason.trim().length < 5}
            prompt={
              reject
                ? "Send these changes to the owner?"
                : "Confirm that you checked the listing and its documents. Approval makes it visible to students."
            }
            close={close}
            save={() =>
              apiPost(
                path + (reject ? "/reject" : "/approve"),
                reject ? { reason: reason.trim() } : undefined,
              )
            }
          />
        </>
      ) : (
        ["active", "suspended"].includes(r.status) && (
          <Action
            title={target === "active" ? "Restore listing" : "Suspend listing"}
            prompt={
              target === "active"
                ? "Show this listing to students again?"
                : "Hide this listing from students?"
            }
            close={close}
            save={() => apiPatch(path + "/status", { status: target })}
          />
        )
      )}
    </>
  );
}
function Report({ item: r, close }: { item: Complaint; close: () => void }) {
  const [status, set] = useState<string>(r.status);
  const [notes, write] = useState(r.resolution_notes || "");
  const required = status === "resolved" || status === "closed";
  return (
    <>
      <div className="ad-row">
        <b>{r.title}</b>
        <State value={r.priority} />
      </div>
      <Facts
        values={{
          Resident: r.student_name,
          Property: r.property_name,
          Category: label(r.category),
          Reported: fmtDateTime(r.created_at),
          "Response deadline": fmtDateTime(r.sla_deadline),
          Status: label(r.status),
        }}
      />
      <p className="whitespace-pre-wrap">{r.description}</p>
      <PhotoStrip ids={r.photo_ids} prefix={r.id} />
      <label>
        Status
        <select value={status} className="mt-1 w-full" onChange={(e) => set(e.target.value)}>
          {["open", "in_progress", "resolved", "closed"].map((v) => (
            <option key={v} value={v}>
              {label(v)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Resolution notes {required ? "(required)" : ""}
        <textarea
          rows={3}
          className="mt-1 w-full"
          value={notes}
          maxLength={2000}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <Action
        title="Update complaint"
        disabled={
          (status === r.status && notes.trim() === (r.resolution_notes || "")) || (required && !notes.trim())
        }
        close={close}
        save={() => apiPatch("/owner/complaints/" + r.id, { status, resolution_notes: notes.trim() })}
      />
    </>
  );
}
function Body({ item: r, close }: { item: RecordItem; close: () => void }) {
  if ("user_id" in r) return <Account item={r} close={close} />;
  if (!("id" in r)) return <KycDetail ownerId={r.owner_id} close={close} />;
  if ("rooms_count" in r) return <Property item={r} close={close} />;
  if ("title" in r) return <Report item={r} close={close} />;
  return (
    <>
      <div className="ad-row">
        <b>{r.student_name}</b>
        <State value={r.status} />
      </div>
      {"amount" in r ? (
        <Facts
          values={{
            Property: r.property_name,
            Amount: inr(r.amount, 2),
            Charge: label(r.type),
            Description: r.description,
            Due: fmtDate(r.due_date),
            Paid: fmtDate(r.paid_date),
            Method: label(r.method),
            Reference: r.transaction_id,
            "Payment ID": r.id,
          }}
        />
      ) : (
        <Facts
          values={{
            Property: r.property_name,
            Email: r.student_email,
            Requested: fmtDate(r.created_at),
            "Move-in": fmtDate(r.move_in_date),
            Room: r.room_number || "Unassigned",
            Preference: label(r.room_type_pref),
            Message: r.message,
            "Booking ID": r.id,
          }}
        />
      )}
      <p className="ad-muted">
        {"amount" in r
          ? "Payment verification is managed by the property owner."
          : "Room allocation is managed by the property owner."}
      </p>
    </>
  );
}
const titles = {
  verifications: "Owner verification",
  properties: "Property details",
  users: "Account access",
  bookings: "Booking details",
  payments: "Payment details",
  complaints: "Complaint details",
};
export default function Details({ tab, item, close }: { tab: Queue; item: RecordItem; close: () => void }) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className={
          "ad-modal max-h-[90dvh] overflow-y-auto sm:p-6 " +
          (tab === "verifications" ? "sm:max-w-4xl" : "sm:max-w-xl")
        }
      >
        <DialogHeader>
          <DialogTitle>{titles[tab]}</DialogTitle>
        </DialogHeader>
        <Body item={item} close={close} />
      </DialogContent>
    </Dialog>
  );
}
