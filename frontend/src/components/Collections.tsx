import { Loading } from "@/components/Loading";
import { CollectionMark, qrSource } from "./CollectionMark";
import { FilePicker, fileData, MethodMark } from "./FinanceTools";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Banknote } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { startCheckout } from "@/lib/pay";
import type { Payment } from "@/lib/types";
import { inr } from "@/lib/format";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

type Account = {
  id: string;
  kind: "upi" | "bank" | "qr";
  label: string;
  number?: string;
  holder?: string;
  ifsc?: string;
  upi?: string;
  qr?: string;
  primary?: boolean;
};
function Destination({ a, amount }: { a: Account; amount?: number }) {
  return (
    <div className="min-w-0 space-y-2 break-words text-sm">
      <div className="flex items-center gap-3">
        <CollectionMark account={a} compact/>
        <div>
          <MethodMark method={a.kind}/>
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
          src={a.qr?qrSource(a.qr):undefined}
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
  initiallyOpen=false,
}: {
  initiallyOpen?:boolean;
  p: Pick<Payment, "id" | "review_pending" | "review_note"> & { cash_request?: boolean | string };
  testid?: string;
}) {
  const [open, setOpen] = useState(initiallyOpen&&!p.review_pending&&!p.cash_request),
    [selected, select] = useState("");
  const [proof,setProof]=useState<File|null>(null), [note,setNote]=useState("");
  const reset=()=>{setProof(null);setNote("");select("");setOpen(false)};
  const url = "/student/payments/" + p.id;
  const q = useQuery({
    queryKey: ["options", p.id],
    queryFn: () =>
      apiGet<{ accounts: Account[]; amount: number; demo: boolean; gateway: boolean; cash_requested:boolean }>(url + "/accounts"),
    enabled: open,
    staleTime: 0,
  });
  const data = q.data,
    account = data?.accounts.find((a) => a.id === selected);
  const cash=useMutation({
    mutationFn:()=>apiPost(url+"/request-cash"),
    onSuccess:()=>{
      toast.success("Owner notified. Confirm payment after handing over the cash.");
      reset();
      queryClient.invalidateQueries();
    },
    onError:e=>toast.error(errMsg(e)),
  });
  const pay = useMutation({
    mutationFn: async (reference: string | null) => {
      if (reference === null) return startCheckout({ payment_id: p.id });
      await apiPost(url + "/transfer", { reference, account_id: selected, note:note.trim(), proof:proof?await fileData(proof):"" });
      return "review";
    },
    onSuccess: (r) => {
      if (r !== "redirected") {
        toast.success(r === "paid" ? "Payment successful" : "Submitted for owner verification");
        reset();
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
      <Dialog open={open} onOpenChange={v=>{if(!v&&!pay.isPending&&!cash.isPending)reset()}}>
        <DialogContent className="max-h-[92dvh] overflow-auto sm:!max-w-lg !p-5 !text-ink">
          <DialogTitle>Pay {data && inr(data.amount)}</DialogTitle>
          {q.isLoading ? (
            <Loading label="Loading payment options" className="h-24" />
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
                        onChange={(e) => {select(e.target.value);setProof(null);setNote("")}}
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
                        <div className="fin-head rounded-lg border border-line p-4"><Destination a={account} amount={data.amount}/></div>
                        <label>
                          After paying, enter the transaction reference or UTR
                          <input
                            name="reference"
                            required
                            pattern="[A-Za-z0-9\-]{6,48}"
                            className="rn-field"
                          />
                        </label>
                        <label>Note to owner (optional)<textarea className="rn-field mt-1" value={note} maxLength={500} onChange={e=>setNote(e.target.value)} placeholder="Payment date or other details"/></label>
                        <FilePicker file={proof} onChange={setProof} label="Payment proof (optional)"/>
                        <p className="text-xs text-ink-2">Show only this transaction. Hide unrelated balances and account details.</p>
                        <button className="btn-pill" disabled={pay.isPending||cash.isPending}>
                          Submit for owner verification
                        </button>
                      </>
                    )}
                  </form>
                )}
                {!account && (data.gateway || data.demo) && (
                  <button className="btn-soft" disabled={pay.isPending||cash.isPending} onClick={() => pay.mutate(null)}>
                    {data.demo ? "Simulate payment · development only" : "Pay online"}
                  </button>
                )}
                {!account&&<div className="space-y-2 border-t border-line pt-4">
                  {data.cash_requested?<p className="fin-tag teal"><Banknote size={15}/> Cash collection requested</p>:
                    <button type="button" className="fin-control w-full" disabled={cash.isPending||pay.isPending}
                      onClick={()=>cash.mutate()}><Banknote size={17}/> {cash.isPending?"Requesting…":"Request cash collection"}</button>}
                  <p className="text-xs text-ink-2">Your owner records the cash when you hand it over. You’ll then be asked to confirm the amount with your registered name.</p>
                </div>}
              </>
            )
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
