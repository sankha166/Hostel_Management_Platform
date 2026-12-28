import { Spinner } from "@/components/Loading";
import { useRef, useState } from "react";
import { Camera, ImagePlus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { ApiError, apiDelete, apiUpload, errMsg } from "@/lib/api";
import type { PhotoUpload } from "@/lib/types";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "./ui/dialog";

// Render the stored image from the authenticated, same-origin endpoint. A preview
// remains available after switching tabs and never relies on a temporary blob URL.
export function AuthImage({ fileId, testId }: { fileId: string; testId: string }) {
  const [failed, setFailed] = useState(false);
  const [version, retry] = useState(0);
  const url = "/api/complaints/photos/" + encodeURIComponent(fileId) + "?v=" + version;
  if (failed)
    return (
      <button
        type="button"
        className="grid size-16 place-content-center justify-items-center gap-1 rounded-lg bg-lav-3 text-xs text-ink-2"
        onClick={() => {
          setFailed(false);
          retry((n) => n + 1);
        }}
      >
        <RefreshCw size={14} />
        Retry
      </button>
    );
  return (
    <Dialog>
      <DialogTrigger
        type="button"
        aria-label="View issue photo"
        data-testid={testId}
        className="block overflow-hidden rounded-lg ring-1 ring-line transition hover:brightness-95"
      >
        <img src={url} alt="Issue photo" onError={() => setFailed(true)} className="size-16 object-cover" />
      </DialogTrigger>
      <DialogContent className="max-h-[92dvh] rounded-lg sm:max-w-3xl" data-testid={testId + "-lightbox"}>
        <DialogTitle>Issue photo</DialogTitle>
        <img
          src={url}
          alt="Reported issue"
          className="mx-auto max-h-[76dvh] max-w-full rounded-lg object-contain"
        />
      </DialogContent>
    </Dialog>
  );
}
export function PhotoStrip({ ids, prefix }: { ids: string[]; prefix: string }) {
  return ids?.length ? (
    <div className="mt-3 flex flex-wrap gap-2">
      {ids.map((id, i) => (
        <AuthImage key={id} fileId={id} testId={prefix + "-photo-" + i} />
      ))}
    </div>
  ) : null;
}

export function PhotoPicker({
  value,
  onChange,
  busy,
  onBusy,
  disabled,
  max = 3,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  busy: boolean;
  onBusy: (v: boolean) => void;
  disabled: boolean;
  max?: number;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [drag, dragging] = useState(false);
  const locked = busy || disabled;
  async function remove(id: string) {
    if (locked) return;
    onBusy(true);
    try {
      await apiDelete("/student/complaints/photos/" + encodeURIComponent(id));
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) {
        toast.error("Couldn’t remove the photo. Please try again.");
        return;
      }
    } finally {
      onBusy(false);
    }
    onChange(value.filter((v) => v !== id));
  }

  async function pick(files: FileList | null) {
    if (!files?.length || locked) return;
    const room = max - value.length;
    const selected = Array.from(files).slice(0, room);
    if (files.length > room) toast.info("Up to " + max + " photos per report");
    if (!selected.length) return;
    if (ref.current) ref.current.value = "";
    onBusy(true);
    setErrors([]);
    const next = [...value],
      issues: string[] = [];
    try {
      for (const file of selected) {
        if (!file.size || file.size > 5242880) {
          issues.push(file.name + " — choose a non-empty photo up to 5 MB");
          continue;
        }
        try {
          const saved = await apiUpload<PhotoUpload>("/student/complaints/photos", file);
          if (!saved.id) throw Error("No photo ID");
          next.push(saved.id);
        } catch (e) {
          const reason =
            e instanceof ApiError && e.status === 502
              ? "Couldn’t reach photo storage. Try again or submit without photos."
              : errMsg(e, "Upload failed. Check your connection and try again.");
          issues.push(file.name + " — " + reason);
        }
      }
      onChange(next);
      setErrors(issues);
    } finally {
      onBusy(false);
    }
  }
  return (
    <div className="space-y-3" data-testid="report-photo-picker">
      <div className="flex items-center justify-between text-xs font-medium">
        <span className="flex items-center gap-2">
          <Camera size={16} className="text-violet-brand" />
          Issue photos <span className="font-normal text-ink-2">(optional)</span>
        </span>
        <span aria-live="polite">
          {value.length} of {max}
        </span>
      </div>
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        disabled={locked}
        onChange={(e) => void pick(e.target.files)}
        data-testid="report-photo-input"
      />
      {value.length > 0 && (
        <div className="flex flex-wrap gap-3">
          {value.map((id, n) => (
            <div key={id} className="relative" data-testid={"report-photo-preview-" + n}>
              <AuthImage fileId={id} testId={"report-thumbnail-" + n} />
              <button
                type="button"
                aria-label={"Remove photo " + (n + 1)}
                disabled={locked}
                onClick={() => void remove(id)}
                data-testid={"report-photo-remove-" + n}
                className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-800 p-1 text-white"
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
      {value.length < max && (
        <button
          type="button"
          data-testid="report-photo-add-button"
          disabled={locked}
          onDragOver={(e) => {
            e.preventDefault();
            dragging(true);
          }}
          onDragLeave={() => dragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            dragging(false);
            void pick(e.dataTransfer.files);
          }}
          onClick={() => ref.current?.click()}
          className={
            "flex w-full flex-col items-center gap-1.5 rounded-lg border border-dashed px-3 py-4 text-xs transition " +
            (drag ? "border-blue-400 bg-blue-100" : "border-line bg-lav-3/60 hover:bg-lav-3")
          }
        >
          {busy ? (
            <Spinner className="text-lg" />
          ) : (
            <ImagePlus size={20} className="text-violet-brand" />
          )}
          <span className="font-semibold text-violet-brand">
            {busy ? "Updating photos…" : "Choose or drop photos"}
          </span>
          <span className="text-ink-2">JPG, PNG or WebP · Up to 5 MB each</span>
        </button>
      )}
      {errors.length > 0 && (
        <div role="alert" className="space-y-1 break-words rounded-lg bg-red-50 p-3 text-xs text-red-800">
          {errors.map((error, i) => (
            <p key={i}>{error}</p>
          ))}
        </div>
      )}
    </div>
  );
}
