import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Landmark, Smartphone, QrCode } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { startCheckout } from "@/lib/pay";
import type { Payment } from "@/lib/types";
import { inr } from "@/lib/format";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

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
  primary?: boolean;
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
                            {a.label} · {a.kind.toUpperCase()}{a.primary?" · Preferred":""}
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
