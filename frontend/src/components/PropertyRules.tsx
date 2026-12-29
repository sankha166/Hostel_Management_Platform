import { SignatureSettings } from "./PaymentSignature";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { apiPut, apiDelete } from "@/lib/api";
import type { OwnerPropertyDetail, ReceiptStyle, Rules } from "@/lib/types";
import { category, useAction } from "./PropertyPanels";

export function PropertyRules({ p }: { p: OwnerPropertyDetail }) {
  const nav = useNavigate(),
    path = "/owner/properties/" + p.id;
  const [r, set] = useState<Rules & { listed: boolean }>({
    quick: false,
    reminders: true,
    offers: {},
    auto_verify: true,
    house_rules: [],
    deposits: {},
    receipt: {
      brand: "",
      gst: "",
      color: "#1765C0",
      footer: "",
      method: true,
      category: true,
      manual: false,
      logo: "",
    },
    ...p.rules,
    listed: p.listed,
  });
  const a = useAction();
  const types = [...new Set(p.rooms.map(category))];
  const t = r.receipt;
  const [url, preview] = useState("");
  const patch = (v: Partial<ReceiptStyle>) => {
    preview("");
    set((prev) => ({ ...prev, receipt: { ...prev.receipt, ...v } }));
  };
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [name, confirmName] = useState("");
  return (
    <div className="space-y-5 text-sm">
      {signatureOpen&&<SignatureSettings close={()=>setSignatureOpen(false)}/>}
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          a.mutate({
            run: () =>
              apiPut(path + "/rules", {
                ...r,
                house_rules: r.house_rules.map((x) => x.trim()).filter(Boolean),
              }),
            message: "Property rules saved",
          });
        }}
      >
        <section className="card-soft divide-y divide-line px-6">
          {(
            [
              [
                "listed",
                "Show on Residential Nexus",
                "Only approved properties appear in search. Pausing keeps current stays active.",
              ],
              [
                "quick",
                "Quick accommodation",
                "For student-initiated bookings, allow direct deposits or instant allocation if no deposit is due. Your invitations always require document review and room assignment before payment.",
              ],
              [
                "auto_verify",
                "Auto-verify payments",
                "Approve gateway payments automatically. Owners always confirm cash received. Turn off to require an owner signature for both. Direct bank and UPI transfers always require review.",
              ],
              [
                "reminders",
                "Rent reminders",
                "Email students three days before, on the due date and three days after via the scheduled reminder job.",
              ],
            ] as const
          ).map(([k, title, desc]) => (
            <label key={k} className="flex cursor-pointer items-center justify-between gap-4 py-5">
              <span>
                <b className="font-semibold">{title}</b>
                <span className="mt-1 block text-xs text-ink-2">{desc}</span>
              </span>
              <input
                className="size-5 shrink-0 accent-blue-600"
                type="checkbox"
                checked={r[k]}
                onChange={(e) => set({ ...r, [k]: e.target.checked })}
              />
            </label>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-3 py-5">
            <div><h3 className="font-semibold">Payment signature</h3>
              <p className="mt-1 text-xs text-ink-2">Save a signature for manual reviews across your properties.</p>
            </div>
            <button type="button" className="fin-link" onClick={()=>setSignatureOpen(true)}>Manage signature</button>
          </div>
        </section>
        <section className="card-soft p-6">
          <label className="block text-lg font-semibold">
            Hostel rules
            <span className="my-2 block text-xs font-normal text-ink-2">
              Enter one rule per line. Students see these before booking and in My Stay.
            </span>
            <textarea
              className="rn-field font-normal"
              rows={4}
              placeholder="Quiet hours start at 10 pm"
              value={r.house_rules.join("\n")}
              onChange={(e) => set({ ...r, house_rules: e.target.value.split("\n") })}
            />
          </label>
          <ul className="list-disc pl-5 text-sm">
            {r.house_rules.filter(Boolean).map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </section>
        <section className="card-soft p-6">
          <h2 className="text-lg font-semibold">Security deposits & offers</h2>
          <p className="mt-1 mb-4 text-xs text-ink-2">
            New bookings keep their quoted monthly rate. A room offer overrides the property offer during its
            dates. The security deposit is separate from rent. Leave blank for no charge.
          </p>
          {["*", ...types].map((k) => {
            const offer = r.offers[k];
            return (
              <div
                key={k}
                className="grid items-end gap-3 border-t border-line py-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                <div className="self-center font-semibold capitalize">
                  {k === "*" ? "Entire property" : k}
                </div>
                {k !== "*" && (
                  <label>
                    Security deposit ₹
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="rn-field"
                      value={r.deposits[k] ?? ""}
                      placeholder="0"
                      onChange={(e) => set({ ...r, deposits: { ...r.deposits, [k]: +e.target.value } })}
                    />
                  </label>
                )}
                <label className="self-center">
                  <input
                    type="checkbox"
                    checked={!!offer}
                    onChange={(e) => {
                      const offers = { ...r.offers };
                      if (e.target.checked) offers[k] = { target:"rent", percent: 10, start: "", end: "" };
                      else delete offers[k];
                      set({ ...r, offers });
                    }}
                  />{" "}
                  Run offer
                </label>
                {offer && (
                  <div className="col-span-full grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    <label>Apply offer to
                      <select className="rn-field" value={offer.target??"rent"}
                        onChange={e=>set({...r, offers:{...r.offers,[k]:{...offer,target:e.target.value==="deposit"?"deposit":"rent"}}})}>
                        <option value="rent">Monthly rent</option>
                        <option value="deposit">Security deposit</option>
                      </select>
                    </label>
                    {(["percent", "start", "end"] as const).map((field) => (
                      <label key={field} className="capitalize">
                        {field === "percent" ? "Discount %" : field}
                        <input
                          required
                          className="rn-field"
                          type={field === "percent" ? "number" : "date"}
                          min={field === "percent" ? 1 : field === "end" ? offer.start : undefined}
                          max={field === "percent" ? 99 : undefined}
                          value={offer[field]}
                          onChange={(e) =>
                            set({
                              ...r,
                              offers: {
                                ...r.offers,
                                [k]: {
                                  ...offer,
                                  [field]: field === "percent" ? +e.target.value : e.target.value,
                                },
                              },
                            })
                          }
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </section>
        <section className="card-soft p-6">
          <h2 className="mb-4 text-lg font-semibold">Payment receipts</h2>
          <label>
            <input type="checkbox" checked={t.manual} onChange={(e) => patch({ manual: e.target.checked })} />{" "}
            Issue receipts manually for new payments
          </label>
          {t.manual ? (
            <p className="mt-2 text-ink-2">
              Upload a photo or PDF during review or after payment. You and the tenant can download it once issued.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <p className="col-span-full text-xs text-ink-2">After payment is confirmed, you and the tenant can download a personalised receipt from the payment history.</p>
              {(["brand", "gst", "footer"] as const).map((k, i) => (
                <label key={k}>
                  {["Business name", "GSTIN (optional)", "Receipt note"][i]}
                  <input
                    maxLength={[38, 15, 80][i]}
                    className="rn-field"
                    value={t[k]}
                    onChange={(e) =>
                      patch({ [k]: k === "gst" ? e.target.value.toUpperCase() : e.target.value })
                    }
                  />
                </label>
              ))}
              <label>
                Header colour
                <input
                  type="color"
                  className="rn-field h-10"
                  value={t.color}
                  onChange={(e) => patch({ color: e.target.value })}
                />
              </label>
              <label className="col-span-full">
                Logo · PNG or JPEG, up to 200 KB
                <input
                  className="rn-field"
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    if (f.size > 204800) return toast.error("Choose a logo up to 200 KB");
                    const reader = new FileReader();
                    reader.onload = () => patch({ logo: String(reader.result).split(",")[1] });
                    reader.readAsDataURL(f);
                  }}
                />
              </label>
              {t.logo && (
                <button type="button" className="text-left text-red-600" onClick={() => patch({ logo: "" })}>
                  Remove logo
                </button>
              )}
              {(["category", "method"] as const).map((k) => (
                <label key={k}>
                  <input type="checkbox" checked={t[k]} onChange={(e) => patch({ [k]: e.target.checked })} />{" "}
                  Include payment {k}
                </label>
              ))}
              <button
                type="button"
                className="btn-outline col-span-full"
                onClick={async () => {
                  try {
                    const res = await fetch("/api" + path + "/preview", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify(t),
                    });
                    if (!res.ok) throw Error();
                    preview(URL.createObjectURL(await res.blob()));
                  } catch {
                    toast.error("Check the logo and GSTIN before previewing.");
                  }
                }}
              >
                Preview PDF
              </button>
              {url && (
                <div className="col-span-full mx-auto w-full max-w-sm space-y-2 text-center">
                  <object className="aspect-[4/5] w-full rounded-lg" aria-label="Portrait receipt preview"
                    type="application/pdf" data={url+"#toolbar=0&navpanes=0&view=Fit"}/>
                  <a className="fin-link" href={url} target="_blank" rel="noreferrer">Open full preview</a>
                </div>
              )}
            </div>
          )}
        </section>
        <button disabled={a.isPending} className="btn-pill">
          Save settings
        </button>
      </form>
      <section className="card-soft p-6">
        <h2 className="font-semibold text-red-600">Delete property</h2>
        <p className="my-3 text-ink-2">
          Check out all tenants, resolve requests and settle charges first. Close maintenance tickets and
          issue outstanding receipts. Rooms will be removed. Historical agreements and payments are retained.
        </p>
        <label>
          Type {p.name} to confirm
          <input
            className="rn-field my-2 max-w-sm"
            value={name}
            onChange={(e) => confirmName(e.target.value)}
          />
        </label>
        <button
          className="rounded-lg bg-red-600 px-4 py-2 text-white disabled:opacity-40"
          disabled={name !== p.name || a.isPending}
          onClick={() =>
            a.mutate({
              run: async () => {
                await apiDelete(path);
                nav("/owner/properties", { replace: true });
              },
              message: "Property deleted",
            })
          }
        >
          Delete permanently
        </button>
      </section>
    </div>
  );
}
