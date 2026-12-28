/** The surrounding action or status supplies the accessible label. */
export function Spinner({ className = "", inverse = false }: { className?: string; inverse?: boolean }) {
  return <span aria-hidden="true" className={`rn-spinner ${inverse ? "rn-spinner-inverse" : ""} ${className}`} />;
}

export function Loading({ label, className = "", compact = false }: {
  label: string;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div role="status" className={`flex items-center justify-center gap-3 text-sm font-medium text-ink-2 ${className}`}>
      <Spinner className={compact ? "text-base" : "text-2xl"} />
      <span className={compact ? "sr-only" : undefined}>{label}…</span>
    </div>
  );
}

export function LoadingPage({ label = "Loading your dashboard" }: { label?: string }) {
  return (
    <main className="rn-loading-page" role="status">
      <div className="rn-loading-logo" aria-hidden="true"><Spinner /></div>
      <strong>Residential <span>Nexus</span></strong>
      <span>{label}…</span>
    </main>
  );
}
