import { Loading } from "@/components/Loading";
import { useRef, useState, type PointerEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { PenLine, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { fmtDateTime } from "@/lib/format";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

export type Stroke = [number,number][];
export function SignaturePad({onChange, setup=false}:{onChange:(strokes:Stroke[])=>void;setup?:boolean}) {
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
    <p className="text-xs text-ink-2">{setup ? "Draw the signature you want to use for payment reviews." : "Sign to confirm receipt of this amount. Your approval and time will be recorded."}</p>
  </div>;
}

const endpoint = "/owner/payment-signature";
const signatureKey = ["owner-payment-signature"];
type SavedSignature = { version: string; updated_at?: string; png?: string };

export function usePaymentSignature(enabled: boolean) {
  return useQuery({
    queryKey: signatureKey,
    queryFn: () => apiGet<SavedSignature>(endpoint),
    enabled,
    retry: false,
    gcTime: 0,
  });
}

export function SignaturePreview({saved}: {saved: SavedSignature}) {
  return <div>
    <img src={"data:image/png;base64,"+saved.png} alt="Your saved payment signature"
      className="h-24 w-full rounded-lg border border-line bg-white dark:bg-white object-contain"/>
    <p className="mt-1 text-xs text-ink-2">Saved {fmtDateTime(saved.updated_at)} · ID {saved.version.slice(0,8)}</p>
  </div>;
}

export function PasswordField({value,change}: {value:string;change:(value:string)=>void}) {
  return <label className="block text-sm font-medium">
    Confirm your account password
    <input required className="rn-field mt-1" autoComplete="current-password" type="password"
      value={value} onChange={e=>change(e.target.value)}/>
  </label>;
}

export function SignatureSettings({close}:{close:()=>void}) {
  const saved=usePaymentSignature(true);
  const [strokes,sign]=useState<Stroke[]>([]);
  const [password,change]=useState("");
  const [mode,setMode]=useState<"save"|"remove"|null>(null);
  const current=saved.data;
  const action=current?.version?mode:"save";
  const update=useMutation({
    mutationFn:()=>apiPost(endpoint,{
      action, version:current?.version, password, strokes:action==="save"?strokes:[],
    }),
    onSuccess:()=>{
      toast.success(action==="remove"?"Saved signature removed":"Payment signature saved");
      queryClient.invalidateQueries({queryKey:signatureKey});
      close();
    },
    onError:e=>toast.error(errMsg(e)),
  });
  function choose(next:typeof mode) {
    sign([]);
    change("");
    setMode(next);
  }
  return <Dialog open onOpenChange={open=>{if(!open&&!update.isPending)close()}}>
    <DialogContent className="max-h-[92dvh] overflow-auto !rounded-lg !p-6 sm:!max-w-lg">
      <DialogTitle className="text-lg font-semibold">Payment signature</DialogTitle>
      <p className="text-sm text-ink-2">Use your handwritten signature across your properties. Each payment needs your approval. You can always draw a fresh signature.</p>
      {saved.isLoading?<Loading label="Loading signature" className="h-24" />:saved.isError?
        <button className="btn-outline" onClick={()=>saved.refetch()}>Retry loading signature</button>:current&&<>
        {current.version&&action!=="save"&&<SignaturePreview saved={current}/>}
        {action===null?<div className="flex flex-wrap gap-3">
          <button className="btn-soft" onClick={()=>choose("save")}><PenLine size={15}/> Replace signature</button>
          <button className="fin-control" onClick={()=>choose("remove")}><Trash2 size={15}/> Remove</button>
        </div>:<form className="space-y-4" onSubmit={e=>{e.preventDefault();if(!update.isPending)update.mutate()}}>
          {action==="save"?<SignaturePad setup onChange={sign}/>:<p>Remove this saved signature? Existing approvals will keep their original signature.</p>}
          <PasswordField value={password} change={change}/>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-outline" disabled={update.isPending}
              onClick={()=>current.version?choose(null):close()}>Cancel</button>
            <button type="submit" className="btn-pill" disabled={update.isPending||!password||(action==="save"&&!strokes.length)}>
              {update.isPending?"Saving…":action==="remove"?"Remove signature":"Save signature"}
            </button>
          </div>
        </form>}
      </>}
      <p className="text-xs text-ink-2">This mark records your approval within Residential Nexus. It does not issue a digital signature certificate.</p>
    </DialogContent>
  </Dialog>;
}
