import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Landmark,
  Smartphone,
  QrCode,
  Plus,
  Trash2,
  TrendingUp,
  Clock,
  CalendarDays,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost, apiDelete, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { startCheckout } from "@/lib/pay";
import type { Payment, Stay } from "@/lib/types";
import { inr } from "@/lib/format";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { useAction, due } from "./PropertyPanels";

const methods = { upi: Smartphone, bank: Landmark, qr: QrCode };
type Account = {
  id: string;
  kind: keyof typeof methods;
  label: string;
  number?: string;
  holder?: string;
  ifsc?: string;
  upi?: string;
  qr?: string;
};
function Destination({ a, amount }: { a: Account; amount?: number }) {
  const Icon = methods[a.kind];
  return (
    <div className="min-w-0 space-y-2 break-words text-sm">
      <div className="flex items-center gap-3">
        <span className="rounded-lg bg-blue-50 p-2 text-blue-600">
          <Icon size={20} />
        </span>
        <div>
          <small className="uppercase text-ink-2">{a.kind}</small>
          <p className="font-semibold">{a.label}</p>
        </div>
      </div>
      {a.kind === "bank" ? (
        <>
          <p>{a.holder}</p>
          <p>Account · {amount ? a.number : "•••• " + a.number?.slice(-4)}</p>
          <p>IFSC · {a.ifsc}</p>
        </>
      ) : a.kind === "upi" ? (
        <>
          <p>{a.upi}</p>
          {amount && (
            <a
              className="btn-soft"
              href={
                "upi://pay?" +
                new URLSearchParams({ pa: a.upi!, pn: a.label, am: amount.toFixed(2), cu: "INR" })
              }
            >
              Open UPI app
            </a>
          )}
        </>
      ) : (
        <img
          alt="Payment QR code"
          className={amount ? "w-52" : "w-24"}
          src={"data:image/png;base64," + a.qr}
        />
      )}
    </div>
  );
}

export const rentMonth = () =>
  new Date().toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
function CollectionTrend({ pays }: { pays: Payment[] }) {
  const [year, month] = new Date()
    .toLocaleDateString("sv-SE", { timeZone: "Asia/Kolkata" })
    .split("-")
    .map(Number);
  const bars = Array.from({ length: 6 }, (_, i) => {
    const date = new Date(Date.UTC(year, month - 6 + i, 1));
    const key = date.toISOString().slice(0, 7);
    const value = pays.reduce(
      (sum, p) => (p.status === "paid" && p.paid_date?.startsWith(key) ? sum + p.amount : sum),
      0,
    );
    return { key, value, label: date.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" }) };
  });
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <figure className="card-soft p-5">
      <figcaption className="mb-4 flex flex-wrap justify-between gap-2 text-sm">
        <strong>Monthly collections</strong>
        <span className="text-ink-2">Verified payments · last six months</span>
      </figcaption>
      <div className="grid grid-cols-6 gap-2 text-center text-xs">
        {bars.map((b) => (
          <div key={b.key} className="group min-w-0">
            <span className="block break-all font-medium tabular-nums">{inr(b.value)}</span>
            <div className="mx-auto my-2 flex h-20 max-w-12 items-end rounded-lg bg-blue-500/5">
              <div
                className="w-full rounded-lg bg-gradient-to-t from-blue-600 to-sky-400 motion-safe:transition-all motion-safe:duration-500 group-hover:brightness-110"
                style={{ height: (100 * b.value) / max + "%" }}
              />
            </div>
            <span className="text-ink-2">{b.label}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}
export function Collections({ id, pays, tenants }: { id: string; pays: Payment[]; tenants: Stay[] }) {
  const url = "/owner/properties/" + id + "/accounts";
  const q = useQuery({ queryKey: ["accounts", id], queryFn: () => apiGet<Account[]>(url) });
  const [open, setOpen] = useState(false),
    [kind, choose] = useState<Account["kind"]>("upi");
  const action = useAction(() => setOpen(false));
  const month = rentMonth();
  const active = new Set(tenants.filter((s) => s.status !== "checked_out").map((s) => s.id));
  const rents = pays.filter(
    (p) =>
      p.type === "rent" && active.has(p.stay_id || "") && p.status !== "waived" && p.rent_month === month,
  );
  const sum = (rows: Payment[], paid: boolean) =>
    rows.reduce((n, p) => n + ((paid ? p.status === "paid" : due(p)) ? p.amount : 0), 0);
  const collected = sum(rents, true),
    outstanding = sum(rents, false);
  const stats = [
    ["Overall collected", sum(pays, true), TrendingUp, "bg-emerald-50 text-emerald-700"],
    ["Overall due", sum(pays, false), Clock, "bg-rose-50 text-rose-700"],
    ["Rent collected", collected, Wallet, "bg-blue-50 text-blue-700"],
    ["Rent due", outstanding, CalendarDays, "bg-amber-50 text-amber-700"],
  ] as const;
  return (
    <div className="mb-5 space-y-5">
      <section className="card-soft p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Payment accounts</h2>
            <p className="text-sm text-ink-2">Tenants can use these details to pay their charges directly.</p>
          </div>
          <button onClick={() => setOpen(true)} className="btn-pill">
            <Plus size={16} />
            Add account
          </button>
        </div>
        {q.isLoading ? (
          <div className="rn-loading mt-4 h-20" />
        ) : q.isError ? (
          <button onClick={() => q.refetch()}>Retry loading accounts</button>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {q.data?.map((a) => (
              <article
                className="flex items-start justify-between rounded-lg bg-slate-50 p-4 dark:bg-slate-800"
                key={a.id}
              >
                <Destination a={a} />
                <button
                  aria-label={"Remove " + a.label}
                  className="p-2 text-rose-600"
                  disabled={action.isPending}
                  onClick={() =>
                    confirm("Remove " + a.label + " from payment options?") &&
                    action.mutate({ run: () => apiDelete(url + "/" + a.id), message: "Account removed" })
                  }
                >
                  <Trash2 size={16} />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-auto">
          <DialogTitle>Add payment account</DialogTitle>
          <form
            className="grid gap-4 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              action.mutate({
                run: async () => {
                  const file = form.get("qr");
                  if (file instanceof File) {
                    if (file.size > 204800) throw Error("Use a PNG or JPEG under 200 KB");
                    const data = await new Promise<string>((resolve, reject) => {
                      const reader = new FileReader();
                      reader.onload = () => resolve(String(reader.result).split(",")[1]);
                      reader.onerror = reject;
                      reader.readAsDataURL(file);
                    });
                    form.set("qr", data);
                  }
                  return apiPost(url, { ...Object.fromEntries(form), kind });
                },
                message: "Account added",
              });
            }}
          >
            <label>
              Payment method
              <select
                value={kind}
                className="rn-field"
                onChange={(e) => choose(e.target.value as Account["kind"])}
              >
                <option value="upi">UPI ID</option>
                <option value="bank">Bank transfer</option>
                <option value="qr">QR code</option>
              </select>
            </label>
            <label>
              Display name
              <input name="label" className="rn-field" maxLength={48} required />
            </label>
            {kind === "upi" ? (
              <label>
                UPI ID
                <input name="upi" className="rn-field" placeholder="name@bank" required />
              </label>
            ) : kind === "qr" ? (
              <label>
                QR image · PNG or JPEG up to 200 KB
                <input className="rn-field" name="qr" type="file" required accept="image/png,image/jpeg" />
              </label>
            ) : (
              <>
                <label>
                  Account holder
                  <input name="holder" className="rn-field" required />
                </label>
                <label>
                  Account number
                  <input
                    name="number"
                    inputMode="numeric"
                    pattern="[0-9]{6,24}"
                    className="rn-field"
                    required
                  />
                </label>
                <label>
                  IFSC
                  <input name="ifsc" pattern="[A-Z]{4}0[A-Z0-9]{6}" className="rn-field" required />
                </label>
              </>
            )}
            <button disabled={action.isPending} className="btn-pill">
              Save account
            </button>
          </form>
        </DialogContent>
      </Dialog>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {stats.map(([title, value, Icon, tone], i) => (
          <div key={title} className="rn-stat card-soft min-w-0 p-4">
            <div className={"mb-4 w-fit rounded-lg p-2 " + tone}>
              <Icon size={19} />
            </div>
            <strong className="block break-words text-xl tabular-nums">{inr(value)}</strong>
            <p className="text-xs text-ink-2">
              {title} {i > 1 && " · " + month}
            </p>
          </div>
        ))}
      </div>
      <div className="card-soft p-5">
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <strong>{month} rent collection</strong>
          <span>
            {rents.filter((p) => p.status === "paid").length} paid · {rents.filter(due).length} due ·{" "}
            {active.size} occupied beds
          </span>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-lg bg-slate-100">
          <div
            className="h-full rounded-lg bg-gradient-to-r from-blue-600 to-teal-400 motion-safe:transition-all motion-safe:duration-700"
            style={{ width: (100 * collected) / (collected + outstanding || 1) + "%" }}
          />
        </div>
        {active.size > rents.length && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <small>{active.size - rents.length} occupied beds without a rent charge this month</small>
            <button
              disabled={action.isPending}
              className="btn-soft"
              onClick={() =>
                confirm("Generate missing rent charges for this property for " + month + "?") &&
                action.mutate({
                  run: () => apiPost("/owner/payments/generate-rents?property_id=" + id),
                  message: "Current rent charges updated",
                })
              }
            >
              Generate missing rent
            </button>
          </div>
        )}
      </div>
      <CollectionTrend pays={pays} />
    </div>
  );
}

export function PayButton({
  p,
  testid,
}: {
  p: Pick<Payment, "id" | "review_pending" | "review_note"> & { cash_request?: boolean | string };
  testid?: string;
}) {
  const [open, setOpen] = useState(false),
    [selected, select] = useState("");
  const url = "/student/payments/" + p.id;
  const q = useQuery({
    queryKey: ["options", p.id],
    queryFn: () =>
      apiGet<{ accounts: Account[]; amount: number; demo: boolean; gateway: boolean }>(url + "/accounts"),
    enabled: open,
    staleTime: 0,
  });
  const data = q.data,
    account = data?.accounts.find((a) => a.id === selected);
  const pay = useMutation({
    mutationFn: async (reference: string | null) => {
      if (reference === null) return startCheckout({ payment_id: p.id });
      await apiPost(url + "/transfer", { reference, account_id: selected });
      return "review";
    },
    onSuccess: (r) => {
      if (r !== "redirected") {
        toast.success(r === "paid" ? "Payment successful" : "Submitted for owner verification");
        setOpen(false);
        queryClient.invalidateQueries();
      }
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  if (p.review_pending || p.cash_request)
    return (
      <span className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
        {p.review_pending ? "Awaiting owner verification" : "Confirm cash above"}
      </span>
    );
  return (
    <div>
      {p.review_note && <p className="mb-2 text-xs">Returned · {p.review_note}</p>}
      <button className="btn-pill" data-testid={testid} onClick={() => setOpen(true)}>
        Pay now
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-auto">
          <DialogTitle>Pay {data && inr(data.amount)}</DialogTitle>
          {q.isLoading ? (
            <div className="rn-loading h-24" />
          ) : q.isError ? (
            <button onClick={() => q.refetch()}>Retry</button>
          ) : (
            data && (
              <>
                {!!data.accounts.length && (
                  <form
                    className="grid gap-4 text-sm"
                    onSubmit={(e) => {
                      e.preventDefault();
                      pay.mutate(String(new FormData(e.currentTarget).get("reference")).trim());
                    }}
                  >
                    <label>
                      Transfer directly to your host
                      <select
                        className="rn-field"
                        required
                        value={selected}
                        onChange={(e) => select(e.target.value)}
                      >
                        <option value="">Choose an account</option>
                        {data.accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label} · {a.kind.toUpperCase()}
                          </option>
                        ))}
                      </select>
                    </label>
                    {account && (
                      <>
                        <Destination a={account} amount={data.amount} />
                        <label>
                          After paying, enter the transaction reference or UTR
                          <input
                            name="reference"
                            required
                            pattern="[A-Za-z0-9\-]{6,48}"
                            className="rn-field"
                          />
                        </label>
                        <button className="btn-pill" disabled={pay.isPending}>
                          Submit for owner verification
                        </button>
                      </>
                    )}
                  </form>
                )}
                {!account && (data.gateway || data.demo) && (
                  <button className="btn-soft" disabled={pay.isPending} onClick={() => pay.mutate(null)}>
                    {data.demo ? "Simulate payment · development only" : "Pay online"}
                  </button>
                )}
                {!data.accounts.length && !data.gateway && !data.demo && (
                  <p>Contact your host for cash collection or payment details.</p>
                )}
              </>
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
