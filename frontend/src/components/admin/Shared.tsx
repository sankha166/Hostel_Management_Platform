import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { label } from "@/lib/admin";
export function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="ad-head">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="ad-controls">{children}</div>
    </div>
  );
}
export function Refresh({
  query,
}: {
  query: { isFetching: boolean; refetch: () => unknown; dataUpdatedAt: number };
}) {
  const time = query.dataUpdatedAt
    ? new Date(query.dataUpdatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
    : "";
  return (
    <button
      className="ad-btn"
      disabled={query.isFetching}
      onClick={() => query.refetch()}
      title={time ? "Last updated at " + time : "Refresh"}
      aria-label="Refresh"
    >
      <RefreshCw size={15} className={query.isFetching ? "motion-safe:animate-spin" : ""} />
      <span className="hidden sm:inline">Refresh</span>
    </button>
  );
}
export function State({ value }: { value: string }) {
  const tone = ["approved", "paid", "active", "verified", "resolved", "closed"].includes(value)
    ? "green"
    : ["suspended", "overdue", "rejected", "critical", "high", "open"].includes(value)
      ? "rose"
      : ["pending_review", "pending", "new", "medium", "invited"].includes(value)
        ? "orange"
        : value === "admin"
          ? "purple"
          : "blue";
  return (
    <span className="ad-tag" data-tone={tone}>
      {label(value)}
    </span>
  );
}
export function Retry({ retry }: { retry: () => unknown }) {
  return (
    <div role="alert" className="ad-panel p-6 text-sm">
      Couldn’t load the latest data.{" "}
      <button onClick={() => retry()} className="underline">
        Try again
      </button>
    </div>
  );
}
