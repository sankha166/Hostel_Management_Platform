import { Loading } from "@/components/Loading";
import { SignaturePad, SignaturePreview, PasswordField, usePaymentSignature, type Stroke } from "./PaymentSignature";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowDownToLine, Banknote, Camera, Check, ChevronRight, CircleAlert,
  CreditCard, Droplets, FileText, FileUp, House, Landmark, QrCode,
  ReceiptText, ShieldCheck, Smartphone, Utensils, Wallet, Wrench, X, Zap,
} from "lucide-react";
import { toast } from "sonner";
import { apiDownload, apiFileBlob, apiPost, apiUpload, errMsg } from "@/lib/api";
import { refreshPayments } from "@/lib/queryClient";
import { fmtDate, fmtDateTime, inr } from "@/lib/format";
import type { Payment, PaymentType } from "@/lib/types";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

const charges = {
  rent: [House, "Rent", "blue"], electricity: [Zap, "Electricity", "amber"],
  water: [Droplets, "Water", "sky"], maintenance: [Wrench, "Maintenance", "violet"],
  deposit: [ShieldCheck, "Deposit", "teal"], mess: [Utensils, "Meals", "coral"],
  other: [ReceiptText, "Other bill", "slate"],
} as const;
const channels = {
  bank: [Landmark, "Bank transfer", "blue"], upi: [Smartphone, "UPI", "teal"],
  qr: [QrCode, "QR transfer", "violet"], cash: [Banknote, "Cash", "teal"],
  stripe: [CreditCard, "Stripe", "violet"], wallet: [Wallet, "Wallet", "blue"],
  demo: [CreditCard, "Demo", "slate"],
} as const;
export function ChargeMark({type, compact=false}: {type:PaymentType;compact?:boolean}) {
  const [Icon,label,tone] = charges[type] ?? charges.other;
  return <span className="inline-flex items-center gap-2 font-medium">
    <span className={'fin-mark '+tone} title={label}><Icon size={17}/></span>
    {!compact && <span>{label}</span>}
  </span>;
}
export function MethodMark({method}: {method?:string|null}) {
  const channel = channels[method as keyof typeof channels];
  if(!channel) return <span className="text-ink-2">—</span>;
  const [Icon,label,tone] = channel;
  return <span className={'fin-tag '+tone}><Icon size={14}/>{label}</span>;
}
export function fileData(file: File) {
  return new Promise<string>((resolve,reject)=>{
    const reader = new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(",")[1]);
    reader.onerror=()=>reject(new Error("Could not read the selected file"));
    reader.readAsDataURL(file);
  });
}
export function FilePicker({file,onChange,label}: {file:File|null;onChange:(file:File|null)=>void;label:string}) {
  const picker=useRef<HTMLInputElement>(null), camera=useRef<HTMLInputElement>(null);
  const [drag,setDrag]=useState(false), [error,setError]=useState(""), [url,setUrl]=useState("");
  useEffect(()=>{
    if (!file || file.type==="application/pdf") {setUrl("");return;}
    const href=URL.createObjectURL(file);
    setUrl(href);
    return ()=>URL.revokeObjectURL(href);
  },[file]);
  function pick(f?:File) {
    if (!f) return;
    if (!["image/png","image/jpeg","image/webp","application/pdf"].includes(f.type)||f.size>5242880||!f.size){
      setError("Choose a JPEG, PNG, WebP or PDF up to 5 MB.");onChange(null);return;
    }
    setError("");onChange(f);
  }
  return <div className="min-w-0">
    <p className="mb-2 text-sm font-medium">{label}</p>
    <input hidden ref={picker} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e=>{pick(e.target.files?.[0]);e.target.value=""}}/>
    <input hidden ref={camera} type="file" accept="image/*" capture="environment" onChange={e=>{pick(e.target.files?.[0]);e.target.value=""}}/>
    <div className={'fin-drop '+(drag?'is-dragging':'')} onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={()=>setDrag(false)} onDrop={e=>{e.preventDefault();setDrag(false);pick(e.dataTransfer.files[0])}}>
      {file ? <div className="flex items-center gap-3">
        {url?<img className="size-16 rounded-lg object-contain" src={url} alt="Selected attachment"/>:<FileText className="shrink-0" size={24}/>}
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{file.name}</p><small>{Math.ceil(file.size/1024)} KB</small></div>
        <button type="button" className="p-2" aria-label="Remove attachment" onClick={()=>onChange(null)}><X size={17}/></button>
      </div>:<><div className="flex flex-wrap justify-center gap-2">
        <button type="button" className="fin-control" onClick={()=>picker.current?.click()}><FileUp size={16}/> Choose file</button>
        <button type="button" className="fin-control" onClick={()=>camera.current?.click()}><Camera size={16}/> Camera</button>
      </div><p className="mt-2 text-center text-xs text-ink-2">Or drop a photo or PDF here · 5 MB max</p></>}
    </div>{error&&<p className="mt-1 text-xs text-rose-600" role="alert">{error}</p>}
  </div>;
}

export const financeDoc=(id:string,kind:string)=>"/payments/"+id+"/document/"+kind;
// Supporting files from older bills stay readable without a second upload action.
export function PreviousAttachment({p}: {p: Payment}) {
  if (!p.invoice_file) return null;
  return <button type="button" className="fin-link" onClick={()=>
    apiDownload(financeDoc(p.id,"invoice"),"attachment-"+p.id.slice(0,8)+".pdf")
      .catch(e=>toast.error(errMsg(e)))}>
    <FileText size={14}/> Original attachment
  </button>;
}

export function Receipt({p,owner=false}: {p:Payment;owner?:boolean}) {
  if(p.status!=="paid") return null;
  if(p.manual&&!p.receipt_file){
    return owner?<UploadReceipt p={p}/>:<span className="fin-tag amber">Receipt pending</span>;
  }
  return <button type="button" className="fin-link" onClick={()=>
    apiDownload("/pdf/receipt/"+p.id,"receipt-"+p.id.slice(0,8)+".pdf")
      .catch(e=>toast.error(errMsg(e,"Could not download receipt")))}>
    <ArrowDownToLine size={14}/> Download receipt
  </button>;
}

function UploadReceipt({p}: {p:Payment}) {
  const [open,setOpen]=useState(false),[file,setFile]=useState<File|null>(null);
  const send=useMutation({
    mutationFn:()=>apiUpload("/owner/payments/"+p.id+"/receipt",file!),
    onSuccess:()=>{
      setOpen(false);
      setFile(null);
      toast.success("Receipt available to you and the tenant");
      refreshPayments();
    },
    onError:e=>toast.error(errMsg(e,"Could not upload receipt")),
  });
  return <>
    <button type="button" onClick={()=>setOpen(true)} className="fin-link"><FileUp size={14}/> Upload receipt</button>
    <Dialog open={open} onOpenChange={v=>{if(!send.isPending){setOpen(v);setFile(null)}}}>
      <DialogContent className="max-h-[92dvh] overflow-auto sm:!max-w-lg !p-6">
        <DialogTitle className="text-lg font-semibold">Upload payment receipt</DialogTitle>
        <p className="text-sm text-ink-2">{p.student_name} · {p.description} · {inr(p.amount)}</p>
        <FilePicker key={String(open)} file={file} onChange={setFile} label="Payment receipt"/>
        <p className="text-xs text-ink-2">Both you and the tenant can download the final PDF. Check the file before issuing it. It cannot be replaced here.</p>
        <button type="button" className="btn-pill" disabled={!file||send.isPending} onClick={()=>send.mutate()}>
          {send.isPending?"Sending…":"Issue receipt"}
        </button>
      </DialogContent>
    </Dialog>
  </>;
}

function Evidence({p,kind}:{p:Payment;kind:"proof"|"approval"}) {
  const [url,setUrl]=useState("");
  const q=useQuery({queryKey:["finance-document",p.id,kind,p.review_id,p.approval_file],
    queryFn:({signal})=>apiFileBlob(financeDoc(p.id,kind),signal),retry:false,gcTime:0});
  useEffect(()=>{
    if(!q.data)return;
    const href=URL.createObjectURL(q.data);setUrl(href);
    return ()=>URL.revokeObjectURL(href);
  },[q.data]);
  if(q.isError)return <button className="fin-link" onClick={()=>q.refetch()}>Attachment unavailable · Retry</button>;
  if(!url)return <Loading label="Loading document" layout="document" />;
  const pdf=q.data?.type==="application/pdf";
  return <div className="space-y-2">
    {!pdf&&<img src={url} className="max-h-72 w-full rounded-lg border border-line bg-white object-contain" alt={kind==="proof"?"Tenant payment proof":"Recorded owner signature"}/>}
    {kind==="proof"&&<a href={url} download={pdf?"transfer-proof.pdf":"transfer-proof.jpg"} className="fin-link"><ArrowDownToLine size={15}/> Download {pdf?"proof PDF":"proof photo"}</a>}
  </div>;
}
export type CashOptions = { amount: number; manual: boolean; signature_required: boolean };

export function ReviewDialog({p,close,cash}:{p:Payment;close:()=>void;cash?:CashOptions}) {
  const [strokes,sign]=useState<Stroke[]>([]),[file,setFile]=useState<File|null>(null);
  const [later,setLater]=useState(true),[reason,setReason]=useState(""),[returning,setReturning]=useState(false);
  const [version,setVersion]=useState(""), [password,setPassword]=useState("");
  const active=!!cash || !!p.review_pending;
  const needsSignature = !cash || cash.signature_required;
  const saved=usePaymentSignature(active && needsSignature);
  const usingSaved=!!version && saved.data?.version===version;
  function chooseSignature(id:string){
    setVersion(id);
    setPassword("");
    sign([]);
  }
  const review=useMutation({
    mutationFn:async (accept:boolean)=>apiPost("/owner/payments/"+p.id+(cash?"/record-cash":"/review"),{
      ...(cash ? {...cash,received:true} : {accept,reference:p.review_reference,review_id:p.review_id??"",note:accept?"":reason.trim()}),
      strokes:accept&&!usingSaved?strokes:[],
      saved_signature_id:accept&&usingSaved?version:"",
      password:accept&&usingSaved?password:"",
      receipt:accept&&file&&!later?await fileData(file):"",
    }),
    onSuccess:(_,accept)=>{
      toast.success(!accept?"Reference returned to tenant":p.manual&&later?"Paid · receipt due later":cash?"Cash verified · tenant notified":"Payment approved");
      close();refreshPayments();
    },
    onError:e=>toast.error(errMsg(e,"Review could not be saved. Reopen the payment to check its status.")),
  });
  const rows=[
    ["Tenant",p.student_name],["Property",p.property_name],["Charge",p.description],
    ["Due",fmtDate(p.due_date)],["Room", p.room_number],
    ...(!cash ? [
    ["Submitted",fmtDateTime(p.review_at||p.paid_date)],
    ["Account",p.account_label],["Reference",p.review_reference||p.transaction_id],
    ["Tenant note",p.student_note],
    ["Approval ID",p.approval_id],["Signature",p.approval_method==="saved"?"Saved signature":p.approval_method==="drawn"?"Signed on screen":""],
    ] : []),
  ];
  return <Dialog open onOpenChange={v=>{if(!v&&!review.isPending)close()}}>
    <DialogContent className="!flex max-h-[94dvh] flex-col !gap-0 overflow-hidden !p-0 sm:!max-w-[880px]">
      <header className="fin-head flex items-center gap-3 border-b border-line p-5 pr-12">
        <ChargeMark type={p.type} compact/><div className="min-w-0 flex-1">
          <DialogTitle className="text-lg font-semibold">{cash?"Verify cash collection":active?"Review payment":"Payment details"}</DialogTitle>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs"><MethodMark method={cash?"cash":p.review_method||p.method}/><span>{p.period||p.rent_month}</span></div>
        </div><strong className="text-lg tabular-nums sm:text-2xl">{inr(p.amount)}</strong>
      </header>
      <div className="min-h-0 overflow-y-auto">
        <div className="grid gap-5 p-5 md:grid-cols-2">
          <section className="min-w-0 space-y-4">
            <dl className="divide-y divide-line">{rows.map(([k,v])=>v?<div key={k} className="grid grid-cols-[34%_1fr] gap-3 py-2 text-sm"><dt className="text-ink-2">{k}</dt><dd className="break-words font-medium [overflow-wrap:anywhere]">{v}</dd></div>:null)}</dl>
            {!cash && <div>
              <p className="mb-2 text-sm font-medium">Tenant payment proof</p>
              {p.proof_file?<Evidence p={p} kind="proof"/>:<p className="text-xs text-ink-2">No proof attached.</p>}
            </div>}
            <PreviousAttachment p={p}/>
          </section>
          <section className="min-w-0 space-y-4">
            {active?<><div className="fin-note"><CircleAlert size={18}/><p>{cash?"Only verify after receiving the full "+inr(p.amount)+" in cash. This marks the charge paid and notifies the tenant.":p.account_label?"Match the amount and reference against your bank or UPI statement before signing.":p.review_method==="cash"?"Check the cash you collected before signing.":"The gateway reported a successful payment. Check the transaction reference before signing."}</p></div>
            {returning?<label className="block font-medium">Reason for returning the reference<textarea className="rn-field mt-2 min-h-28" maxLength={250} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain what the tenant needs to correct"/></label>:<>
              {needsSignature && <>
              {saved.data?.version && <div className="fin-segment" role="group" aria-label="Signature method">
                <button type="button" aria-pressed={!usingSaved} onClick={()=>{if(usingSaved)chooseSignature("")}}>Draw signature</button>
                <button type="button" aria-pressed={usingSaved} onClick={()=>{if(!usingSaved)chooseSignature(saved.data!.version)}}>Use saved signature</button>
              </div>}
              {usingSaved && saved.data ? <div className="space-y-3">
                <SignaturePreview saved={saved.data}/>
                <PasswordField value={password} change={setPassword}/>
                <p className="text-xs text-ink-2">Signing confirms you received {inr(p.amount)} from {p.student_name} for this charge.</p>
              </div> : <SignaturePad onChange={sign}/>}
              {saved.isError&&<button className="fin-link" onClick={()=>saved.refetch()}>Retry loading saved signature</button>}
              </>}
              {p.manual?<div className="space-y-3"><p className="text-sm font-semibold">Manual receipt</p>
                <div className="fin-segment">{["Upload now","Upload later"].map((v,i)=><button key={v} aria-pressed={later===(i===1)} onClick={()=>{if(i===1)setFile(null);setLater(i===1)}}>{v}</button>)}</div>
                {later?<p className="text-xs text-ink-2">The payment will be marked paid. Find it under “Receipt due” until you send the receipt.</p>:<FilePicker file={file} onChange={setFile} label="Attach final receipt"/>}
              </div>:<span className="fin-tag teal"><ReceiptText size={15}/> Automatic PDF after approval</span>}
            </>}</>:<>
              <div className="fin-note"><Check size={18}/><p>{p.approved_at?"Approved by "+p.approver_name+" · "+fmtDateTime(p.approved_at):"Paid on "+fmtDate(p.paid_date)}</p></div>
              {p.approval_file&&<Evidence p={p} kind="approval"/>}
              <Receipt p={p} owner/>
            </>}
          </section>
        </div>
      </div>
      {active&&<footer className="flex flex-wrap items-center justify-end gap-3 border-t border-line p-4">
        {cash && <button className="btn-outline" disabled={review.isPending} onClick={close}>Cancel</button>}
        {!cash&&p.account_label&&<button disabled={review.isPending} className="fin-control" onClick={()=>{chooseSignature("");setReturning(!returning)}}>{returning?"Back to approval":"Return with reason"}</button>}
        <button className="btn-pill" disabled={review.isPending||(returning?!reason.trim():(needsSignature&&(usingSaved?!password:!strokes.length))||!!(p.manual&&!later&&!file))} onClick={()=>review.mutate(!returning)}>
          {review.isPending?"Saving…":returning?"Send correction request":cash?(needsSignature?"Sign & verify cash":"Verify cash received"):"Sign & approve"}<ChevronRight size={15}/>
        </button>
      </footer>}
    </DialogContent>
  </Dialog>;
}
