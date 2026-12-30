import { PropertyImage } from "@/components/PropertyImage";
import { useMe } from "@/lib/useMe";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  BedDouble,
  Building2,
  CalendarCheck,
  ChevronRight,
  Clock3,
  CreditCard,
  FileCheck2,
  FileText,
  GraduationCap,
  IndianRupee,
  ListChecks,
  MapPin,
  Phone,
  Receipt,
  ShieldCheck,
  Star,
  UsersRound,
} from "lucide-react";
import { toast } from "sonner";
import { apiPut, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { fmtDate, inr, roomTypeLabel, stayLength } from "@/lib/format";
import type { HostelReview, Payment, StudentDashboard } from "@/lib/types";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ContactOwner } from "./ContactOwner";

type CurrentStay = NonNullable<StudentDashboard["stay"]>;
const states = {
  mine: ["Your bed", "bg-blue-50 text-blue-800"],
  occupied: ["Occupied", "bg-emerald-50 text-emerald-800"],
  reserved: ["Reserved", "bg-amber-50 text-amber-900"],
  vacant: ["Vacant", "bg-slate-100 text-slate-600"],
} as const;

function BedStatus({ stay: s }: { stay: CurrentStay }) {
  const [selected, select] = useState<number>();
  const profile = useMe().data?.profile;
  const resident = s.roommates?.find((r) => selected !== undefined && r.bed === selected);
  const beds = s.beds ?? [];
  if (!beds.length) return null;
  return (
    <section className="card-soft rounded-lg p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <UsersRound size={19} className="text-blue-700" />
          {beds.length === 1 ? "Your bed" : "Beds & roommates"}
        </h2>
        <span className="text-xs text-ink-2">
          Room {s.room_number} · {beds.length} {beds.length === 1 ? "bed" : "beds"}
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {beds.map((b) => {
          const mate = s.roommates?.find((r) => r.bed === b.bed);
          const [label, tone] = states[b.status];
          return (
            <div key={b.bed} className="rounded-lg border border-line p-3" data-testid={"stay-bed-" + b.bed}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <BedDouble size={17} className="text-ink-2" />
                  Bed {b.bed}
                </span>
                <span className={"rounded-lg px-2 py-1 text-xs font-medium " + tone}>{label}</span>
              </div>
              {mate ? (
                <button
                  type="button"
                  onClick={() => select(b.bed)}
                  className="mt-3 flex w-full items-center gap-2 text-left"
                >
                  <ProfilePhoto src={mate.avatar_url} className="size-9" />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block truncate font-medium">{mate.name}</span>
                    <span className="text-xs text-blue-700">View profile</span>
                  </span>
                  <ChevronRight className="text-blue-700" size={16} />
                </button>
              ) : b.status === "mine" ? (
                <div className="mt-3 flex items-center gap-2 text-sm">
                  <ProfilePhoto src={profile?.avatar_url} className="size-9" />
                  <span className="truncate">{s.student_name || "You"}</span>
                </div>
              ) : (
                <p className="mt-3 text-xs text-ink-2">
                  {b.status === "reserved" ? "Held for allocation" : "No resident assigned"}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <Dialog
        open={!!resident}
        onOpenChange={(open) => {
          if (!open) select(undefined);
        }}
      >
        {resident && (
          <DialogContent className="rounded-lg p-6">
            <DialogTitle>Roommate profile</DialogTitle>
            <div className="flex items-center gap-3">
              <ProfilePhoto src={resident.avatar_url} className="size-12" />
              <div className="min-w-0 break-words">
                <h3 className="text-base font-semibold">{resident.name}</h3>
                <p className="text-ink-2">
                  Room {s.room_number} · Bed {resident.bed}
                </p>
              </div>
            </div>
            <div className="flex gap-3 rounded-lg bg-slate-50 p-4">
              <GraduationCap size={20} className="shrink-0 text-blue-800" />
              <div className="min-w-0 break-words">
                <p className="font-medium">{resident.college || "Institute not listed"}</p>
                <p className="text-ink-2">
                  {[resident.course, resident.study_year].filter(Boolean).join(" · ")}
                </p>
              </div>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}

function Review({ stay: s }: { stay: CurrentStay }) {
  const [open, setOpen] = useState(false);
  const [stars, rate] = useState(0);
  const [comment, write] = useState("");
  const locked = !s.check_in || stayLength(s) === "Upcoming";
  const save = useMutation({
    mutationFn: () => apiPut<HostelReview>("/student/stays/" + s.id + "/review", { rating: stars, comment }),
    onSuccess: (review) => {
      queryClient.setQueryData<StudentDashboard>(["student-dash"], (d) =>
        d?.stay?.id === s.id ? { ...d, stay: { ...d.stay, review } } : d,
      );
      for (const key of ["student-dash", "property", "properties", "wishlist"])
        queryClient.invalidateQueries({ queryKey: [key] });
      toast.success("Review published");
      setOpen(false);
    },
    onError: (e) => toast.error(errMsg(e, "Couldn’t save your review")),
  });
  return (
    <section className="card-soft rounded-lg p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <Star size={18} className="fill-amber-400 text-amber-500" />
        Your hostel review
      </h2>
      {s.review ? (
        <div className="mt-3 text-sm">
          <span className="font-medium">{s.review.rating} / 5</span>{" "}
          <span className="text-xs text-ink-2">· {fmtDate(s.review.updated_at)}</span>
          <p className="mt-2 line-clamp-4 break-words">{s.review.comment}</p>
        </div>
      ) : (
        <p className="mt-2 text-sm leading-6 text-ink-2">
          {locked
            ? "You can write a review after check-in."
            : "Help other students choose a hostel by sharing your experience."}
        </p>
      )}
      {!locked && (
        <button
          type="button"
          className="btn-outline mt-4 w-full !py-2 text-sm"
          onClick={() => {
            write(s.review?.comment ?? "");
            rate(s.review?.rating ?? 0);
            setOpen(true);
          }}
        >
          {s.review ? "Edit review" : "Write a review"}
        </button>
      )}
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!save.isPending) setOpen(v);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-lg p-6 sm:max-w-md">
          <DialogTitle className="mr-5 break-words">Review {s.property_name}</DialogTitle>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (stars && comment.trim() && !save.isPending) save.mutate();
            }}
          >
            <div role="group" aria-label="Hostel rating" className="flex flex-wrap items-center gap-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <button
                  type="button"
                  className="p-1.5"
                  key={i}
                  aria-label={i + " stars"}
                  aria-pressed={stars === i}
                  onClick={() => rate(i)}
                >
                  <Star
                    className={i <= stars ? "fill-amber-400 text-amber-500" : "text-slate-300"}
                    size={25}
                  />
                </button>
              ))}
              <span className="ml-2 text-ink-2">
                {["", "Poor", "Fair", "Good", "Very good", "Excellent"][stars]}
              </span>
            </div>
            <label className="block font-medium">
              Your review
              <textarea
                className="rn-field mt-2 font-normal"
                rows={5}
                value={comment}
                maxLength={1000}
                required
                placeholder="How were the rooms, meals and facilities?"
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <p className="rounded-lg bg-blue-50 p-3 text-xs leading-5 text-blue-900">
              Your rating and comments will appear publicly as “Resident”. Leave out private details, names
              and room numbers.
            </p>
            <button className="btn-pill w-full" disabled={!stars || !comment.trim() || save.isPending}>
              {save.isPending ? "Saving…" : "Publish review"}
            </button>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export function StayOverview({ stay: s, payments, onTab }: {
  stay: CurrentStay; payments?: Payment[]; onTab: (tab: string) => void;
}) {
  const charges = payments?.filter(pay => pay.stay_id === s.id && pay.status !== "waived") ?? [];
  const deposit = charges.find(pay => pay.type === "deposit");
  const rent = charges.find(pay => pay.type === "rent" && pay.status !== "paid");
  const chargeLabel = (pay: Payment) => {
    if (pay.status === "paid") return pay.manual && !pay.receipt_file ? "Paid · Receipt pending" : "Paid · View receipt";
    if (pay.review_pending || pay.cash_request) return "Awaiting owner verification";
    return pay.cash_collection_requested ? "Cash requested" : "Due " + fmtDate(pay.due_date);
  };
  const p = s.property,
    photo = p?.images?.[0];
  const [broken, fail] = useState(false);
  const mine = s.beds?.find((b) => b.status === "mine")?.bed ?? s.bed;
  const rules = p?.house_rules?.length ? p.house_rules : s.house_rules;
  const status =
    s.status === "notice_given" ? "On notice" : stayLength(s) === "Upcoming" ? "Upcoming" : "Active stay";
  const details = [
    [CalendarCheck, "Check-in", fmtDate(s.check_in), "bg-blue-50 text-blue-800"],
    [Clock3, "Length of stay", stayLength(s), "bg-teal-50 text-teal-800"],
    [IndianRupee, "Monthly rent", inr(s.rent_amount), "bg-orange-50 text-orange-800"],
    [ShieldCheck, "Security deposit", inr(s.deposit_amount), "bg-indigo-50 text-indigo-800"],
  ] as const;
  const actions = [
    ["rent", "Rent payments", CreditCard, "text-blue-700"],
    ["bills", "Bills & receipts", Receipt, "text-teal-700"],
    ["agreement", "Agreement", FileCheck2, "text-indigo-700"],
    ["report", "Report an issue", AlertTriangle, "text-orange-700"],
  ] as const;
  return (
    <div className="space-y-5">
      <section data-testid="stay-details-card" className="card-soft overflow-hidden rounded-lg">
        <div className="flex flex-col gap-5 p-4 sm:flex-row sm:items-center sm:p-5">
          <div className="grid h-40 shrink-0 place-items-center overflow-hidden rounded-lg bg-gradient-to-br from-[#183656] to-[#2565ac] text-white sm:h-36 sm:w-[30%] sm:max-w-64">
            {photo && !broken ? (
              <PropertyImage loading="lazy"
                className="size-full object-cover"
                src={photo}
                alt={p?.name || s.property_name}
                onError={() => fail(true)}
              />
            ) : (
              <Building2 size={54} strokeWidth={1.2} />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={
                  "inline-flex items-center gap-2 rounded-lg px-2 py-1 text-xs font-medium " +
                  (status === "Active stay" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900")
                }
              >
                <span className="size-1.5 rounded-full bg-current" />
                {status}
              </span>
              {p?.status === "active" && (
                <Link
                  className="flex items-center gap-1 text-xs font-medium text-blue-700"
                  to={"/property/" + s.property_id}
                >
                  View hostel <ArrowUpRight size={14} />
                </Link>
              )}
            </div>
            <h2 className="mt-2 break-words text-xl font-semibold tracking-tight sm:text-2xl">
              {p?.name || s.property_name}
            </h2>
            <p className="mt-1 flex items-start gap-1 text-sm text-ink-2">
              <MapPin size={15} className="mt-0.5 shrink-0" />
              {[p?.address, p?.city || s.property_city, p?.pincode].filter(Boolean).join(", ") ||
                "Address unavailable"}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs font-medium">
              {[
                "Room " + s.room_number,
                mine ? "Bed " + mine : "",
                s.floor != null ? "Floor " + s.floor : "",
                roomTypeLabel(s.room_type),
              ]
                .filter(Boolean)
                .map((item) => (
                  <span key={item} className="rounded-lg bg-slate-100 px-3 py-1.5 text-slate-700">
                    {item}
                  </span>
                ))}
            </div>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-4 border-t border-line p-4 sm:p-5 xl:grid-cols-4">
          {details.map(([Icon, title, value, tone]) => (
            <div className="flex min-w-0 items-center gap-3" key={title}>
              <span className={"hidden size-10 shrink-0 place-items-center rounded-lg sm:grid " + tone}>
                <Icon size={19} />
              </span>
              <div>
                <dt className="text-xs text-ink-2">{title}</dt>
                <dd className="mt-1 text-sm font-semibold">{value}</dd>
                {title === "Security deposit" && deposit && (
                  <dd><button className="fin-link text-xs" onClick={() => onTab("bills")}>{chargeLabel(deposit)} →</button></dd>
                )}
                {title === "Monthly rent" && rent && (
                  <dd><button className="fin-link text-xs" onClick={() => onTab("rent")}>{chargeLabel(rent)} →</button></dd>
                )}
              </div>
            </div>
          ))}
        </dl>
      </section>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(285px,1fr)]">
        <div className="min-w-0 space-y-5">
          <BedStatus stay={s} />
          <section className="card-soft rounded-lg p-5">
            <h2 className="mb-3 flex items-center gap-2 font-semibold">
              <FileText size={18} className="text-blue-700" />
              Stay services
            </h2>
            <div className="grid gap-2 sm:grid-cols-2">
              {actions.map(([id, label, Icon, tone]) => (
                <button
                  key={id}
                  onClick={() => onTab(id)}
                  data-testid={"stay-quick-" + id}
                  className="flex items-center gap-2 rounded-lg border border-line px-3 py-3 text-left text-sm font-medium transition hover:bg-blue-50"
                >
                  <Icon className={"shrink-0 " + tone} size={17} />
                  <span>
                    {label}
                    {id === "agreement" && (
                      <small className="block font-normal text-ink-2">
                        {s.agreement_signed ? "Signed" : "Signature pending"}
                      </small>
                    )}
                  </span>
                  <ChevronRight className="ml-auto shrink-0 text-ink-2" size={15} />
                </button>
              ))}
            </div>
          </section>
          {!!rules?.length && (
            <section className="card-soft rounded-lg p-5">
              <h2 className="flex items-center gap-2 font-semibold">
                <ListChecks size={19} className="text-blue-700" />
                Hostel rules
              </h2>
              <ul className="mt-3 list-disc space-y-2 break-words pl-5 text-sm text-ink-2">
                {rules.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
        <div className="min-w-0 space-y-5">
          <section className="card-soft rounded-lg p-5">
            <div className="mb-4 flex items-center gap-3">
              <ProfilePhoto src={s.owner.avatar_url} className="size-11" />
              <div className="min-w-0">
                <p className="text-xs text-ink-2">Hostel owner</p>
                <h2 className="break-words font-semibold">{s.owner.name}</h2>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <ContactOwner pid={s.property_id} />
              {s.owner.phone && (
                <a
                  className="flex items-center gap-1.5 text-sm font-medium text-blue-800"
                  href={"tel:" + s.owner.phone.replace(/[^+0-9]/g, "")}
                >
                  <Phone size={14} />
                  {s.owner.phone}
                </a>
              )}
            </div>
          </section>
          <Review stay={s} />
        </div>
      </div>
    </div>
  );
}
