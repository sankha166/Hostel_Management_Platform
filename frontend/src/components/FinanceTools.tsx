import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowDownToLine, Banknote, Camera, Check, ChevronRight, CircleAlert,
  CreditCard, Droplets, FileText, FileUp, House, Landmark, PenLine, QrCode,
  ReceiptText, RotateCcw, ShieldCheck, Smartphone, Utensils, Wallet, Wrench, X, Zap,
} from "lucide-react";
import { toast } from "sonner";
import { apiDownload, apiFileBlob, apiPost, apiUpload, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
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

type Stroke = [number,number][];
function SignaturePad({onChange}:{onChange:(strokes:Stroke[])=>void}) {
  const canvas=useRef<HTMLCanvasElement>(null), lines=useRef<Stroke[]>([]), pointer=useRef<number|null>(null);
  function point(e:PointerEvent<HTMLCanvasElement>):[number,number] {
    const box=e.currentTarget.getBoundingClientRect();
    return [Math.round(Math.min(1,Math.max(0,(e.clientX-box.left)/box.width))*800),
            Math.round(Math.min(1,Math.max(0,(e.clientY-box.top)/box.height))*240)];
  }
  function draw(e:PointerEvent<HTMLCanvasElement>) {
    if (pointer.current!==e.pointerId) return;
    const line=lines.current.at(-1)!, last=line.at(-1)!, next=point(e);
    if(Math.hypot(last[0]-next[0],last[1]-next[1])<2) return;
    const ctx=e.currentTarget.getContext("2d")!;
    ctx.strokeStyle="#16395b";ctx.lineWidth=4;ctx.lineCap="round";
    ctx.beginPath();ctx.moveTo(...last);ctx.lineTo(...next);ctx.stroke();line.push(next);
  }
  function finish(e:PointerEvent<HTMLCanvasElement>){
    if(pointer.current!==e.pointerId) return;
    pointer.current=null;
    onChange(lines.current.filter(line=>line.length>1).map(line=>[...line]));
  }
  return <div className="space-y-2">
    <div className="flex items-center justify-between"><p className="flex items-center gap-2 font-semibold"><PenLine size={16}/> Owner signature</p>
      <button type="button" className="inline-flex items-center gap-1 text-xs text-violet-brand" onClick={()=>{
        pointer.current=null;lines.current=[];canvas.current?.getContext("2d")?.clearRect(0,0,800,240);onChange([]);
      }}><RotateCcw size={14}/> Clear</button>
    </div>
    <canvas ref={canvas} width={800} height={240} aria-label="Draw your signature with a finger, stylus or mouse" className="fin-sign"
      onPointerDown={e=>{
        if(pointer.current!==null||e.button!==0)return;
        e.currentTarget.setPointerCapture(e.pointerId);pointer.current=e.pointerId;lines.current.push([point(e)]);
      }} onPointerMove={draw} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}/>
    <p className="text-xs text-ink-2">Sign with your finger, mouse or stylus to confirm you received this amount. Your approval and time will be recorded.</p>
  </div>;
}
export const financeDoc=(id:string,kind:string)=>"/payments/"+id+"/document/"+kind;
export function Invoice({p, owner=false}: {p:Payment;owner?:boolean}) {
  if(p.invoice_file)return <button className="fin-link" onClick={()=>apiDownload(financeDoc(p.id,"invoice"),"bill-"+p.id.slice(0,8)+".pdf").catch(e=>toast.error(errMsg(e)))}><ArrowDownToLine size={14}/> Bill PDF</button>;
  return owner&&p.status!=="waived"?<IssueDocument p={p} kind="invoice"/>:null;
}
export function IssueDocument({p,kind}: {p:Payment;kind:"receipt"|"invoice"}) {
  const [open,setOpen]=useState(false),[file,setFile]=useState<File|null>(null);
  const label=kind==="invoice"?"bill":"receipt";
  const send=useMutation({
    mutationFn:()=>apiUpload("/owner/payments/"+p.id+"/"+kind,file!),
    onSuccess:()=>{setOpen(false);setFile(null);toast.success("Document delivered to tenant");queryClient.invalidateQueries()},
    onError:e=>toast.error(errMsg(e,"Could not deliver document")),
  });
  return <><button type="button" onClick={()=>setOpen(true)} className="fin-link"><FileUp size={14}/> Upload {label}</button>
    <Dialog open={open} onOpenChange={v=>{if(!send.isPending){setOpen(v);setFile(null)}}}>
      <DialogContent className="max-h-[92dvh] overflow-auto sm:!max-w-lg !p-6">
        <DialogTitle className="text-lg font-semibold">Issue {label}</DialogTitle>
        <p className="text-sm text-ink-2">{p.student_name} · {p.description} · {inr(p.amount)}</p>
        <FilePicker key={String(open)} file={file} onChange={setFile} label={'Final '+label}/>
        <p className="text-xs text-ink-2">The tenant will receive a PDF. Check it before sending. Issued documents cannot be replaced here.</p>
        <button type="button" className="btn-pill" disabled={!file||send.isPending} onClick={()=>send.mutate()}>{send.isPending?"Sending…":"Send "+label+" to tenant"}</button>
      </DialogContent>
    </Dialog></>;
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
  if(!url)return <div className="rn-loading h-24"/>;
  const pdf=q.data?.type==="application/pdf";
  return <div className="space-y-2">
    {!pdf&&<img src={url} className="max-h-72 w-full rounded-lg border border-line bg-white object-contain" alt={kind==="proof"?"Tenant payment proof":"Recorded owner signature"}/>}
    {kind==="proof"&&<a href={url} download={pdf?"transfer-proof.pdf":"transfer-proof.jpg"} className="fin-link"><ArrowDownToLine size={15}/> Download {pdf?"proof PDF":"proof photo"}</a>}
  </div>;
}
export function ReviewDialog({p,close}:{p:Payment;close:()=>void}) {
  const [strokes,sign]=useState<Stroke[]>([]),[file,setFile]=useState<File|null>(null);
  const [later,setLater]=useState(true),[reason,setReason]=useState(""),[returning,setReturning]=useState(false);
  const review=useMutation({
    mutationFn:async (accept:boolean)=>apiPost("/owner/payments/"+p.id+"/review",{
      accept,reference:p.review_reference,review_id:p.review_id??"",note:accept?"":reason.trim(),
      strokes:accept?strokes:[],receipt:accept&&file&&!later?await fileData(file):"",
    }),
    onSuccess:(_,accept)=>{
      toast.success(!accept?"Reference returned to tenant":p.manual&&later?"Approved · receipt due later":"Payment approved");
      close();queryClient.invalidateQueries();
    },
    onError:e=>toast.error(errMsg(e,"Review could not be saved. Reopen the payment to check its status.")),
  });
  const active=!!p.review_pending;
  const rows=[
    ["Tenant",p.student_name],["Property",p.property_name],["Charge",p.description],
    ["Due",fmtDate(p.due_date)],["Submitted",fmtDateTime(p.review_at||p.paid_date)],
    ["Account",p.account_label],["Reference",p.review_reference||p.transaction_id],
    ["Tenant confirmed cash",p.signature],["Tenant note",p.student_note],
  ];
  return <Dialog open onOpenChange={v=>{if(!v&&!review.isPending)close()}}>
    <DialogContent className="!flex max-h-[94dvh] flex-col !gap-0 overflow-hidden !p-0 sm:!max-w-[880px]">
      <header className="fin-head flex items-center gap-3 border-b border-line p-5 pr-12">
        <ChargeMark type={p.type} compact/><div className="min-w-0 flex-1">
          <DialogTitle className="text-lg font-semibold">{active?"Review payment":"Payment details"}</DialogTitle>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs"><MethodMark method={p.review_method||p.method}/><span>{p.period||p.rent_month}</span></div>
        </div><strong className="text-lg tabular-nums sm:text-2xl">{inr(p.amount)}</strong>
      </header>
      <div className="min-h-0 overflow-y-auto">
        <div className="grid gap-5 p-5 md:grid-cols-2">
          <section className="min-w-0 space-y-4">
            <dl className="divide-y divide-line">{rows.map(([k,v])=>v?<div key={k} className="grid grid-cols-[34%_1fr] gap-3 py-2 text-sm"><dt className="text-ink-2">{k}</dt><dd className="break-words font-medium [overflow-wrap:anywhere]">{v}</dd></div>:null)}</dl>
            <Invoice p={p}/>
            {p.proof_file?<Evidence p={p} kind="proof"/>:<p className="text-xs text-ink-2">No proof file attached.</p>}
          </section>
          <section className="min-w-0 space-y-4">
            {active?<><div className="fin-note"><CircleAlert size={18}/><p>{p.account_label?"Match the amount and reference against your bank or UPI statement before signing.":p.review_method==="cash"?"The tenant has countersigned. Check the cash you collected before signing.":"The gateway reported a successful payment. Check the transaction reference before signing."}</p></div>
            {returning?<label className="block font-medium">Reason for returning the reference<textarea className="rn-field mt-2 min-h-28" maxLength={250} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explain what the tenant needs to correct"/></label>:<>
              <SignaturePad onChange={sign}/>
              {p.manual?<div className="space-y-3"><p className="text-sm font-semibold">Manual receipt</p>
                <div className="fin-segment">{["Upload now","Upload later"].map((v,i)=><button key={v} aria-pressed={later===(i===1)} onClick={()=>{if(i===1)setFile(null);setLater(i===1)}}>{v}</button>)}</div>
                {later?<p className="text-xs text-ink-2">The payment will be marked paid. Find it under “Receipt due” until you send the receipt.</p>:<FilePicker file={file} onChange={setFile} label="Attach final receipt"/>}
              </div>:<span className="fin-tag teal"><ReceiptText size={15}/> Automatic PDF after approval</span>}
            </>}</>:<>
              <div className="fin-note"><Check size={18}/><p>{p.approved_at?"Approved by "+p.approver_name+" · "+fmtDateTime(p.approved_at):"Paid on "+fmtDate(p.paid_date)}</p></div>
              {p.approval_file&&<Evidence p={p} kind="approval"/>}
              {p.manual&&!p.receipt_file?<IssueDocument p={p} kind="receipt"/>:<button className="fin-link" onClick={()=>apiDownload("/pdf/receipt/"+p.id,"receipt.pdf").catch(e=>toast.error(errMsg(e)))}>Download receipt <ArrowDownToLine size={16}/></button>}
            </>}
          </section>
        </div>
      </div>
      {active&&<footer className="flex flex-wrap items-center justify-end gap-3 border-t border-line p-4">
        {p.account_label&&<button disabled={review.isPending} className="fin-control" onClick={()=>{sign([]);setReturning(!returning)}}>{returning?"Back to approval":"Return with reason"}</button>}
        <button className="btn-pill" disabled={review.isPending||(returning?!reason.trim():!strokes.length||!!(p.manual&&!later&&!file))} onClick={()=>review.mutate(!returning)}>
          {review.isPending?"Saving…":returning?"Send correction request":"Sign & approve"}<ChevronRight size={15}/>
        </button>
      </footer>}
    </DialogContent>
  </Dialog>;
}
