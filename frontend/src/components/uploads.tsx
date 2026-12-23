import { useRef, useState, type DragEvent } from "react";
import { CheckCircle2, ExternalLink, FileText, ImagePlus, Loader2, UploadCloud, X } from "lucide-react";
import { toast } from "sonner";
import { apiBlobUrl, apiUpload, errMsg } from "@/lib/api";
import type { FileRef } from "@/lib/types";
import { cn } from "@/lib/utils";

type Purpose = "kyc_doc" | "property_doc" | "property_image" | "avatar";
const DOC_ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";
const IMG_ACCEPT = "image/jpeg,image/png,image/webp";

async function uploadOne(file: File, purpose: Purpose, imagesOnly: boolean): Promise<FileRef | null> {
  const ok = imagesOnly ? /^image\/(jpeg|png|webp)$/.test(file.type) : /^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.type);
  if (!ok) { toast.error(`${file.name}: use ${imagesOnly ? "JPG, PNG or WEBP" : "JPG, PNG, WEBP or PDF"}`); return null; }
  if (file.size > 8 * 1024 * 1024) { toast.error(`${file.name}: must be under 8 MB`); return null; }
  try { return await apiUpload<FileRef>("/owner/files", file, { purpose }); }
  catch (e) { toast.error(errMsg(e, "Upload failed")); return null; }
}

/** Opens a private document (auth-fetched) in a new tab. */
export async function openPrivateFile(id: string) {
  const w = window.open("", "_blank");
  try { const url = await apiBlobUrl(`/files/${id}`); if (w) w.location.href = url; else window.open(url, "_blank"); }
  catch (e) { w?.close(); toast.error(errMsg(e, "Couldn't open file")); }
}

export function DocLink({ id, label, testid }: { id: string; label: string; testid: string }) {
  if (!id) return <span className="text-xs text-ink-2">Not provided</span>;
  return <button type="button" onClick={() => void openPrivateFile(id)} className="inline-flex items-center gap-1 text-xs font-semibold text-violet-brand hover:underline" data-testid={testid}><FileText className="h-3.5 w-3.5" />{label}<ExternalLink className="h-3 w-3" /></button>;
}

/** Single document slot: drop or browse, shows status + view link. */
export function DocUpload({ label, hint, value, onChange, purpose, required, disabled, testid, imageOnly, onBusyChange }: {
  label: string; hint?: string; value: string; onChange: (id: string) => void; purpose: Purpose; required?: boolean; disabled?: boolean; testid: string; imageOnly?: boolean; onBusyChange?: (busy: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [drag, setDrag] = useState(false);
  async function take(f?: File) {
    if (!f || disabled || busy) return;
    setBusy(true);
    onBusyChange?.(true);
    try {
      const r = await uploadOne(f, purpose, !!imageOnly);
      if (r) { onChange(r.id); setName(f.name); toast.success(`${label} uploaded`); }
    } finally {
      setBusy(false);
      onBusyChange?.(false);
      if (ref.current) ref.current.value = "";
    }
  }
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); void take(e.dataTransfer.files[0]); };
  return (
    <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}
      className={cn("rounded-xl border-2 border-dashed p-3 transition-colors", drag ? "border-violet-brand bg-lav-3" : value ? "border-[#86EFAC] bg-[#F0FDF4]" : "border-line bg-white")} data-testid={testid}>
      <input ref={ref} type="file" hidden accept={imageOnly ? IMG_ACCEPT : DOC_ACCEPT} onChange={(e) => void take(e.target.files?.[0])} data-testid={`${testid}-input`} />
      <div className="flex flex-wrap items-center gap-2.5">
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", value ? "bg-[#DCFCE7] text-[#15803D]" : "bg-lav-3 text-violet-brand")}>
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : value ? <CheckCircle2 className="h-5 w-5" /> : <UploadCloud className="h-5 w-5" />}
        </span>
        <div className="min-w-[100px] flex-1">
          <p className="text-sm font-semibold text-ink">{label}{required && <span className="text-[#B91C1C]"> *</span>}</p>
          <p className="truncate text-[11px] text-ink-2">{value ? (name || "Uploaded") : hint || (imageOnly ? "JPG / PNG, max 8 MB" : "PDF or photo, max 8 MB")}</p>
        </div>
        {value && <DocLink id={value} label="View" testid={`${testid}-view`} />}
        {!disabled && <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-violet-brand" data-testid={`${testid}-browse`}>{value ? "Replace" : "Upload"}</button>}
      </div>
    </div>
  );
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
    for (const f of list) { const r = await uploadOne(f, "property_image", true); if (r) urls.push(r.url); setBusy((b) => b - 1); }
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
