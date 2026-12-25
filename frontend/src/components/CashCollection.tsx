import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Banknote } from "lucide-react";
import { toast } from "sonner";
import type { Payment } from "@/lib/types";
import { apiPost, errMsg } from "@/lib/api";
import { fmtDate, inr } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

export function canCollectCash(p: Payment) {
  return (p.status==="pending" || p.status==="overdue") && !p.cash_request && !p.review_pending;
}

export function CollectCash({payments}: {payments: Payment[]}) {
  const [open,setOpen]=useState(false);
  const options=payments.filter(canCollectCash);
  if (!options.length) return null;
  return <>
    <button type="button" className="fin-link" onClick={()=>setOpen(true)}>
      <Banknote size={15}/> Collect cash
    </button>
    {open&&<CashDialog options={options} close={()=>setOpen(false)}/>}
  </>;
}

export function CashDialog({options,close}: {options:Payment[];close:()=>void}) {
  const [id,setId]=useState(options.length===1?options[0].id:"");
  const pay=options.find(p=>p.id===id);
  const send=useMutation({
    mutationFn:()=>apiPost("/owner/payments/"+id+"/record-cash"),
    onSuccess:()=>{
      close();
      toast.success("Cash recorded. Waiting for tenant confirmation.");
      queryClient.invalidateQueries();
    },
    onError:e=>{toast.error(errMsg(e));queryClient.invalidateQueries()},
  });
  return <Dialog open onOpenChange={open=>{if(!open&&!send.isPending)close()}}>
    <DialogContent className="max-h-[92dvh] overflow-auto !rounded-lg !p-6 sm:!max-w-md">
      <DialogTitle className="flex items-center gap-2 text-lg font-semibold">
        <Banknote size={21} className="text-emerald-600"/> Collect cash
      </DialogTitle>
      <p className="font-medium">{options[0].student_name} · {options[0].property_name}</p>
      {(options.length>1||!pay)&&<label className="text-sm">Choose the charge
        <select value={id} disabled={send.isPending} onChange={e=>setId(e.target.value)} className="rn-field mt-1">
          <option value="">Select rent or bill</option>
          {options.map(p=><option key={p.id} value={p.id}>
            {p.description} · {p.period||fmtDate(p.due_date)} · {inr(p.amount)}
          </option>)}
        </select>
      </label>}
      {pay&&<div className="rounded-lg bg-lav-3 p-4">
        <p className="text-xl font-semibold tabular-nums">{inr(pay.amount)}</p>
        <p className="mt-1">{pay.description} {pay.period||pay.rent_month}</p>
        <p className="mt-1 text-xs text-ink-2">Due {fmtDate(pay.due_date)}</p>
      </div>}
      <p className="text-sm text-ink-2">Confirm only after receiving the full amount. The tenant must countersign before the payment can be verified.</p>
      <div className="flex flex-wrap justify-end gap-2">
        <button className="btn-outline" type="button" disabled={send.isPending} onClick={close}>Cancel</button>
        <button className="btn-pill" type="button" disabled={!pay||send.isPending} onClick={()=>send.mutate()}>
          {send.isPending?"Sending…":"I received the cash"}
        </button>
      </div>
    </DialogContent>
  </Dialog>;
}
