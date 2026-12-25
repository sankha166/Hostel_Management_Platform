import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, CreditCard, Gem, ReceiptText } from "lucide-react";
import { PageHeader } from "@/components/shell";

export function Subscription({ owner = false }: { owner?: boolean }) {
  const title = owner ? "Billing" : "Nexus Plus";
  const Icon = owner ? CreditCard : Gem;
  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        subtitle={owner ? "Your Residential Nexus subscription" : "Student membership"}
      />
      <section className="card-soft overflow-hidden">
        <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-blue-600/10 via-indigo-500/5 to-transparent p-6">
          <span className="grid size-12 place-items-center rounded-lg bg-blue-600 text-white">
            <Icon />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold">{owner ? "Owner subscription" : title}</h2>
            <p className="text-sm text-ink-2">Plan selection and renewals will be available here.</p>
          </div>
          <span className="rounded-lg bg-blue-50 px-3 py-1 text-xs font-medium text-blue-800">
            Coming soon
          </span>
        </div>
        <div className="grid gap-6 p-6 sm:grid-cols-2">
          <div>
            <CalendarDays className="mb-3 text-teal-600" size={20} />
            <h3 className="font-semibold">Renewals</h3>
            <p className="mt-1 text-sm text-ink-2">
              No subscription charges are scheduled through this preview.
            </p>
          </div>
          <div>
            <ReceiptText className="mb-3 text-indigo-500" size={20} />
            <h3 className="font-semibold">Subscription invoices</h3>
            <p className="mt-1 text-sm text-ink-2">
              Invoices will appear here when subscription billing starts.
            </p>
          </div>
        </div>
      </section>
      <Link
        className="inline-flex items-center gap-2 text-sm font-semibold text-violet-brand hover:underline"
        to={owner ? "/owner/payments" : "/student/stay?tab=rent"}
      >
        {owner ? "View tenant rent collections" : "View my rent payments"} <ArrowRight size={16} />
      </Link>
    </div>
  );
}
