import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Banknote } from "lucide-react";
import type { Payment } from "@/lib/types";
import { apiGet, errMsg } from "@/lib/api";
import { fmtDate, inr } from "@/lib/format";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { ReviewDialog, type CashOptions } from "./FinanceTools";
import { Loading } from "./Loading";

export function canCollectCash(p: Payment) {
  return (p.status === "pending" || p.status === "overdue") && !p.review_pending;
}

export function CollectCash({ payments }: { payments: Payment[] }) {
  const [open, setOpen] = useState(false);
  const options = payments.filter(canCollectCash);
  if (!options.length) return null;
  return <>
    <button type="button" className="fin-link" onClick={() => setOpen(true)}>
      <Banknote size={15}/> {options.length === 1 && options[0].cash_request ? "Verify cash" : "Collect cash"}
    </button>
    {open && <CashDialog options={options} close={() => setOpen(false)}/>}
  </>;
}

export function CashDialog({ options, close }: { options: Payment[]; close: () => void }) {
  const [id, setId] = useState(options.length === 1 ? options[0].id : "");
  const pay = options.find(p => p.id === id);
  const settings = useQuery({
    queryKey: ["cash-options", id],
    queryFn: () => apiGet<CashOptions>("/owner/payments/" + id + "/cash-options"),
    enabled: !!pay,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  if (pay && settings.data && settings.data.amount === pay.amount) {
    return <ReviewDialog key={id} p={{...pay, manual: settings.data.manual}} cash={settings.data} close={close}/>;
  }
  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[92dvh] overflow-auto !rounded-lg !p-6 sm:!max-w-md">
      <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
        <Banknote size={21} className="text-emerald-600"/> Collect cash
      </DialogTitle>
      <p className="font-medium">{options[0]?.student_name} · {options[0]?.property_name}</p>
      {!pay ? <label className="text-sm">Choose the charge
        <select value={id} onChange={e => setId(e.target.value)} className="rn-field mt-1">
          <option value="">Select rent, deposit or bill</option>
          {options.map(p => <option key={p.id} value={p.id}>
            {p.description} · {p.period || fmtDate(p.due_date)} · {inr(p.amount)}
          </option>)}
        </select>
      </label> : settings.isLoading ? <Loading label="Checking payment" layout="row"/> :
        <p role="alert">{settings.error ? errMsg(settings.error) : "This amount has changed. Reopen the payment."}</p>}
      <button type="button" className="btn-outline" onClick={close}>Cancel</button>
    </DialogContent>
  </Dialog>;
}
