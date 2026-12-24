import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import type { Booking, Payment, Stay } from "@/lib/types";
import { apiDownload, apiGet, apiPost, apiUpload, errMsg } from "@/lib/api";
import { fmtDate, inr } from "@/lib/format";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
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
export function Ledger({ pays }: { pays: Payment[] }) {
  const [selected, set] = useState<Payment | null>(null);
  const a = useAction();
  const history = selected
    ? pays.filter((p) => p.student_id === selected.student_id && p.property_id === selected.property_id)
    : [];
  function csv() {
    const rows = [
      ["Tenant", "Property", "Description", "Amount INR", "Due", "Paid", "Status", "Method", "Reference"],
      ...history.map((p) => [
        p.student_name,
        p.property_name,
        p.description,
        p.amount,
        p.due_date,
        p.paid_date,
        p.status,
        p.method,
        p.transaction_id,
      ]),
    ];
    const content = rows
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v ?? "")
                .replace(/^([=+@\-\s])/, "'$1")
                .replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
    const link = document.createElement("a");
    link.download = "payment-history.csv";
    link.href = URL.createObjectURL(new Blob(["\uFEFF" + content], { type: "text/csv" }));
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  return (
    <>
      <div className="overflow-x-auto">
        <table className="rn-table min-w-[720px]" data-testid="payments-table">
          <thead>
            <tr>
              {["Tenant", "Description", "Due", "Amount", "Status", "Action"].map((k) => (
                <th key={k}>{k}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pays.map((p) => (
              <tr key={p.id}>
                <td>
                  <button className="text-left font-semibold text-violet-brand" onClick={() => set(p)}>
                    {p.student_name}
                  </button>
                  <small className="block text-ink-2">{p.property_name}</small>
                </td>
                <td>{p.description}</td>
                <td>{fmtDate(p.due_date)}</td>
                <td>{inr(p.amount)}</td>
                <td className={due(p) ? "text-amber-700 dark:text-amber-300" : "text-emerald-600"}>
                  {p.cash_request ? "Awaiting tenant" : p.status}
                </td>
                <td>
                  <div className="flex gap-3 text-xs">
                    <button onClick={() => set(p)}>History</button>
                    {due(p) && !p.cash_request && (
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
        {!pays.length && <p className="p-5 text-sm text-ink-2">No charges yet.</p>}
      </div>
      <Dialog open={!!selected} onOpenChange={(v) => !v && set(null)}>
        <DialogContent className="max-h-[85vh] overflow-auto">
          <DialogTitle>{selected?.student_name} · Payment history</DialogTitle>
          {history.map((p) => (
            <div key={p.id} className="flex justify-between gap-3 border-b border-line pb-3 text-sm">
              <div>
                {p.description}
                <p className="text-xs text-ink-2">
                  {fmtDate(p.paid_date || p.due_date)} · {p.method || p.status}{" "}
                  {p.signature && " · Signed by " + p.signature}
                </p>
              </div>
              <div>
                {inr(p.amount)} {p.status === "paid" && <Receipt p={p} owner />}
              </div>
            </div>
          ))}
          <button className="btn-pill" onClick={csv}>
            Download CSV
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}
export function Directory({ tenants, pays }: { tenants: Stay[]; pays: Payment[] }) {
  const [q, set] = useState(""),
    [sp, change] = useSearchParams(),
    a = useAction(() => change({ tab: "tenants" }));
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
              <tr key={x.id} className="cursor-pointer" onClick={() => change({ tab: "tenants", stay: x.id })}>
                <td>
                  <button className="font-semibold text-violet-brand underline">{x.student_name}</button>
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
      <Dialog open={!!t} onOpenChange={(v) => !v && change({ tab: "tenants" })}>
        <DialogContent className="max-h-[90vh] overflow-auto">
          <DialogTitle>{t?.student_name}</DialogTitle>
          {t && (
            <>
              <p>
                {t.resident?.email} · {t.resident?.phone}
              </p>
              <p>
                Room {t.room_number} · {t.room_type} · Floor {t.floor} · Bed {t.bed || "—"}
              </p>
              <p>
                From {fmtDate(t.check_in)} · {inr(t.rent_amount)}/mo · Deposit {inr(t.deposit_amount)}
              </p>
              <p>{t.agreement_signed ? "Signed " + fmtDate(t.agreement_signed) : "Signature pending"}</p>
              <button className="btn-outline" onClick={() => download("agreement/" + t.id)}>
                Download agreement
              </button>
              <button className="btn-pill" onClick={() => change({ tab: "payments", stay: t.id })}>
                View payments ({pays.filter((p) => p.stay_id === t.id).length})
              </button>
              <button
                disabled={a.isPending}
                className="text-red-600"
                onClick={() =>
                  confirm("Check out " + t.student_name + " and release the bed?") &&
                  a.mutate({ run: () => apiPost("/owner/stays/" + t.id + "/checkout"), message: "Checked out" })
                }
              >
                Check out tenant
              </button>
            </>
          )}
        </DialogContent>
      </Dialog>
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
      {actions.map((item) => {
        const invite = "room_number" in item;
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
            {"room_number" in item ? (
              <>
                <p>
                  Room {item.room_number} · Bed {item.bed} · From {fmtDate(item.move_in_date)} · Rent{" "}
                  {inr(item.quote?.rent_amount ?? 0)}/mo · Refundable deposit{" "}
                  {inr(item.quote?.deposit_amount ?? 0)} · Advance credited to first rent{" "}
                  {inr(item.quote?.advance ?? 0)}
                </p>
                <p>
                  Rent is due by the 25th. Give 30 days’ notice before leaving. House rules apply. Dues and damages
                  may be deducted from the deposit.
                </p>
                <p>
                  Accepting closes your other requests, allocates the bed if available and creates the agreement,
                  rent and deposit charges. Pay online in My Stay or confirm cash after collection.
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
              <button type="button" className="btn-outline" disabled={a.isPending} onClick={() => answer(false)}>
                {invite ? "Decline" : "Dispute"}
              </button>
            </div>
          </form>
        );
      })}
    </>
  );
}
