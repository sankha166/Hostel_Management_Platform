import { cn } from "@/lib/utils";

export function LoadingPage({ label = "Loading your dashboard" }: { label?: string }) {
  return (
    <main className="rn-loading-page" role="status">
      <div className="rn-loading-logo" aria-hidden="true">
        <span className="rn-spinner" />
      </div>
      <strong>
        Residential <span>Nexus</span>
      </strong>
      <span>{label}…</span>
    </main>
  );
}

function Block({ className }: { className: string }) {
  return <div className={cn("rn-placeholder shrink-0 rounded-lg", className)} />;
}

function Summary({ photo = false }: { photo?: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <Block className={photo ? "size-16 sm:w-24" : "size-10 rounded-full"} />
      <div className="min-w-0 flex-1 space-y-2">
        <Block className="h-3.5 w-2/3 max-w-56" />
        <Block className="h-2.5 w-5/6 max-w-72" />
      </div>
    </div>
  );
}

function Rows({ count = 3, columns = false }: { count?: number; columns?: boolean }) {
  return (
    <div className="divide-y divide-line">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-4 py-3">
          <Summary />
          {columns && (
            <>
              <Block className="hidden h-3 w-1/5 sm:block" />
              <Block className="hidden h-3 w-1/6 md:block" />
            </>
          )}
          <Block className="h-6 w-16" />
        </div>
      ))}
    </div>
  );
}

function Fields() {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="space-y-2">
          <Block className={i % 2 ? "h-3 w-1/3" : "h-3 w-2/5"} />
          <Block className="h-10 w-full" />
        </div>
      ))}
    </div>
  );
}

function Metrics({ portfolio = false }: { portfolio?: boolean }) {
  return (
    <div className={cn("grid grid-cols-2 gap-3", portfolio ? "md:grid-cols-3 xl:grid-cols-6" : "lg:grid-cols-4")}>
      {Array.from({ length: portfolio ? 6 : 4 }, (_, i) => (
        <div key={i} className="card-soft min-w-0 space-y-3 p-4">
          <div className="flex items-center justify-between gap-2">
            <Block className="h-3 w-1/2" />
            <Block className="size-7" />
          </div>
          <Block className="h-5 w-3/5" />
          <Block className="h-2.5 w-2/5" />
        </div>
      ))}
    </div>
  );
}

function Chart() {
  return (
    <div className="card-soft space-y-4 p-5">
      <Block className="h-4 w-2/5" />
      <Block className="h-3 w-1/4" />
      <Block className="h-48 w-full" />
    </div>
  );
}

function Activity() {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Block className="h-4 w-44" />
        <Block className="h-9 w-52" />
      </div>
      <Metrics />
      <div className="grid gap-3 md:grid-cols-[1.9fr_1fr]">
        <Chart />
        <div className="card-soft space-y-4 p-5">
          <Block className="h-4 w-1/2" />
          <div className="flex items-center gap-4">
            <Block className="size-24 rounded-full" />
            <Block className="h-5 w-1/3" />
          </div>
          <Block className="h-3 w-full" />
          <Block className="h-3 w-5/6" />
          <Block className="h-3 w-3/4" />
        </div>
      </div>
      <Block className="h-14 w-full" />
    </div>
  );
}

function Ledger() {
  return (
    <div className="card-soft px-4 py-2">
      <Block className="my-3 h-5 w-1/3" />
      <Rows count={4} columns />
    </div>
  );
}

function Listings({ explore = false }: { explore?: boolean }) {
  return (
    <div className={explore ? "grid gap-4" : "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5"}>
      {Array.from({ length: explore ? 2 : 3 }, (_, i) => (
        <div
          key={i}
          className={cn(
            "card-soft flex min-w-0 overflow-hidden",
            explore ? "flex-col md:min-h-[260px] md:flex-row" : "min-h-[270px] sm:min-h-[300px]",
          )}
        >
          <Block
            className={
              explore ? "aspect-[1.05/1] w-full rounded-none md:aspect-auto md:w-[28%]" : "w-2/5 rounded-none"
            }
          />
          <div className="flex min-h-52 min-w-0 flex-1 flex-col gap-4 p-4">
            <Block className="h-5 w-4/5" />
            <Block className="h-3 w-1/2" />
            <div className="flex gap-2">
              <Block className="h-5 w-1/3" />
              <Block className="h-5 w-2/5" />
            </div>
            <Block className="h-3 w-2/3" />
            <Block className="mt-auto h-8 w-3/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

function Bubbles() {
  return (
    <div className="flex flex-col gap-5 p-2">
      <Block className="mx-auto h-3 w-24" />
      <Block className="h-14 w-[58%]" />
      <Block className="h-12 w-2/5 self-end" />
      <Block className="h-16 w-1/2" />
    </div>
  );
}

function Inbox({ thread = false }: { thread?: boolean }) {
  return (
    <div className="card-soft grid h-[calc(100dvh-175px)] min-h-[400px] overflow-hidden md:grid-cols-[minmax(250px,32%)_1fr]">
      <div className={cn("min-w-0 p-4 md:border-r md:border-line", thread && "hidden md:block")}>
        <Block className="mb-4 h-4 w-1/3" />
        <Block className="mb-3 h-10 w-full" />
        <Rows count={4} />
      </div>
      <div className={cn("min-w-0 flex-col gap-5 p-4", thread ? "flex" : "hidden md:flex")}>
        <div>
          <Summary />
        </div>
        <Bubbles />
        <Block className="mt-auto h-11 w-full" />
      </div>
    </div>
  );
}

function Stay() {
  return (
    <div className="space-y-5">
      <Block className="h-10 w-full" />
      <div className="card-soft space-y-5 p-5">
        <div className="flex flex-col gap-5 sm:flex-row">
          <Block className="h-40 w-full sm:w-1/3" />
          <div className="flex-1 space-y-4">
            <Block className="h-5 w-24" />
            <Block className="h-6 w-3/4" />
            <Block className="h-3 w-1/2" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Block key={i} className="h-11 w-full" />
          ))}
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
        <Ledger />
        <div className="card-soft p-5">
          <Summary />
        </div>
      </div>
    </div>
  );
}

// The caller knows the eventual layout. No placeholders carry example data or accept input.
const layouts = {
  matches: () => (
    <div className="grid gap-4 lg:grid-cols-2">
      {[0, 1].map((i) => (
        <div className="card-soft space-y-5 p-5" key={i}>
          <Summary photo />
          <Block className="h-3 w-3/4" />
        </div>
      ))}
    </div>
  ),
  quiz: () => (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr]">
      <div className="card-soft p-5">
        <Fields />
      </div>
      <div className="card-soft px-5">
        <Rows />
      </div>
    </div>
  ),
  activity: () => <Activity />,
  dashboard: () => (
    <div className="space-y-4">
      <div className="card-soft p-3">
        <Summary photo />
      </div>
      <Activity />
    </div>
  ),
  stay: () => <Stay />,
  metrics: () => <Metrics portfolio />,
  portfolio: () => (
    <div className="grid gap-5 lg:grid-cols-2">
      <Chart />
      <Ledger />
    </div>
  ),
  ledger: () => <Ledger />,
  payments: () => (
    <div className="space-y-5">
      <div className="flex justify-between gap-3">
        <Block className="h-10 w-2/5 max-w-72" />
        <Block className="h-10 w-1/3 max-w-56" />
      </div>
      <Metrics />
      <div className="grid gap-4 xl:grid-cols-[1.75fr_1fr]">
        <Chart />
        <div className="card-soft p-4">
          <Rows />
        </div>
      </div>
      <Ledger />
    </div>
  ),
  wallet: () => (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <Block className="h-52 w-full" />
        <div className="card-soft px-5">
          <Rows />
        </div>
      </div>
      <Ledger />
    </div>
  ),
  properties: () => <Listings />,
  explore: () => <Listings explore />,
  map: () => <Block className="h-[420px] w-full sm:h-[520px]" />,
  property: () => (
    <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
      <div className="space-y-5">
        <Block className="h-64 w-full sm:h-96" />
        <div className="card-soft p-5">
          <Summary />
          <Rows count={2} />
        </div>
      </div>
      <div className="card-soft space-y-5 p-5">
        <Block className="h-7 w-1/3" />
        <Fields />
        <Block className="h-11 w-full" />
      </div>
    </div>
  ),
  profile: () => (
    <div className="space-y-5">
      <Summary />
      <Fields />
    </div>
  ),
  fields: () => <Fields />,
  rows: () => <Rows />,
  row: () => <Summary />,
  inbox: () => <Inbox />,
  thread: () => <Inbox thread />,
  messages: () => <Bubbles />,
  document: () => <Block className="h-full min-h-24 w-full" />,
  receipt: () => (
    <div className="card-soft overflow-hidden">
      <Block className="h-40 w-full rounded-none" />
      <div className="p-5">
        <Rows count={5} />
      </div>
    </div>
  ),
  button: () => <Block className="h-11 w-full" />,
  categories: () => (
    <div className="flex gap-3 overflow-hidden">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Block key={i} className="h-20 w-20" />
      ))}
    </div>
  ),
  cooks: () => (
    <div className="grid gap-3 sm:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="card-soft p-3">
          <Summary />
        </div>
      ))}
    </div>
  ),
  menu: () => (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="card-soft overflow-hidden">
          <Block className="h-32 w-full rounded-none" />
          <div className="space-y-2 p-3">
            <Block className="h-4 w-4/5" />
            <Block className="h-3 w-2/3" />
            <div className="flex items-center justify-between">
              <Block className="h-4 w-1/4" />
              <Block className="h-7 w-14" />
            </div>
          </div>
        </div>
      ))}
    </div>
  ),
};

export function Loading({
  label,
  layout,
  className,
}: {
  label: string;
  layout: keyof typeof layouts;
  className?: string;
}) {
  const Placeholder = layouts[layout];
  return (
    <div role="status" className={cn("min-w-0", className)}>
      <span className="sr-only">{label}…</span>
      <div aria-hidden="true" className="rn-skeleton">
        <Placeholder />
      </div>
    </div>
  );
}
