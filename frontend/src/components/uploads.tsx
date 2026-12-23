import { useEffect, useRef, useState, type DragEvent } from "react";
import { CheckCircle2, ExternalLink, FileText, ImagePlus, Loader2, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";
import { ApiError, apiFileBlob, apiUpload, errMsg } from "@/lib/api";
import type { FileRef } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Purpose = "kyc_doc" | "property_doc" | "property_image" | "avatar";
const DOC_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
const IMG_ACCEPT = "image/jpeg,image/png,image/webp";

function uploadError(e: unknown) {
  if(e instanceof ApiError) {
    if(e.status===401) return "Your session has expired. Sign in again before uploading.";
    if(e.status===403) return errMsg(e,"This account or browser origin is not allowed to upload files.");
    if(e.status===413) return "The file exceeds the upload limit. Choose a smaller file (max 8 MB).";
    if(e.status===502||e.status===503||e.status===504) {
      const detail=errMsg(e,"The upload service is unavailable.");
      if(import.meta.env.DEV) return `${detail} (HTTP ${e.status}) Check /api/owner/files/status and restart the current backend if needed.`;
      return `${detail} (HTTP ${e.status})`;
    }
  }
  return errMsg(e,"Could not upload the file. Check your connection and retry.");
}

async function uploadOne(file: File, purpose: Purpose, imagesOnly: boolean): Promise<FileRef> {
  const ok = imagesOnly ? /^image\/(jpeg|png|webp)$/.test(file.type) : /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.type);
  const extensionOk = (imagesOnly? /\.(jpe?g|png|webp)$/i : /\.(jpe?g|png|webp|pdf)$/i).test(file.name);
  if (!ok && !(file.type===""&&extensionOk)) throw new Error(imagesOnly?"Choose JPG, PNG or WEBP.":"Choose JPG, PNG, WEBP or PDF.");
  if (!file.size) throw new Error("The selected file is empty.");
  if (file.size > 8 * 1024 * 1024) throw new Error("The file must be under 8 MB.");
  return apiUpload<FileRef>("/owner/files", file, { purpose });
}

/** Fetch a private file only while in use; release its object URL on close. */
export function usePrivateFile(id: string, enabled=true) {
  const [result,setResult]=useState<{id:string;url:string;type:string}|null>(null);
  const [failure,setFailure]=useState<{id:string;message:string}|null>(null);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if(!id||!enabled)return;
    const controller=new AbortController();
    let url="";
    setResult(null);setFailure(null);
    apiFileBlob("/files/"+encodeURIComponent(id),controller.signal).then(blob=>{
      if(controller.signal.aborted)return;
      url=URL.createObjectURL(blob);
      setResult({id,url,type:blob.type});
    }).catch(e=>{
      if(!controller.signal.aborted)setFailure({id,message:errMsg(e,"Could not load this document. Try again.")});
    });
    return ()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
  },[id,enabled,attempt]);
  return {data:enabled&&result?.id===id?result.url:undefined,type:result?.id===id?result.type:undefined,
    error:enabled&&failure?.id===id?failure.message:undefined,retry:()=>setAttempt(x=>x+1)};
}

export function DocLink({ id, label, testid }: { id: string; label: string; testid: string }) {
  const [open,setOpen]=useState(false);
  const file=usePrivateFile(id,open);
  if (!id) return <span className="text-xs text-ink-2">Not provided</span>;
  return <>
    <button type="button" onClick={()=>setOpen(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-brand hover:underline" data-testid={testid}><FileText className="h-3.5 w-3.5"/>{label}<ExternalLink className="h-3 w-3"/></button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl rounded-lg p-5" data-testid="document-preview">
        <DialogHeader><DialogTitle className="pr-9">{label}</DialogTitle></DialogHeader>
        {file.error?<div role="alert" className="border border-line rounded-md p-4"><p>{file.error}</p><button type="button" className="mt-2 text-sm text-violet-brand" onClick={file.retry}>Retry</button></div>:!file.data?<p role="status" className="flex items-center gap-2 py-8 text-ink-2"><Loader2 className="h-4 w-4 animate-spin"/>Loading document…</p>:
         <><div className="min-h-[160px] overflow-hidden rounded-md border border-line bg-lav">
          {file.type?.startsWith("image/")?<img src={file.data} alt={label} className="mx-auto max-h-[62vh] max-w-full object-contain"/>:file.type==="application/pdf"?<iframe title={label} src={file.data} className="h-[58vh] w-full border-0"/>:<p className="p-4">Preview is unavailable for this file.</p>}
         </div><div className="flex flex-wrap justify-end gap-3"><a href={file.data} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-violet-brand">Open in new tab</a><a href={file.data} download={label.replace(/[^a-z0-9]+/gi,"-")+(file.type==="application/pdf"?".pdf":file.type==="image/jpeg"?".jpg":file.type==="image/png"?".png":".webp")} className="text-sm font-medium text-violet-brand">Download</a></div></>}
      </DialogContent>
    </Dialog>
  </>;
}

/** Compact document row with an explicit error and retry. */
export function DocUpload({ label, hint, value, onChange, purpose, required, disabled, testid, imageOnly, onBusyChange }: {
  label: string; hint?: string; value: string; onChange: (id: string) => void; purpose: Purpose; required?: boolean; disabled?: boolean; testid: string; imageOnly?: boolean; onBusyChange?: (busy: boolean) => void;
}) {
  const ref=useRef<HTMLInputElement>(null);
  const active=useRef(false);
  const failedFile=useRef<File|null>(null);
  const [busy,setBusy]=useState(false);
  const [name,setName]=useState("");
  const [drag,setDrag]=useState(false);
  const [error,setError]=useState("");
  async function take(f?: File) {
    if(!f||disabled||active.current)return;
    active.current=true;setBusy(true);onBusyChange?.(true);setError("");failedFile.current=null;
    try {
      const r=await uploadOne(f,purpose,!!imageOnly);
      onChange(r.id);setName(r.original_filename||f.name);
    } catch(e) {
      setError(e instanceof Error&&!(e instanceof ApiError)&&e.message!=="Failed to fetch"?e.message:uploadError(e));
      if(e instanceof ApiError&&(e.status>=500)||e instanceof TypeError)failedFile.current=f;
    } finally {
      active.current=false;setBusy(false);onBusyChange?.(false);
      if(ref.current)ref.current.value="";
    }
  }
  const onDrop=(e:DragEvent)=>{e.preventDefault();setDrag(false);if(!disabled&&!busy)void take(e.dataTransfer.files[0]);};
  return <div onDragOver={e=>{e.preventDefault();if(!disabled&&!busy)setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={onDrop}
    className={cn("min-w-0 rounded-md border border-slate-200 bg-white p-3 dark:border-line",drag&&"border-violet-brand bg-lav-3",error&&"border-red-300")} data-testid={testid}>
    <input ref={ref} type="file" hidden accept={imageOnly?IMG_ACCEPT:DOC_ACCEPT} disabled={disabled||busy} onChange={e=>void take(e.target.files?.[0])} data-testid={`${testid}-input`}/>
    <div className="flex flex-wrap items-center gap-3">
      {busy?<Loader2 className="h-5 w-5 shrink-0 animate-spin text-violet-brand"/>:value?<CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600"/>:<FileText className="h-5 w-5 shrink-0 text-ink-2"/>}
      <div className="min-w-[120px] flex-1"><p className="text-sm font-medium text-ink">{label}{required&&<span className="text-red-600"> *</span>}</p><p className="mt-0.5 truncate text-xs text-ink-2">{busy?"Uploading…":value?(name||"Uploaded"):hint||(imageOnly?"JPG, PNG or WEBP · max 8 MB":"Image or PDF · max 8 MB")}</p></div>
      {value&&<DocLink id={value} label="Preview" testid={`${testid}-view`}/>}
      <button type="button" disabled={disabled||busy} onClick={()=>ref.current?.click()} className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-ink hover:border-violet-brand disabled:opacity-50 dark:border-line" data-testid={`${testid}-browse`}>{busy?"Uploading…":value?"Replace":"Choose file"}</button>
    </div>
    {error&&<div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-xs text-red-700 dark:text-red-300"><span className="flex-1">{error}{value?" Your previous file is retained.":""}</span>{failedFile.current&&<button type="button" disabled={disabled||busy} onClick={()=>void take(failedFile.current||undefined)} className="font-medium underline">Retry</button>}{import.meta.env.DEV&&failedFile.current&&<a href="/api/owner/files/status" target="_blank" rel="noopener noreferrer" className="font-medium underline">Check upload service</a>}</div>}
  </div>;
}

/** Multiple property photos (public URLs), drag & drop, reorder by making cover. */
export function ImagesUpload({ value, onChange, max = 12 }: { value: string[]; onChange: (urls: string[]) => void; max?: number }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [drag, setDrag] = useState(false);
  async function take(files: FileList | File[]) {
    const list = Array.from(files).slice(0, max - value.length);
    if (files.length > list.length) toast.info(`Up to ${max} photos`);
    setBusy(list.length);
    const urls: string[] = [];
    for (const f of list) { try { const r = await uploadOne(f, "property_image", true); urls.push(r.url); } catch(e) { toast.error(e instanceof Error&&!(e instanceof ApiError)?e.message:uploadError(e)); } finally { setBusy((b) => b - 1); } }
    if (urls.length) onChange([...value, ...urls]);
    if (ref.current) ref.current.value = "";
  }
  return (
    <div data-testid="property-images-upload">
      <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void take(e.dataTransfer.files); }}
        onClick={() => ref.current?.click()} role="button" tabIndex={0}
        className={cn("flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors", drag ? "border-violet-brand bg-lav-3" : "border-line bg-white hover:border-violet-brand/60")} data-testid="property-images-dropzone">
        <input ref={ref} type="file" hidden multiple accept={IMG_ACCEPT} onChange={(e) => e.target.files && void take(e.target.files)} data-testid="property-images-input" />
        {busy > 0 ? <Loader2 className="h-8 w-8 animate-spin text-violet-brand" /> : <ImagePlus className="h-8 w-8 text-violet-brand" />}
        <p className="mt-2 text-sm font-bold text-ink">{busy > 0 ? `Uploading ${busy}…` : "Drag & drop photos here, or click to browse"}</p>
        <p className="text-xs text-ink-2">Rooms, building, washrooms, mess, common areas · JPG/PNG · up to {max} photos</p>
      </div>
      {value.length > 0 && (
        <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {value.map((u, i) => (
            <div key={u} className="group relative overflow-hidden rounded-xl ring-1 ring-line" data-testid={`property-image-${i}`}>
              <img src={u} alt="" className="aspect-square w-full object-cover" />
              {i === 0 ? <span className="absolute left-1.5 top-1.5 rounded-full bg-violet-brand px-2 py-0.5 text-[10px] font-bold text-white">Cover</span>
                : <button type="button" onClick={() => onChange([u, ...value.filter((x) => x !== u)])} className="absolute bottom-1.5 left-1.5 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-semibold text-ink opacity-0 transition-opacity group-hover:opacity-100" data-testid={`property-image-cover-${i}`}>Make cover</button>}
              <button type="button" onClick={() => onChange(value.filter((x) => x !== u))} className="absolute right-1.5 top-1.5 rounded-full bg-ink/80 p-1 text-white" data-testid={`property-image-remove-${i}`} aria-label="Remove"><X className="h-3 w-3" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
