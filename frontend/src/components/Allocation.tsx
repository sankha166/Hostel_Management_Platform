import { Loading } from "@/components/Loading";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BedDouble, FileCheck2, ExternalLink, MessageSquare, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { apiGet, apiPost } from "@/lib/api";
import type { Booking } from "@/lib/types";
import { fmtDate, inr } from "@/lib/format";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { docs } from "./StudentProfile";
import { useAction } from "./PropertyPanels";

export function ChatLink({ id }: { id?: string }) {
  return id ? (
    <Link
      className="inline-flex items-center gap-1.5 text-sm font-medium text-violet-brand hover:underline"
      to={"/messages?c=" + id}
    >
      <MessageSquare size={15} />
      Chat
    </Link>
  ) : null;
}

type Submission = {
  types?: Record<string, string>;
  submitted_at: string;
  profile: Record<string, string>;
  documents: string[];
};
type Option = {
  room_id: string;
  room_number: string;
  floor: number;
  beds: number[];
  quiz: boolean;
  match: number | null;
  roommates: { name: string; bed: number; match: number | null }[];
};
export function StudentSubmission({
  bid,
  checked,
  onCheck,
}: {
  bid: string;
  checked?: string;
  onCheck?: (v: string) => void;
}) {
  const url = "/owner/bookings/" + bid + "/submission";
  const q = useQuery({
    queryKey: ["submission", bid],
    queryFn: () => apiGet<Submission>(url),
    retry: false,
    staleTime: 0,
    refetchInterval: onCheck ? 15000 : false,
  });
  const data = q.data;
  useEffect(() => {
    if (checked && checked !== data?.submitted_at) onCheck?.("");
  }, [checked, data?.submitted_at, onCheck]);
  if (q.isLoading) return <Loading label="Loading submitted profile" layout="profile" className="py-4" />;
  if (!data) return (
    <p className="text-xs text-ink-2">Student documents unavailable. Ask the student to submit them from My Stay.</p>
  );
  return (
    <section className="space-y-3 rounded-lg border border-line bg-card p-4 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        <FileCheck2 size={18} className="text-violet-brand" />
        Admission documents · {fmtDate(data.submitted_at)}
      </h3>
      <div className="flex items-start gap-4">
        <img
          src={"/api" + url + "/photo"}
          className="size-16 rounded-lg object-cover"
          alt="Submitted student photograph"
        />
        <dl className="grid min-w-0 flex-1 grid-cols-1 gap-2 break-words sm:grid-cols-2 md:grid-cols-3">
          {[
            ["full_name", "Full name"],
            ["dob", "Date of birth"],
            ["email", "Email"],
            ["phone", "Phone"],
            ["gender", "Gender"],
            ["blood_group", "Blood group"],
            ["city", "City"],
            ["district", "District"],
            ["state", "State"],
            ["pincode", "PIN"],
            ["college", "Institute"],
            ["institute_type", "Institute type"],
            ["course", "Course"],
            ["study_year", "Study year"],
            ["college_address", "Campus"],
            ["college_city", "Campus city"],
            ["college_district", "Campus district"],
            ["college_state", "Campus state"],
            ["college_pincode", "Campus PIN"],
            ["guardian_relation", "Relationship"],
            ["alternate_name", "Alternate contact"],
            ["alternate_relation", "Relationship"],
            ["alternate_phone", "Alternate phone"],
            ["guardian_name", "Guardian"],
            ["guardian_phone", "Guardian phone"],
            ["address", "Address"],
          ]
            .filter(([key]) => data.profile[key])
            .map(([key, label]) => (
              <div key={key}>
                <dt className="text-xs text-ink-2">{label}</dt>
                <dd>{key === "dob" ? fmtDate(data.profile[key]) : data.profile[key]}</dd>
              </div>
            ))}
        </dl>
      </div>
      <div className="flex flex-wrap gap-2">
        {docs
          .filter(([key]) => data.documents.includes(key))
          .map(([key, label, Icon]) => (
            <a
              href={"/api" + url + "/" + key}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800"
              key={key}
              target="_blank"
              rel="noreferrer"
            >
              <Icon size={14} />
              {label}
              {data.types?.[key] ? " · " + data.types[key] : ""} <ExternalLink size={12} />
            </a>
          ))}
      </div>
      {onCheck && (
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={checked === data.submitted_at}
            onChange={(e) => onCheck(e.target.checked ? data.submitted_at : "")}
          />
          I reviewed this profile and the supporting documents for this admission.
        </label>
      )}
    </section>
  );
}

export function Allocation({ b }: { b: Booking }) {
  const [open, show] = useState(false);
  return (
    <>
      <button data-testid={"booking-approve-" + b.id} className="btn-pill gap-2" onClick={() => show(true)}>
        <BedDouble size={17} />
        {b.status === "accepted" || b.deposit_paid ? "Review & allocate" : b.quote?.deposit_amount ? "Review request" : "Assign room"}
      </button>
      {open && <AllocationDialog b={b} close={() => show(false)} />}
    </>
  );
}
function AllocationDialog({ b, close }: { b: Booking; close: () => void }) {
  const url = "/owner/bookings/" + b.id;
  const q = useQuery({ queryKey: ["choices", b.id], staleTime: 0, refetchInterval: 15000, queryFn: () => apiGet<Option[]>(url + "/options") });
  // Keep an explicit selection stable when the order changes or a vacancy disappears.
  const [room, setRoom] = useState(b.room_id ?? "");
  const [bed, setBed] = useState(b.bed ?? 0);
  const [review, setReview] = useState("");
  const today = b.business_date ?? new Date().toISOString().slice(0, 10);
  const [start, setStart] = useState(b.move_in_date && b.move_in_date > today ? b.move_in_date : today);
  const selected = q.data?.find(r => r.room_id === room);
  const chosen = bed && selected?.beds.includes(bed) ? bed : undefined;
  const invite = b.status === "new" && !!b.quote?.deposit_amount;
  const reviewRequired = b.status === "accepted" || !!b.deposit_paid;
  const action = useAction(close);
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="!max-w-[min(96vw,800px)] !flex flex-col !gap-4 max-h-[92dvh] overflow-hidden rounded-lg">
        <header>
          <DialogTitle className="pr-8 text-xl font-semibold">
            {invite ? "Approve deposit request" : "Room allocation"}
          </DialogTitle>
          <p className="mt-1 text-sm text-ink-2">
            {b.student_name} · {inr(b.quote?.rent_amount)} / month {b.deposit_paid && " · Deposit paid"}
          </p>
        </header>
        <div className="min-h-0 space-y-4 overflow-y-auto pr-1">
          {reviewRequired && <StudentSubmission bid={b.id} checked={review} onCheck={setReview} />}
          {b.status === "accepted" && (
            <div className="rounded-lg bg-blue-500/10 p-3 text-sm">
              <p className="font-semibold">Due after allocation</p>
              <p>First rent {inr(b.quote?.rent_amount)}{b.quote?.deposit_amount ? " · Security deposit " + inr(b.quote.deposit_amount) : ""}</p>
              <p className="mt-1 text-xs text-ink-2">Choose any available bed below. Match scores are a guide.</p>
            </div>
          )}
          {invite && (
            <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
              This offer reserves a bed. The student must accept, submit their profile and pay{" "}
              {inr(b.quote?.deposit_amount)} before final allocation.
            </p>
          )}
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              <Users size={17} />
              Compare vacant rooms
              <button type="button" className="fin-link ml-auto" disabled={q.isFetching} onClick={() => q.refetch()}>
                {q.isFetching ? "Refreshing…" : "Refresh beds"}
              </button>
            </h3>
            <p className="mt-1 text-xs text-ink-2">
              Available rooms with the same type, capacity and rate.{" "}
              {!!q.data?.length && (q.data[0].quiz
                ? "Ranked by average match. Only residents with a completed survey count."
                : b.survey_required ? "A completed survey is required." : "Student survey unavailable. Choose a bed manually.")}
            </p>
          </div>
          {q.isError ? (
            <button onClick={() => q.refetch()}>Retry loading rooms</button>
          ) : q.isLoading ? (
            <Loading label="Checking beds" layout="rows" className="py-2" />
          ) : !q.data?.length ? (
            <p>No matching beds available.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {q.data.map((r) => (
                <button
                  type="button"
                  key={r.room_id}
                  aria-pressed={selected?.room_id === r.room_id}
                  className={
                    "rounded-lg border border-line p-3 text-left text-sm " +
                    (selected?.room_id === r.room_id ? "bg-blue-50 text-blue-900" : "bg-card")
                  }
                  onClick={() => {
                    setRoom(r.room_id);
                    setBed(r.room_id === b.room_id && b.bed && r.beds.includes(b.bed) ? b.bed : 0);
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">
                      {selected?.room_id === r.room_id && "✓ "}Room {r.room_number}
                    </span>
                    {r.match != null && (
                      <span className="rounded-lg bg-emerald-100 px-2 py-1 text-xs text-emerald-900">
                        {r.match}% average
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs">
                    Floor {r.floor} · {r.beds.length === 1 ? "Vacant bed" : "Vacant beds"} {r.beds.join(", ")}{b.room_id === r.room_id && (b.bed ? " · Reserved" : " · Requested")}
                  </p>
                  {!r.roommates.length && <p className="mt-2 text-xs">No current roommates</p>}
                  {r.roommates.map((m, i) => (
                    <p key={i} className="mt-2 text-xs">
                      {m.bed && "Bed " + m.bed + " · "}{m.name} · {m.match != null ? m.match + "%" : "No match data"}
                    </p>
                  ))}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 text-sm">
            <label>
              Bed
              <select
                className="rn-field mt-1"
                disabled={!selected} value={chosen ?? ""}
                onChange={(e) => setBed(+e.target.value)}
              >
                <option value="">{selected ? "Select bed" : "Select room first"}</option>
                {selected?.beds.map((n) => (
                  <option key={n} value={n}>
                    Bed {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Check-in
              <input
                className="rn-field mt-1"
                type="date"
                min={today}
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
          </div>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <ChatLink id={b.conversation_id} />
          <button
            className="btn-pill"
            disabled={
              action.isPending ||
              q.isError || !q.isFetchedAfterMount || (b.survey_required && !selected?.quiz) ||
              !chosen ||
              !selected?.beds.includes(chosen) ||
              !start ||
              start < today ||
              (reviewRequired && !review)
            }
            onClick={() =>
              action.mutate({
                run: () =>
                  apiPost(url + "/approve", {
                    room_id: selected?.room_id,
                    bed: chosen,
                    check_in: start,
                    reviewed: !!review,
                    submitted_at: review,
                  }),
                message: invite ? "Deposit offer sent" : "Room allocated and student notified",
              }, { onError: () => void q.refetch() })
            }
          >
            {invite ? "Send deposit offer" : "Confirm room & check-in"}
          </button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
