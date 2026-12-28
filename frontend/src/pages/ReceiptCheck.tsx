import { Loading } from "@/components/Loading";
import { useQuery } from "@tanstack/react-query";
import { Download, FileSearch, ShieldCheck } from "lucide-react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { apiDownload, apiGet, errMsg } from "@/lib/api";
import { fmtDate, inr } from "@/lib/format";

type Receipt = {
  id: string;
  amount: number;
  tenant: string;
  property: string;
  room?: string;
  bed?: number;
  date: string;
  time?: string;
  demo: boolean;
  description: string;
  method?: string;
  reference?: string;
  available: boolean;
};

// QR verification is a read-only, signed-in view. Never trust payment values from the URL.
export function ReceiptCheck() {
  const { id = "" } = useParams();
  const query = useQuery({
    queryKey: ["receipt-check", id],
    queryFn: () => apiGet<Receipt>("/receipts/" + encodeURIComponent(id)),
    retry: false,
    gcTime: 0,
    staleTime: 0,
  });
  const p = query.data;
  if (query.isPending) return <Loading label="Checking receipt" layout="receipt" className="mx-auto max-w-xl" />;
  if (!p || query.isError) return (
    <section className="card-soft mx-auto max-w-xl p-6" role="alert">
      <FileSearch className="mb-3 text-violet-brand" />
      <h1 className="font-semibold">Unable to verify this receipt</h1>
      <p className="mt-2 text-sm text-ink-2">Check the link and sign in with the account associated with this payment.</p>
      <button className="btn-outline mt-4" onClick={() => query.refetch()}>Try again</button>
    </section>
  );
  const fields = [
    ["Receipt ID", p.id],
    ["Tenant", p.tenant],
    ["Property", p.property],
    ["Room", [p.room, p.bed != null && "Bed " + p.bed].filter(Boolean).join(" · ")],
    ["Charge", p.description],
    ["Paid on", [fmtDate(p.date), p.time].filter(Boolean).join(" · ")],
    ["Method", p.method],
    ["Reference", p.reference],
  ];
  return (
    <article className="card-soft mx-auto max-w-xl overflow-hidden">
      <header className="bg-gradient-to-br from-[#102d53] to-[#1765c0] p-6 text-white">
        <h1 className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${
          p.demo ? "bg-white/15 text-white" : "bg-emerald-100 text-emerald-900"
        }`}>
          {p.demo ? <FileSearch size={17} aria-hidden /> : <ShieldCheck size={17} aria-hidden />}
          {p.demo ? "Demo payment" : "Payment confirmed"}
        </h1>
        <p className="mt-3 text-3xl font-semibold tabular-nums">{inr(p.amount, 2)}</p>
        <p className="mt-2 text-sm text-blue-100">{p.demo ? "No money was transferred." : "Compare the details below with your receipt."}</p>
      </header>
      <div className="p-5">
        <dl className="divide-y divide-line text-sm">
          {fields.map(([label, value]) => value && (
            <div className="flex justify-between gap-4 py-3" key={label}>
              <dt className="shrink-0 text-ink-2">{label}</dt>
              <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
        {p.available ? (
          <button className="btn-pill mt-4 w-full" onClick={() =>
            apiDownload("/pdf/receipt/" + encodeURIComponent(p.id), "receipt-" + p.id.slice(0, 8) + ".pdf")
              .catch(error => toast.error(errMsg(error, "Could not download receipt")))}>
            <Download size={16} /> Download receipt
          </button>
        ) : <p className="text-sm text-ink-2">Waiting for the owner to upload the receipt.</p>}
      </div>
    </article>
  );
}
