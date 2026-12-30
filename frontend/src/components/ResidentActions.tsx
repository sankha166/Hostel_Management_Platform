import { bookingLabel, placement, surveyLabel } from "@/lib/invitations";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { stayLength } from "@/lib/format";
import { Link, useLocation } from "react-router-dom";
import { ProfileGate, useAdmission } from "./ProfileGate";
import { ChatLink } from "./Allocation";
import { CollectCash, CashDialog, canCollectCash } from "./CashCollection";
import { ChargeMark, MethodMark, ReviewDialog, Receipt, PreviousAttachment } from "./FinanceTools";
import { ChevronRight as ProfileArrow, UsersRound, BadgeCheck, FileCheck2 } from "lucide-react";
import { PayButton } from "./Collections";
import { Download, Search, BellRing, ChevronLeft, ChevronRight } from "lucide-react";
import { TenantProfileDialog, TenantProfileButton, PaymentBadge, exportPayments } from "./TenantProfile";
import type { Complaint } from "@/lib/types";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import type { Booking, Payment, Stay, RoommateProfile } from "@/lib/types";
import { apiGet, apiPost } from "@/lib/api";
import { fmtDate, inr } from "@/lib/format";
import type { Room } from "@/lib/types";
import { InviteTenant, useAction, due } from "./PropertyPanels";

export function Person({ name, src, status }: { name: string; src?: string; status?: string }) {
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2.5 text-left">
      <ProfilePhoto src={src} />
      <span className="min-w-0 break-words font-semibold [overflow-wrap:anywhere]">
        {name}
        {status && <small className="font-normal">{status}</small>}
      </span>
    </span>
  );
}
export function Ledger({
  pays,
  allPayments = pays,
  title = "Transactions & rent ledger",
}: {
  pays: Payment[];
  allPayments?: Payment[];
  title?: string;
}) {
  const [filter, setFilter] = useState("all"),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0);
  const a = useAction();
  const [sp, change] = useSearchParams(),
    [selected, setSelected] = useState<Payment | null>(null);
  const current = allPayments.find((p) => p.id === (selected?.id ?? sp.get("payment")));
  const target = current && (current.review_pending || current.status === "paid") ? current : null;
  const close = () => {
    setSelected(null);
    if (sp.has("payment")) {
      const next = new URLSearchParams(sp);
      next.delete("payment");
      change(next, { replace: true });
    }
  };
  const receiptDue = (p: Payment) => p.status === "paid" && p.manual && !p.receipt_file;
  const rows = pays.filter(
    (p) =>
      (filter === "all" ||
        (filter === "review"
          ? p.review_pending
          : filter === "receipt"
            ? receiptDue(p)
            : p.status === filter && !p.review_pending)) &&
      [
        p.student_name,
        p.property_name,
        p.description,
        p.type,
        p.transaction_id,
        p.review_reference,
        p.period,
        p.room_number,
        p.bed,
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const pages = Math.max(1, Math.ceil(rows.length / 10)),
    index = Math.min(page, pages - 1);
  const visible = rows.slice(index * 10, index * 10 + 10);
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" });
  return (
    <>
      {current && canCollectCash(current) && (current.cash_collection_requested || current.cash_request) && (
        <CashDialog options={[current]} close={close} />
      )}
      {target && (
        <ReviewDialog
          key={target.id + "-" + target.review_id + "-" + target.status}
          p={target}
          close={close}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4 sm:p-5">
        <div>
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <p className="mt-1 text-xs text-ink-2">{rows.length} matching charges</p>
        </div>
        <button
          className="btn-outline !py-2 text-xs"
          disabled={!rows.length}
          onClick={() => exportPayments(rows)}
        >
          <Download size={15} /> Export CSV
        </button>
        <div className="flex w-full flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2" />
            <input
              aria-label="Search payment ledger"
              className="rn-field !pl-9"
              placeholder="Search tenant, room, property or reference"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
            />
          </div>
          <div className="flex flex-wrap gap-1.5" aria-label="Filter payment status">
            {["all", "review", "receipt", "paid", "pending", "overdue", "waived"].map((v) => (
              <button
                type="button"
                aria-pressed={filter === v}
                key={v}
                onClick={() => {
                  setFilter(v);
                  setPage(0);
                }}
                className={
                  "rounded-md px-3 py-2 text-xs font-medium capitalize " +
                  (filter === v ? "bg-[#1765c0] text-white" : "bg-lav-3 text-ink-2 hover:text-ink")
                }
              >
                {v === "review"
                  ? "Review (" + pays.filter((p) => p.review_pending).length + ")"
                  : v === "receipt"
                    ? "Receipt due (" + pays.filter(receiptDue).length + ")"
                    : v}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="rn-table rn-ledger fin-ledger md:min-w-[800px]" data-testid="payments-table">
          <thead>
            <tr>
              {["Tenant", "Description", "Date", "Amount", "Method", "Status", "Action"].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => (
              <tr key={p.id} className={p.review_pending ? "fin-review-row" : undefined}>
                <td>
                  <TenantProfileButton
                    target={{
                      propertyId: p.property_id,
                      studentId: p.student_id,
                      name: p.student_name,
                      avatar: p.avatar_url,
                      stayId: p.stay_id ?? undefined,
                    }}
                  >
                    <Person name={p.student_name} src={p.avatar_url} />
                  </TenantProfileButton>
                  <small className="block text-ink-2">
                    {p.property_name}
                    {p.room_number ? " · Room " + p.room_number : ""}
                    {p.bed ? " · Bed " + p.bed : ""}
                  </small>
                </td>
                <td>
                  <ChargeMark type={p.type} />
                  <PreviousAttachment p={p} />
                  <small className="mt-1 block max-w-44 break-words text-ink-2">
                    {[p.description, p.period].filter(Boolean).join(" · ")}
                  </small>
                </td>
                <td data-label={p.status === "paid" ? "Paid" : "Due"}>
                  {fmtDate(p.paid_date || p.due_date)}
                </td>
                <td data-label="Amount">{inr(p.amount)}</td>
                <td data-label="Method">
                  <MethodMark
                    method={
                      p.review_pending
                        ? p.review_method
                        : p.cash_request || p.cash_collection_requested
                          ? "cash"
                          : p.method
                    }
                  />
                </td>
                <td data-label="Status">
                  <PaymentBadge payment={p} />
                </td>
                <td>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <TenantProfileButton
                      initialTab={1}
                      target={{
                        propertyId: p.property_id,
                        studentId: p.student_id,
                        name: p.student_name,
                        avatar: p.avatar_url,
                        stayId: p.stay_id ?? undefined,
                      }}
                    >
                      History
                    </TenantProfileButton>
                    {due(p) && !p.review_pending && !p.cash_request && !p.cash_collection_requested && (
                      <button
                        disabled={a.isPending || p.reminder_date === today}
                        className="inline-flex items-center gap-1 text-violet-brand disabled:opacity-50"
                        onClick={() =>
                          a.mutate({
                            run: () => apiPost("/owner/payments/" + p.id + "/reminder"),
                            message: "In-app reminder sent",
                          })
                        }
                      >
                        <BellRing size={13} />
                        {p.reminder_date === today ? "Reminded today" : "Send reminder"}
                      </button>
                    )}
                    {p.review_pending && (
                      <button className="fin-primary" onClick={() => setSelected(p)}>
                        <FileCheck2 size={15} /> Review & sign
                      </button>
                    )}
                    {p.status === "paid" && (
                      <button className="fin-link" onClick={() => setSelected(p)}>
                        Details
                      </button>
                    )}
                    <CollectCash payments={[p]} />
                    {p.status === "paid" && <Receipt p={p} owner />}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="p-8 text-center text-sm text-ink-2">
            {allPayments.length ? "No charges match your filters." : "No charges yet."}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-ink-2">
        <span>
          {rows.length ? index * 10 + 1 : 0}–{Math.min((index + 1) * 10, rows.length)} of {rows.length}{" "}
          transactions
        </span>
        <div className="flex items-center gap-2">
          <button
            aria-label="Previous page"
            className="rounded-md border border-line p-2 disabled:opacity-40"
            disabled={index === 0}
            onClick={() => setPage(index - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          <span>
            {index + 1} / {pages}
          </span>
          <button
            aria-label="Next page"
            className="rounded-md border border-line p-2 disabled:opacity-40"
            disabled={index + 1 >= pages}
            onClick={() => setPage(index + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    </>
  );
}
export function Directory({
  tenants,
  bookings,
  pays,
  rooms,
  propertyName,
}: {
  propertyName?: string;
  rooms?: Room[];
  bookings: Booking[];
  reports: Complaint[];
  tenants: Stay[];
  pays: Payment[];
}) {
  const [scope, setScope] = useState("all");
  const [q, setQuery] = useState("");
  const [sp, change] = useSearchParams();
  const query = q.trim().toLowerCase();
  const matches = (...values: unknown[]) => values.join(" ").toLowerCase().includes(query);
  const invites = bookings.filter(
    (b) => (b.status === "invited" || (b.source === "owner" && ["accepted", "holding"].includes(b.status)))
      && matches(b.student_name, b.student_email, placement(b)),
  );
  const byStay = new Map<string, Payment[]>();
  for (const p of pays) {
    if (!p.stay_id || !due(p)) continue;
    const charges = byStay.get(p.stay_id) ?? [];
    charges.push(p);
    byStay.set(p.stay_id, charges);
  }
  const hasDues = (t: Stay) => byStay.has(t.id) || !!t.pending_dues;
  const rows = tenants.filter(
    (t) =>
      (scope === "all" || hasDues(t) === (scope === "dues")) &&
      matches(
        t.student_name,
        t.room_number,
        t.bed,
        t.resident?.phone,
        t.resident?.email,
        t.resident?.college,
      ),
  );
  const [reviewId, setReviewId] = useState("");
  const review = pays.find((p) => p.id === reviewId && p.review_pending);
  const selected = tenants.find((t) => t.id === sp.get("stay"));
  const view = (id: string) => change({ tab: "tenants", stay: id });

  return (
    <>
      <section className="card-soft w-full min-w-0 overflow-hidden rounded-lg">
        <header className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
          <div className="flex items-center gap-3">
            <span className="fin-mark blue">
              <UsersRound size={19} />
            </span>
            <div>
              <h2 className="font-semibold">Tenant directory</h2>
              <p className="text-xs text-ink-2">
                {tenants.length} residents · {tenants.filter(hasDues).length} with dues
              </p>
            </div>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:flex-1 md:justify-end">
            <div className="relative min-w-[200px] flex-1 max-sm:basis-full sm:max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2" size={15} />
              <input
                type="search"
                aria-label="Find tenant"
                className="rn-field !pl-9"
                placeholder="Name, room, phone or email"
                value={q}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {rooms && <InviteTenant propertyName={propertyName} rooms={rooms} bookings={bookings} />}
            <div className="fin-segment" role="group" aria-label="Filter tenant balances">
              {["all", "dues", "clear"].map((k) => (
                <button
                  key={k}
                  className="whitespace-nowrap"
                  aria-pressed={scope === k}
                  onClick={() => setScope(k)}
                >
                  {k === "dues" ? "With dues" : k === "clear" ? "Clear" : "All"}
                </button>
              ))}
            </div>
          </div>
        </header>
        <div className="overflow-x-auto" role="region" aria-label="Tenant directory" tabIndex={0}>
          <p className="px-4 pb-3 text-xs text-ink-2 md:hidden">
            Scroll sideways for room, rent and payment details.
          </p>
          <table className="rn-table rn-tenants" data-testid="tenants-table">
            <thead>
              <tr>
                {["Tenant", "Contact", "Room / Bed", "Move-in", "Monthly rent", "Dues", "Actions"].map(
                  (label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((x) => {
                const charges = byStay.get(x.id) ?? [];
                const reviews = charges.filter((p) => p.review_pending);
                const count = charges.length || x.pending_dues || 0;
                const total = charges.reduce((n, p) => n + p.amount, 0);
                const overdue = charges.some((p) => p.status === "overdue" && canCollectCash(p));
                return (
                  <tr key={x.id}>
                    <td>
                      <button
                        type="button"
                        className="text-left hover:text-violet-brand"
                        onClick={() => view(x.id)}
                      >
                        <Person
                          name={x.student_name}
                          src={x.resident?.avatar_url}
                          status={x.status === "notice_given" ? "Notice given" : "Active"}
                        />
                      </button>
                    </td>
                    <td>
                      {x.resident?.phone || "—"}
                      <small>{x.resident?.email || "Email unavailable"}</small>
                    </td>
                    <td>
                      <span className="whitespace-nowrap font-medium">
                        {x.room_number || "—"}
                        {x.bed ? " · Bed " + x.bed : ""}
                      </span>
                      <small className="capitalize">
                        {[x.room_type?.replaceAll("_", " "), x.floor != null ? "Floor " + x.floor : ""]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </td>
                    <td className="whitespace-nowrap">
                      {fmtDate(x.check_in)}
                      <small>{stayLength(x)}</small>
                      {x.expected_check_out && <small>Until {fmtDate(x.expected_check_out)}</small>}
                    </td>
                    <td className="whitespace-nowrap font-medium">
                      {inr(x.rent_amount)}
                      {x.deposit_amount != null && (
                        <small className="font-normal">{inr(x.deposit_amount)} deposit</small>
                      )}
                    </td>
                    <td>
                      {count ? (
                        <>
                          <span className={"fin-tag " + (overdue ? "coral" : "amber")}>
                            {total ? inr(total) : count + " due"}
                          </span>
                          {total > 0 && (
                            <small>
                              {reviews.length === count
                                ? "In review"
                                : charges.every((p) => p.cash_request)
                                  ? "Verify cash"
                                  : count + " due"}
                            </small>
                          )}
                        </>
                      ) : (
                        <span className="fin-tag teal">
                          <BadgeCheck size={14} /> Clear
                        </span>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-col items-start gap-2 whitespace-nowrap">
                        <button className="fin-link" onClick={() => view(x.id)}>
                          View profile <ProfileArrow size={14} />
                        </button>
                        {reviews.length === 1 && (
                          <button className="fin-link" onClick={() => setReviewId(reviews[0].id)}>
                            Review & sign
                          </button>
                        )}
                        <CollectCash payments={charges} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!rows.length && (
            <p className="p-8 text-center text-sm text-ink-2">
              {tenants.length ? "No matching residents." : "No tenants have moved in yet."}
            </p>
          )}
        </div>
        <footer className="border-t border-line px-5 py-3 text-xs text-ink-2" aria-live="polite">
          Showing {rows.length} of {tenants.length} residents
        </footer>
      </section>
      {!!invites.length && scope === "all" && (
        <section className="card-soft mt-5 overflow-hidden rounded-lg">
          <h2 className="p-4 font-semibold">Tenant invitations</h2>
          <div className="overflow-x-auto">
            <table className="rn-table min-w-[680px]" aria-label="Tenant invitations">
              <thead className="bg-muted">
                <tr>
                  {["Tenant", "Email", "Room / Bed", "Status"].map((k) => (
                    <th scope="col" key={k}>
                      {k}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {invites.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <TenantProfileButton
                        target={{
                          propertyId: b.property_id,
                          studentId: b.student_id,
                          name: b.student_name,
                          avatar: b.avatar_url,
                        }}
                      >
                        <Person name={b.student_name} src={b.avatar_url} />
                      </TenantProfileButton>
                    </td>
                    <td>{b.student_email}</td>
                    <td>
                      {placement(b)}
                      {b.source === "owner" && <span className="block text-xs text-ink-2">{surveyLabel(b)}</span>}
                    </td>
                    <td>
                      <Link className="fin-tag blue" to={"/owner/properties/" + b.property_id + "?tab=requests"}>
                        {bookingLabel(b)} →
                      </Link>{" "}
                      <ChatLink id={b.conversation_id} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {review && (
        <ReviewDialog key={review.id + "-" + review.review_id} p={review} close={() => setReviewId("")} />
      )}
      {selected && (
        <TenantProfileDialog
          key={selected.id}
          target={{
            propertyId: selected.property_id,
            studentId: selected.student_id,
            name: selected.student_name,
            avatar: selected.resident?.avatar_url,
            stayId: selected.id,
          }}
          onClose={() => change({ tab: "tenants" })}
        />
      )}
    </>
  );
}
function SurveyStep({ b }: { b: Booking }) {
  if (b.source !== "owner") return <Link className="fin-link" to="/student/roommates">Compatibility Survey</Link>;
  return (
    <div className={"flex flex-wrap items-center gap-3 rounded-lg p-3 text-sm " + (
      b.survey_completed ? "bg-emerald-500/10" : b.survey_pending ? "bg-amber-500/10" : "bg-blue-500/10"
    )}>
      {b.survey_completed ? <BadgeCheck size={20} /> : <UsersRound size={20} />}
      <div className="min-w-40 flex-1">
        <p className="font-semibold">{surveyLabel(b)}</p>
        <p className="mt-1 text-xs text-ink-2">
          {b.survey_pending ? "Complete all five questions before your room can be assigned."
            : b.survey_completed ? "Your owner can compare match scores. Your answers stay private."
            : "Help your owner match you with roommates. You can skip this step."}
        </p>
      </div>
      <Link className="fin-link" to={"/student/roommates?invitation=" + b.id}>
        {b.survey_completed ? "Edit survey" : "Take compatibility survey"} →
      </Link>
    </div>
  );
}

export function StudentActions() {
  const { state } = useLocation();
  const bookings = useQuery({
    queryKey: ["my-bookings"],
    queryFn: () => apiGet<Booking[]>("/student/bookings"),
    refetchInterval: 15000,
  });
  const payments = useQuery({
    queryKey: ["student-payments"],
    queryFn: () => apiGet<Payment[]>("/student/payments"),
    refetchInterval: 15000,
  });
  const a = useAction();
  const invitations = (bookings.data ?? []).filter(b => b.status === "invited");
  const admission = useAdmission(!!bookings.data?.some(b => ["invited", "accepted", "holding"].includes(b.status)));
  const survey = useQuery({
    queryKey: ["roommate-profile"],
    queryFn: () => apiGet<RoommateProfile | null>("/student/roommate-profile"),
    enabled: invitations.some(b => b.source === "owner"),
  });
  return (
    <>
      {(bookings.isError || payments.isError) && (
        <button
          className="btn-outline mb-4"
          onClick={() => {
            bookings.refetch();
            payments.refetch();
          }}
        >
          Retry invitations and payments
        </button>
      )}
      {bookings.data
        ?.filter((b) => b.status === "new")
        .map((b) => (
          <section
            key={b.id}
            className="card-soft mb-4 flex flex-wrap items-center justify-between gap-3 p-5"
          >
            <div>
              <h3 className="font-semibold">{b.property_name}</h3>
              <p className="text-sm text-ink-2">
                {b.priority ? "Deposit request" : "Booking request"} · Awaiting owner approval
              </p>
            </div>
            <ChatLink id={b.conversation_id} />
          </section>
        ))}
      {bookings.data
        ?.filter((b) => b.status === "accepted")
        .map((b) => (
          <section key={b.id} className="card-soft mb-5 grid gap-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{b.property_name} · Invitation accepted</h2>
              <ChatLink id={b.conversation_id} />
            </div>
            <p className="text-sm">{placement(b)} · {inr(b.quote?.rent_amount)}/month · From {fmtDate(b.move_in_date)}</p>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-blue-500/10 p-3 text-sm">
              <div className="min-w-48 flex-1">
                <p className="font-semibold">{b.submitted ? "Awaiting owner review" : "Share your admission documents"}</p>
                <p className="mt-1 text-xs text-ink-2">Your place is reserved. Rent{b.quote?.deposit_amount ? " and deposit" : ""} will appear after room assignment.</p>
              </div>
              {admission.data?.ready ? (
                <button className="fin-link" disabled={a.isPending} onClick={() =>
                  confirm("Share your current profile, emergency contacts and supporting documents with this owner?") &&
                  a.mutate({run: () => apiPost("/student/bookings/" + b.id + "/submit"), message: "Documents shared"})
                }>{b.submitted ? "Resubmit documents" : "Share documents"}</button>
              ) : !b.submitted && <Link className="fin-link" to="/profile?return=/student/stay">Complete profile →</Link>}
            </div>
            {!b.survey_completed && <SurveyStep b={b} />}
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-2">
              <span>{b.survey_completed && "✓ Compatibility survey complete"}</span>
              <button className="text-rose-600 dark:text-rose-300" disabled={a.isPending}
                onClick={() => confirm("Withdraw from this offer and release your place?") && a.mutate({
                  run: () => apiPost("/student/invitations/" + b.id + "/withdraw"), message: "Offer withdrawn",
                })}>Withdraw</button>
            </div>
          </section>
        ))}
      {bookings.data
        ?.filter((b) => b.status === "holding")
        .map((b) => {
          const p = payments.data?.find((x) => x.id === b.payment_id);
          return (
            <section key={b.id} className="card-soft mb-5 grid gap-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">
                  {b.property_name} · {b.deposit_paid ? "Deposit confirmed" : "Deposit reservation"}
                </h2>
                <ChatLink id={b.conversation_id} />
              </div>
              <div className="grid gap-3 rounded-lg bg-lav-3 p-4 text-sm sm:grid-cols-3">
                {[
                  ["Security deposit", inr(b.quote?.deposit_amount)],
                  ["Monthly rent", inr(b.quote?.rent_amount)],
                  ["Requested check-in", fmtDate(b.move_in_date)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <p className="text-xs text-ink-2">{label}</p>
                    <strong className="mt-1 block text-base font-semibold">{value}</strong>
                  </div>
                ))}
              </div>
              <p className="text-sm font-medium">{placement(b)}</p>
              <SurveyStep b={b} />
              <ol className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                {["Reservation", "Deposit", "Document review", "Room assignment"].map((step, index) => {
                  const current = b.deposit_paid ? 2 : 1;
                  return (
                    <li
                      key={step}
                      className={
                        "flex items-center gap-2 rounded-lg p-2 " +
                        (index < current
                          ? "bg-emerald-50 text-emerald-800"
                          : index === current
                            ? "bg-blue-50 text-blue-800"
                            : "text-ink-2")
                      }
                    >
                      {index < current ? <BadgeCheck size={16} /> : <span>{index + 1}.</span>}
                      {index === 1 && p?.review_pending ? "Verifying deposit" : step}
                    </li>
                  );
                })}
              </ol>
              <p className="text-sm text-ink-2">
                {b.deposit_paid
                  ? b.survey_pending ? "Deposit paid. Complete the survey to continue with allocation."
                    : "The owner will confirm your room and check-in after reviewing your documents."
                  : "Your place stays reserved during payment and document review."}
              </p>
              {p && (
                <div className="flex flex-wrap items-center gap-4">
                  {p.status === "paid" ? (
                    <Receipt p={p} />
                  ) : b.submitted ? (
                    <PayButton initiallyOpen={state?.pay === p.id} p={p} />
                  ) : null}
                  {!b.submitted && <ProfileGate ready={admission.data?.ready} />}
                  {admission.data?.ready && (
                    <button
                      className="fin-link"
                      disabled={a.isPending}
                      onClick={() =>
                        confirm("Share your latest profile and documents with this owner?") &&
                        a.mutate({
                          run: () => apiPost("/student/bookings/" + b.id + "/submit"),
                          message: "Documents submitted",
                        })
                      }
                    >
                      {b.submitted ? "Resubmit updated documents" : "Submit documents"}
                    </button>
                  )}
                  {due(p) && !p.review_pending && !p.cash_request && (
                    <button
                      className="text-sm text-red-600"
                      onClick={() =>
                        confirm("Release this reservation? Only cancel if you have not paid.") &&
                        a.mutate({
                          run: () => apiPost("/bookings/" + b.id + "/release"),
                          message: "Reservation released",
                        })
                      }
                    >
                      Cancel reservation
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      {invitations.map((item) => {
        const ownerOffer = item.source === "owner";
        const profileReady = !!admission.data?.ready;
        const ready = profileReady && (!ownerOffer || !item.survey_required || !!survey.data);
        const answer = (accept: boolean, signature = "") =>
          a.mutate({
            run: () => apiPost("/student/invitations/" + item.id, {
              accept, ...(ownerOffer ? {share_profile: accept} : {signature}),
            }),
            message: accept ? "Invitation accepted" : "Invitation declined",
          });
        return (
          <form key={item.id} className="card-soft mb-5 grid gap-3 p-4 text-sm sm:gap-4 sm:p-5"
            onSubmit={e => {
              e.preventDefault();
              if (ready && !a.isPending) answer(true, String(new FormData(e.currentTarget).get("signature") ?? ""));
            }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="min-w-0 flex-1 text-base font-semibold">{item.property_name} · Room invitation</h2>
              <ChatLink id={item.conversation_id} />
            </div>
            <div>
              <p className="font-medium">{placement(item)} · From {fmtDate(item.move_in_date)}</p>
              <p className="mt-1 text-ink-2">{inr(item.quote?.rent_amount)}/month · {item.quote?.deposit_amount
                ? inr(item.quote.deposit_amount) + " refundable deposit" : "No security deposit"}</p>
            </div>
            {ownerOffer ? (
              <>
                <div className="divide-y divide-line rounded-lg border border-line">
                  <div className="flex flex-wrap items-center gap-3 p-3">
                    <FileCheck2 className="text-blue-600" size={20} />
                    <div className="min-w-40 flex-1">
                      <p className="font-medium">Profile and documents</p>
                      <p className="text-xs text-ink-2">{profileReady ? "All required details and documents are ready"
                        : admission.data ? admission.data.completed + " of " + admission.data.total + " completed"
                        : admission.isError ? "Couldn’t check your profile" : "Checking your profile…"}</p>
                    </div>
                    {admission.isError ? <button type="button" className="fin-link" onClick={() => admission.refetch()}>Retry</button>
                      : <Link className="fin-link" to="/profile?return=/student/stay">{profileReady ? "Review" : "Complete profile"} →</Link>}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 p-3">
                    <UsersRound className="text-blue-600" size={20} />
                    <div className="min-w-40 flex-1">
                      <p className="font-medium">Compatibility survey</p>
                      <p className="text-xs text-ink-2">{survey.data ? "Completed" : item.survey_required ? "Required before acceptance" : "Optional"}</p>
                    </div>
                    {survey.isError ? <button type="button" className="fin-link" onClick={() => survey.refetch()}>Retry</button>
                      : <Link className="fin-link" to={"/student/roommates?invitation=" + item.id}>{survey.data ? "Edit survey" : "Take survey"} →</Link>}
                  </div>
                </div>
                <div className="rounded-lg bg-blue-500/10 p-3 leading-relaxed">
                  The owner reviews your documents and assigns a bed before you pay {item.quote?.deposit_amount ? "the deposit and rent" : "rent"}.
                  {item.room_group && " Acceptance reserves a place if available."}
                </div>
              </>
            ) : (
              <>
                <ProfileGate ready={admission.data?.ready} />
                <p>Sign the offer to continue to the deposit and document review.</p>
                <input className="rn-field max-w-sm" name="signature" required placeholder="Type your registered name to sign" />
              </>
            )}
            {!!item.house_rules?.length && <div>
              <p className="font-medium">House rules</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-ink-2">{item.house_rules.map((rule, i) => <li key={i}>{rule}</li>)}</ul>
            </div>}
            {ownerOffer && <p className="text-xs leading-relaxed text-ink-2">
              Accepting shares your admission profile, documents, blood group and guardian details with this owner.
              Share guardian documents only with permission. Survey answers stay private.
            </p>}
            <div className="flex flex-wrap gap-3">
              <button className="btn-pill" disabled={a.isPending || !ready}>
                {ownerOffer ? "Accept & share profile" : "Accept & continue"}
              </button>
              <button type="button" className="btn-outline" disabled={a.isPending} onClick={() => answer(false)}>Decline</button>
            </div>
          </form>
        );
      })}
    </>
  );
}
