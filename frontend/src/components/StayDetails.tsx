import { useState } from "react";
import { FileText, TrendingUp, UsersRound } from "lucide-react";
import { apiDownload, apiPost, errMsg } from "@/lib/api";
import { toast } from "sonner";
import { fmtDate, initials, inr } from "@/lib/format";
import type { Stay } from "@/lib/types";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";
import { FilePicker, fileData } from "./FinanceTools";
import { useAction } from "./PropertyPanels";

export function IncreaseButton({ stay }: { stay: Stay }) {
  const [open, show] = useState(false);
  if (stay.status !== "active") return null;
  return (
    <>
      <button onClick={() => show(true)} className="btn-soft gap-1 !py-2 text-xs">
        <TrendingUp size={16} /> Increase rent
      </button>
      {open && <IncreaseForm stay={stay} close={() => show(false)} />}
    </>
  );
}
function IncreaseForm({ stay, close }: { stay: Stay; close: () => void }) {
  const [mode, setMode] = useState<"amount" | "percent">("percent");
  const [value, setValue] = useState("");
  const [file, attach] = useState<File | null>(null);
  const [note, write] = useState("");
  const [agreed, confirm] = useState(false);
  const action = useAction(close);
  const old = Math.round(stay.rent_amount * 100);
  const delta =
    mode === "percent"
      ? Math.round((old * Math.round(Number(value) * 100)) / 10000)
      : Math.round(Number(value) * 100);
  return (
    <Dialog open onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-h-[90dvh] overflow-auto rounded-lg">
        <DialogTitle>Increase monthly rent</DialogTitle>
        <form
          className="space-y-4 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            if (!agreed || delta < 1 || action.isPending) return;
            action.mutate({
              run: async () =>
                apiPost("/owner/stays/" + stay.id + "/increases", {
                  mode,
                  value,
                  expected_rent: stay.rent_amount,
                  note,
                  attachment: file ? await fileData(file) : "",
                }),
              message: "Rent updated for future bills. Tenant notified.",
            });
          }}
        >
          <p>
            {stay.student_name} · Room {stay.room_number}
          </p>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-lav-3 p-1">
            {(["percent", "amount"] as const).map((key) => (
              <button
                type="button"
                key={key}
                aria-pressed={mode === key}
                className={
                  "rounded-lg p-2 font-medium " +
                  (mode === key ? "bg-white text-blue-800 shadow-sm" : "text-ink-2")
                }
                onClick={() => {
                  setMode(key);
                  setValue("");
                  confirm(false);
                }}
              >
                {key === "percent" ? "Percentage (%)" : "Fixed amount (₹)"}
              </button>
            ))}
          </div>
          <label className="block font-medium">
            Increase by {mode === "amount" ? "(₹)" : "(%)"}
            <input
              className="rn-field mt-2"
              type="number"
              required
              step="0.01"
              min="0.01"
              max={mode === "percent" ? 100 : 10000000 - stay.rent_amount}
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                confirm(false);
              }}
            />
          </label>
          <div className="flex justify-between rounded-lg bg-blue-50 p-4 text-blue-950">
            <div>
              Current rent<strong className="block text-lg">{inr(stay.rent_amount)}</strong>
            </div>
            <div className="text-right">
              New rent<strong className="block text-lg">{inr((old + delta) / 100)}</strong>
            </div>
          </div>
          <label className="block">
            Reason or agreement clause (optional)
            <textarea
              className="rn-field mt-1"
              maxLength={1000}
              value={note}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <FilePicker file={file} onChange={attach} label="Supporting PDF or image (optional)" />
          <p className="text-xs text-ink-2">
            The next unbilled rent period uses this rate. Existing bills and the original agreement stay
            unchanged. The tenant can see the reason and supporting file.
          </p>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={agreed}
              onChange={(e) => confirm(e.target.checked)}
            />
            I have checked this increase against the tenant’s agreement.
          </label>
          <div className="flex justify-end gap-3">
            <button type="button" className="btn-outline" onClick={close}>
              Cancel
            </button>
            <button disabled={!agreed || delta < 1 || action.isPending} className="btn-pill">
              Apply & notify
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RentHistory({ stay }: { stay: Stay }) {
  if (!stay.increases?.length) return null;
  return (
    <section className="mb-4 rounded-lg border border-line bg-card p-4 text-sm">
      <h3 className="flex items-center gap-2 font-semibold">
        <TrendingUp size={17} />
        Rent changes
      </h3>
      <p className="mt-1 text-xs text-ink-2">Each change applies from the next unbilled period.</p>
      {[...stay.increases].reverse().map((x) => (
        <div key={x.id} className="mt-3 border-t border-line pt-3">
          <div className="flex flex-wrap justify-between gap-2">
            <b className="font-medium">
              {inr(x.previous)} → {inr(x.rent)} · +{x.mode === "amount" ? inr(x.value) : x.value + "%"}
            </b>
            <span className="text-xs text-ink-2">{fmtDate(x.at)}</span>
          </div>
          {x.note && <p className="mt-1 break-words text-ink-2">{x.note}</p>}
          {x.document && (
            <button
              className="fin-link mt-2"
              onClick={() =>
                apiDownload(
                  "/stays/" + stay.id + "/increases/" + x.id + "/document",
                  "rent-change.pdf",
                ).catch((e) => toast.error(errMsg(e)))
              }
            >
              <FileText size={14} />
              Supporting document
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

export function Roommates({ stay }: { stay: Stay }) {
  if (!stay.roommates?.length) return null;
  return (
    <section className="card-soft mb-5 p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <UsersRound size={18} className="text-violet-brand" />
        Your roommates <span className="text-xs font-normal text-ink-2">Room {stay.room_number}</span>
      </h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {stay.roommates.map((m, i) => (
          <details key={i} className="rounded-lg border border-line bg-card p-3 text-sm">
            <summary className="flex cursor-pointer items-center gap-2">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-50 text-xs font-semibold text-blue-800">
                {initials(m.name)}
              </span>
              <span className="min-w-0 flex-1 break-words">
                {m.name}
                <span className="block text-xs text-ink-2">{m.bed ? "Bed " + m.bed : "Roommate"}</span>
              </span>
              <span className="text-xs text-violet-brand">Profile ▾</span>
            </summary>
            <p className="mt-3 break-words border-t border-line pt-2 text-xs text-ink-2">
              {[m.college, m.course].filter(Boolean).join(" · ") || "No education details added"}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
