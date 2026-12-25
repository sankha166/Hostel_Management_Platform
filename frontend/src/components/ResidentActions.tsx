import { PayButton } from "./Collections";
import { Download, Search, BellRing, ChevronLeft, ChevronRight } from "lucide-react";
import { TenantProfileDialog, TenantProfileButton, PaymentBadge, paymentMethod, exportPayments } from "./TenantProfile";
import type { Complaint } from "@/lib/types";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import type { Booking, Payment, Stay } from "@/lib/types";
import { apiDownload, apiGet, apiPost, apiUpload, errMsg } from "@/lib/api";
import { fmtDate, inr } from "@/lib/format";
import { useAction, due } from "./PropertyPanels";

const download = (path: string) =>
  apiDownload("/pdf/" + path, path.replace("/", "-") + ".pdf").catch((e) =>
    toast.error(errMsg(e, "Download failed")),
  );
export function Receipt({ p, owner = false }: { p: Payment; owner?: boolean }) {
  const a = useAction();
  if (p.manual && !p.receipt_file)
    return owner ? (
      <label className="cursor-pointer text-violet-brand">
        Upload PDF
        <input
          disabled={a.isPending}
          type="file"
          className="sr-only"
          accept="application/pdf"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && confirm("Issue this final receipt to " + p.student_name + "?"))
              a.mutate({
                run: () => apiUpload("/owner/payments/" + p.id + "/receipt", f),
                message: "Receipt delivered",
              });
            e.target.value = "";
          }}
        />
      </label>
    ) : (
      <span>Receipt pending</span>
    );
  return (
    <button className="font-medium text-violet-brand" onClick={() => download("receipt/" + p.id)}>
      Receipt ↓
    </button>
  );
}
export function Person({ name, src }: { name: string; src?: string }) {
  return (
    <span className="inline-flex items-center gap-2.5 text-left">
      <span className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-blue-50 text-sm font-semibold text-blue-700">
        {name?.slice(0, 1).toUpperCase() || "?"}
        {src && (
          <img
            src={src}
            alt=""
            referrerPolicy="no-referrer"
            onError={(e) => (e.currentTarget.hidden = true)}
            className="absolute inset-0 size-full object-cover"
          />
        )}
      </span>
      <span className="break-words font-semibold">{name}</span>
    </span>
  );
}
export function Ledger({ pays, allPayments = pays }: { pays: Payment[]; allPayments?: Payment[] }) {
  const [filter,setFilter] = useState("all"), [search,setSearch]=useState(""), [page,setPage]=useState(0);
  const a = useAction();
  const rows=pays.filter(p=>(filter==="all"||p.status===filter)&&[p.student_name,p.property_name,p.description,p.transaction_id,p.period,p.room_number,p.bed].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const pages=Math.max(1,Math.ceil(rows.length/10)), index=Math.min(page,pages-1);
  const visible=rows.slice(index*10,index*10+10);
  const today=new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Kolkata"});
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4 sm:p-5">
        <div><h2 className="text-base font-semibold text-ink">Transactions & rent ledger</h2><p className="mt-1 text-xs text-ink-2">{rows.length} matching charges</p></div>
        <button className="btn-outline !py-2 text-xs" disabled={!rows.length} onClick={()=>exportPayments(rows)}><Download size={15}/> Export CSV</button>
        <div className="flex w-full flex-wrap items-center gap-2">
          <div className="relative min-w-[180px] flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-2"/><input aria-label="Search payment ledger" className="rn-field !pl-9" placeholder="Search tenant, room, property or reference" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></div>
          <div className="flex flex-wrap gap-1.5" aria-label="Filter payment status">{["all","paid","pending","overdue","waived"].map(v=><button type="button" aria-pressed={filter===v} key={v} onClick={()=>{setFilter(v);setPage(0)}} className={"rounded-md px-3 py-2 text-xs font-medium capitalize "+(filter===v?"bg-[#1765c0] text-white":"bg-lav-3 text-ink-2 hover:text-ink")}>{v}</button>)}</div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="rn-table rn-ledger md:min-w-[760px]" data-testid="payments-table">
          <thead>
            <tr>
              {["Tenant", "Description", "Date", "Amount", "Method", "Status", "Action"].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => (
              <tr key={p.id}>
                <td>
                  <TenantProfileButton target={{propertyId:p.property_id,studentId:p.student_id,name:p.student_name,avatar:p.avatar_url,stayId:p.stay_id??undefined}}><Person name={p.student_name} src={p.avatar_url}/></TenantProfileButton>
                  <small className="block text-ink-2">{p.property_name}{p.room_number?" · Room "+p.room_number:""}{p.bed?" · Bed "+p.bed:""}</small>
                </td>
                <td>
                  {p.description}
                  <small className="block">{p.period}</small>
                </td>
                <td data-label={p.status==="paid"?"Paid":"Due"}>{fmtDate(p.paid_date||p.due_date)}</td>
                <td data-label="Amount">{inr(p.amount)}</td>
                <td data-label="Method">{paymentMethod(p)}</td>
                <td data-label="Status"><PaymentBadge payment={p}/></td>
                <td>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <TenantProfileButton initialTab={1} target={{propertyId:p.property_id,studentId:p.student_id,name:p.student_name,avatar:p.avatar_url,stayId:p.stay_id??undefined}}>History</TenantProfileButton>
                    {due(p)&&!p.review_pending&&!p.cash_request&&<button disabled={a.isPending||p.reminder_date===today} className="inline-flex items-center gap-1 text-violet-brand disabled:opacity-50" onClick={()=>a.mutate({run:()=>apiPost("/owner/payments/"+p.id+"/reminder"),message:"In-app reminder sent"})}><BellRing size={13}/>{p.reminder_date===today?"Reminded today":"Send reminder"}</button>}
                    {p.review_pending && (
                      <div className="grid gap-1">
                        <span>
                          {p.account_label} · {p.review_method}
                        </span>
                        <span className="max-w-48 break-all">{p.review_reference}</span>
                        <button
                          className="btn-soft"
                          disabled={a.isPending}
                          onClick={() =>
                            confirm(
                              "Confirm receipt of " + inr(p.amount) + " from " + p.student_name + "?",
                            ) &&
                            a.mutate({
                              run: () =>
                                apiPost("/owner/payments/" + p.id + "/review", {
                                  accept: true,
                                  reference: p.review_reference,
                                }),
                              message: "Payment verified",
                            })
                          }
                        >
                          Verify payment
                        </button>
                        {p.account_label && (
                          <button
                            className="text-red-600"
                            disabled={a.isPending}
                            onClick={() => {
                              const note = prompt("Reason for returning this reference");
                              if (note?.trim())
                                a.mutate({
                                  run: () =>
                                    apiPost("/owner/payments/" + p.id + "/review", {
                                      accept: false,
                                      reference: p.review_reference,
                                      note,
                                    }),
                                  message: "Reference returned",
                                });
                            }}
                          >
                            Return with reason
                          </button>
                        )}
                      </div>
                    )}
                    {due(p) && !p.review_pending && !p.cash_request && (
                      <button
                        disabled={a.isPending}
                        className="font-semibold text-violet-brand"
                        onClick={() =>
                          confirm(
                            "Confirm receipt of " +
                              inr(p.amount) +
                              " in cash from " +
                              p.student_name +
                              "? The tenant must countersign.",
                          ) &&
                          a.mutate({
                            run: () => apiPost("/owner/payments/" + p.id + "/record-cash"),
                            message: "Waiting for tenant confirmation",
                          })
                        }
                      >
                        Collect cash
                      </button>
                    )}
                    {p.status === "paid" && <Receipt p={p} owner />}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-8 text-center text-sm text-ink-2">{allPayments.length?"No charges match your filters.":"No charges yet."}</p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs text-ink-2">
        <span>{rows.length?index*10+1:0}–{Math.min((index+1)*10,rows.length)} of {rows.length} transactions</span>
        <div className="flex items-center gap-2"><button aria-label="Previous page" className="rounded-md border border-line p-2 disabled:opacity-40" disabled={index===0} onClick={()=>setPage(index-1)}><ChevronLeft size={15}/></button><span>{index+1} / {pages}</span><button aria-label="Next page" className="rounded-md border border-line p-2 disabled:opacity-40" disabled={index+1>=pages} onClick={()=>setPage(index+1)}><ChevronRight size={15}/></button></div>
      </div>
    </>
  );
}
export function Directory({
  tenants,
  bookings,
}: {
  bookings: Booking[];
  reports: Complaint[];
  tenants: Stay[];
  pays: Payment[];
}) {
  const [q, set] = useState(""),
    [sp, change] = useSearchParams();
  const invites = bookings.filter(
    (b) =>
      (b.source === "owner" || b.status === "invited" || (!!b.bed && !b.payment_id)) &&
      [b.student_name, b.student_email, b.room_number].join(" ").toLowerCase().includes(q.toLowerCase()),
  );
  const rows = tenants.filter((t) =>
    [t.student_name, t.room_number, t.resident?.phone, t.resident?.email]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase()),
  );
  const t = tenants.find((x) => x.id === sp.get("stay"));

  return (
    <>
      <div className="mb-4 flex items-center gap-3">
        <input
          className="rn-field max-w-sm"
          placeholder="Search by name, room, phone or email"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <span className="text-xs">{rows.length} tenants</span>
      </div>
      {!!invites.length && (
        <section className="card-soft mb-5 p-5">
          <h2 className="mb-2 font-semibold">Tenant invitations</h2>
          {invites.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
              <TenantProfileButton target={{propertyId:b.property_id,studentId:b.student_id,name:b.student_name,avatar:b.avatar_url}}><Person name={b.student_name} src={b.avatar_url}/></TenantProfileButton>
              <span>{b.student_email}</span>
              <span>
                Room {b.room_number} · Bed {b.bed}
              </span>
              <span className="rounded-lg bg-blue-50 px-3 py-1 text-blue-800">
                {b.status === "invited"
                  ? "Awaiting tenant"
                  : b.status === "approved"
                    ? "Accepted"
                    : b.decision || "Declined or cancelled"}
              </span>
            </div>
          ))}
        </section>
      )}
      <div className="card-soft overflow-auto">
        <table className="rn-table min-w-[800px]">
          <thead>
            <tr>
              {["Name", "Room", "Phone", "Email", "Check-in", "Rent", "Status"].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr
                key={x.id}
                className="cursor-pointer"
                onClick={() => change({ tab: "tenants", stay: x.id })}
              >
                <td>
                  <button onClick={e=>{e.stopPropagation();change({tab:"tenants",stay:x.id})}} className="font-semibold text-violet-brand">
                    <Person name={x.student_name} src={x.resident?.avatar_url} />
                  </button>
                </td>
                <td>
                  {x.room_number}
                  {x.bed && " · " + x.bed}
                </td>
                <td>{x.resident?.phone || "—"}</td>
                <td>{x.resident?.email}</td>
                <td>{fmtDate(x.check_in)}</td>
                <td>{inr(x.rent_amount)}</td>
                <td>{x.pending_dues ? "Dues pending" : "Clear"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="p-5 text-sm">No matching tenants.</p>}
      </div>
      {t&&<TenantProfileDialog key={t.id} target={{propertyId:t.property_id,studentId:t.student_id,name:t.student_name,avatar:t.resident?.avatar_url,stayId:t.id}} onClose={()=>change({tab:"tenants"})}/>}
    </>
  );
}
export function StudentActions() {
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
  const actions = [
    ...(bookings.data ?? []).filter((b) => b.status === "invited"),
    ...(payments.data ?? []).filter((p) => p.cash_request && due(p)),
  ];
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
        ?.filter((b) => b.status === "holding")
        .map((b) => {
          const p = payments.data?.find((x) => x.id === b.payment_id);
          return (
            <section key={b.id} className="card-soft mb-5 grid gap-3 p-5">
              <h2 className="font-semibold">{b.property_name} · Deposit reservation</h2>
              <p className="text-sm">
                Security deposit {inr(b.quote?.deposit_amount ?? 0)} · Monthly rent{" "}
                {inr(b.quote?.rent_amount ?? 0)}. The bed is held until payment is verified or the reservation
                is released.
              </p>
              {p && (
                <div className="flex flex-wrap items-center gap-4">
                  <PayButton p={p} />
                  {!p.review_pending && !p.cash_request && (
                    <button
                      className="text-sm text-red-600"
                      onClick={() =>
                        confirm("Release this bed? Only cancel if you have not paid.") &&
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
      {actions.map((item) => {
        const invite = "student_email" in item;
        const answer = (accept: boolean, signature = "") =>
          a.mutate({
            run: () =>
              apiPost(invite ? "/student/invitations/" + item.id : "/student/payments/" + item.id + "/cash", {
                accept,
                signature,
                request_id: "cash_request" in item ? item.cash_request : undefined,
              }),
            message: accept ? "Confirmed" : "Declined",
          });
        return (
          <form
            key={item.id}
            className="card-soft mb-5 grid gap-3 p-5 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              answer(true, String(new FormData(e.currentTarget).get("signature")));
            }}
          >
            <h2 className="text-lg font-semibold">
              {item.property_name} · {invite ? "Room invitation" : "Confirm cash payment"}
            </h2>
            {"student_email" in item ? (
              <>
                <p>
                  Room {item.room_number} · Bed {item.bed} · From {fmtDate(item.move_in_date)} · Rent{" "}
                  {inr(item.quote?.rent_amount ?? 0)}/mo · Refundable deposit{" "}
                  {inr(item.quote?.deposit_amount ?? 0)}
                </p>
                <p>
                  {item.house_rules?.map((x, i) => (
                    <span key={i} className="block">
                      • {x}
                    </span>
                  ))}
                  Rent is due by the 25th. Give 30 days’ notice before leaving. House rules apply. Dues and
                  damages may be deducted from the deposit.
                </p>
                <p>
                  Accepting closes your other requests, allocates the bed if available and creates the
                  agreement, rent and deposit charges. Pay online in My Stay or confirm cash after collection.
                </p>
              </>
            ) : (
              <p>
                {item.description} · {inr(item.amount)}. Sign only if you handed this amount to the collector.
              </p>
            )}
            <input
              className="rn-field max-w-sm"
              name="signature"
              required
              placeholder="Type your registered name to sign"
            />
            <div className="flex gap-3">
              <button disabled={a.isPending} className="btn-pill">
                {invite ? "Accept & sign" : "I paid in cash"}
              </button>
              <button
                type="button"
                className="btn-outline"
                disabled={a.isPending}
                onClick={() => answer(false)}
              >
                {invite ? "Decline" : "Dispute"}
              </button>
            </div>
          </form>
        );
      })}
    </>
  );
}
