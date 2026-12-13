import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { apiBlobUrl, apiUpload, errMsg } from "@/lib/api";
import type { PhotoUpload } from "@/lib/types";

/** Authenticated thumbnail: photos are served only through the backend (no public URLs). */
export function AuthImage({ fileId, testId }: { fileId: string; testId: string }) {
  const q = useQuery({ queryKey: ["photo", fileId], queryFn: () => apiBlobUrl(`/complaints/photos/${fileId}`), staleTime: Infinity });
  const [open, setOpen] = useState(false);
  if (q.isLoading) return <div className="h-16 w-16 animate-pulse rounded-lg bg-lav-3" />;
  if (!q.data) return <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-lav-3 text-[10px] text-ink-2">Unavailable</div>;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="overflow-hidden rounded-lg ring-1 ring-line transition-transform hover:scale-105" data-testid={testId}>
        <img src={q.data} alt="Issue photo" className="h-16 w-16 object-cover" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setOpen(false)} data-testid={`${testId}-lightbox`}>
          <img src={q.data} alt="Issue photo" className="max-h-[85vh] max-w-full rounded-xl" />
        </div>
      )}
    </>
  );
}

export function PhotoStrip({ ids, prefix }: { ids: string[]; prefix: string }) {
  if (!ids?.length) return null;
  return <div className="mt-2 flex flex-wrap gap-2">{ids.map((id, i) => <AuthImage key={id} fileId={id} testId={`${prefix}-photo-${i}`} />)}</div>;
}

type Local = { id: string; preview: string };

/** Up to 3 photos; uploads on pick and reports the stored ids. */
export function PhotoPicker({ value, onChange, max = 3 }: { value: string[]; onChange: (ids: string[]) => void; max?: number }) {
  const ref = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Local[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (value.length === 0 && items.length) { items.forEach((i) => URL.revokeObjectURL(i.preview)); setItems([]); } }, [value, items]);

  async function pick(files: FileList | null) {
    if (!files?.length) return;
    const room = max - items.length;
    const list = Array.from(files).slice(0, room);
    if (files.length > room) toast.info(`Up to ${max} photos per report`);
    setBusy(true);
    const next = [...items];
    for (const f of list) {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { toast.error(`${f.name}: use JPG, PNG or WEBP`); continue; }
      if (f.size > 5 * 1024 * 1024) { toast.error(`${f.name}: must be under 5 MB`); continue; }
      try {
        const r = await apiUpload<PhotoUpload>("/student/complaints/photos", f);
        next.push({ id: r.id, preview: URL.createObjectURL(f) });
      } catch (e) { toast.error(errMsg(e, "Upload failed")); }
    }
    setItems(next);
    onChange(next.map((i) => i.id));
    setBusy(false);
    if (ref.current) ref.current.value = "";
  }

  function remove(id: string) {
    const next = items.filter((i) => i.id !== id);
    setItems(next);
    onChange(next.map((i) => i.id));
  }

  return (
    <div className="rounded-xl border-2 border-dashed border-line p-3" data-testid="report-photo-picker">
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void pick(e.target.files)} data-testid="report-photo-input" />
      <div className="flex flex-wrap items-center gap-2">
        {items.map((i, n) => (
          <div key={i.id} className="relative" data-testid={`report-photo-preview-${n}`}>
            <img src={i.preview} alt="" className="h-16 w-16 rounded-lg object-cover" />
            <button type="button" onClick={() => remove(i.id)} className="absolute -right-1.5 -top-1.5 rounded-full bg-ink p-0.5 text-white" data-testid={`report-photo-remove-${n}`}><X className="h-3 w-3" /></button>
          </div>
        ))}
        {items.length < max && (
          <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="flex h-16 min-w-16 flex-col items-center justify-center gap-1 rounded-lg bg-lav-3 px-3 text-[11px] font-semibold text-violet-brand transition-colors hover:bg-lav-2" data-testid="report-photo-add-button">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImagePlus className="h-5 w-5" />}{busy ? "Uploading" : "Add photo"}
          </button>
        )}
        <p className="text-[11px] text-ink-2">Attach up to {max} photos of the problem (JPG/PNG, max 5 MB)</p>
      </div>
    </div>
  );
}
