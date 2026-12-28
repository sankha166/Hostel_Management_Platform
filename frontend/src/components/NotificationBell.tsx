import { toast } from "sonner";
import { Loading } from "@/components/Loading";
import { useState, useSyncExternalStore } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Bell, CheckCircle2, Info, TriangleAlert, XCircle } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import type { NotificationList } from "@/lib/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { queryClient } from "@/lib/queryClient";
import { fmtDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const ICON = {
  info: <Info className="h-4 w-4 text-violet-brand" />,
  success: <CheckCircle2 className="h-4 w-4 text-[#15803D]" />,
  warning: <TriangleAlert className="h-4 w-4 text-[#B45309]" />,
  danger: <XCircle className="h-4 w-4 text-[#B91C1C]" />,
};

function listenForPreferences(update: () => void) {
  window.addEventListener("rn-alerts", update);
  window.addEventListener("storage", update);
  return () => {
    window.removeEventListener("rn-alerts", update);
    window.removeEventListener("storage", update);
  };
}
export function useHighlights() {
  return useSyncExternalStore(
    listenForPreferences,
    () => localStorage.getItem("rn_notif") !== "off",
    () => true,
  );
}
export function useAlerts() {
  return useQuery({
    queryKey: ["notifications"],
    queryFn: () => apiGet<NotificationList>("/notifications"),
    refetchInterval: 20000,
    staleTime: 10000,
  });
}
export function useReadAlert() {
  return useMutation({
    mutationFn: (id: string) => apiPost(id ? "/notifications/" + id + "/read" : "/notifications/read-all"),
    onSuccess: (_, id) => {
      queryClient.setQueryData<NotificationList>(["notifications"], (current) => {
        if (!current) return current;
        const items = current.items.map((n) => (!id || n.id === id ? { ...n, read: true } : n));
        const changed = current.items.find((n) => n.id === id && !n.read);
        const counts = { ...current.stay_counts };
        const tab = changed && stayDestination(changed.link);
        if (tab && counts[tab]) counts[tab]--;
        return {
          items,
          unread: id ? Math.max(0, current.unread - Number(!!changed)) : 0,
          stay_counts: current.stay_counts ? (id ? counts : {}) : undefined,
        };
      });
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: () => toast.error("Couldn’t mark the notification as read. Try again."),
  });
}
const tabs = ["overview", "rent", "bills", "agreement", "report"];

export function stayDestination(link: string) {
  const [path, search] = link.split("#")[0].split("?");
  if (path !== "/student/stay" && path !== "/student/stay/") return;
  const tab = new URLSearchParams(search).get("tab");
  return tab && tabs.includes(tab) ? tab : "overview";
}

export function stayCounts(data?: NotificationList): Record<string, number> {
  if (data?.stay_counts) return data.stay_counts;
  const counts: Record<string, number> = {};
  for (const n of data?.items ?? []) {
    const tab = !n.read && stayDestination(n.link);
    if (tab) counts[tab] = (counts[tab] ?? 0) + 1;
  }
  return counts;
}

export function UnreadBadge({ count, label = "updates" }: { count: number; label?: string }) {
  const enabled = useHighlights();
  if (!enabled || !count) return null;
  const detail = `${count} unread · ${label}`;
  return (
    <span className="rn-unread" role="img" aria-label={detail} title={detail}>
      {count > 99 ? "99+" : count}
    </span>
  );
}

export function StayUpdate({ tab }: { tab: string }) {
  const { data } = useAlerts();
  const read = useReadAlert();
  const enabled = useHighlights();
  const item = data?.items.find((n) => !n.read && stayDestination(n.link) === tab);
  if (!enabled || !item) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-blue-500/10 px-4 py-3 text-sm">
      <Bell size={16} className="text-violet-brand" />
      <div className="min-w-0 flex-1 basis-44 break-words">
        <p className="font-semibold">{item.title}</p>
        <p className="text-xs text-ink-2">{item.body}</p>
      </div>
      <button
        className="text-xs font-semibold text-violet-brand"
        disabled={read.isPending}
        onClick={() => read.mutate(item.id)}
      >
        {read.isPending ? "Updating…" : "Mark as read"}
      </button>
    </div>
  );
}

export function ActivityHighlights({ propertyId }: { propertyId?: string }) {
  const q = useAlerts(),
    read = useReadAlert(),
    navigate = useNavigate();
  const alerts =
    q.data?.items.filter(
      (n) => !n.read && n.link.startsWith(propertyId ? "/owner/properties/" + propertyId + "?" : "/owner/"),
    ) ?? [];
  const show = useHighlights();
  if (!show || !alerts.length) return null;
  return (
    <section className="card-soft fin-head my-4 overflow-hidden" aria-label="New activity">
      <div className="flex items-center gap-2 px-4 pt-4">
        <Bell size={16} />
        <h2 className="text-sm font-semibold">New activity</h2>
        <span className="fin-tag blue">{alerts.length}</span>
      </div>
      <div className="grid gap-2 p-3 lg:grid-cols-3">
        {alerts.slice(0, 3).map((n) => (
          <button
            key={n.id}
            onClick={() => {
              read.mutate(n.id);
              navigate(n.link);
            }}
            className="flex min-w-0 items-center gap-3 rounded-lg border border-line bg-card p-3 text-left hover:border-blue-400"
          >
            {ICON[n.tone]}
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{n.title}</span>
              <span className="block truncate text-xs text-ink-2">{n.body}</span>
            </span>
            <span className="text-violet-brand">→</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function NotificationBell() {
  const navigate = useNavigate();
  const q = useAlerts(),
    read = useReadAlert();
  const [open, setOpen] = useState(false);
  const unread = q.data?.unread ?? 0;
  const show = useHighlights();
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && q.isStale) void q.refetch();
      }}
    >
      <PopoverTrigger
        className="relative rounded-xl p-2 text-ink-2 transition-colors hover:bg-lav-3"
        data-testid="header-notifications-button"
        aria-label={show && unread ? `Notifications, ${unread} unread` : "Notifications"}
      >
        <Bell className="h-5 w-5" />
        {show && unread > 0 && (
          <span
            className="rn-unread absolute -right-0.5 top-0 ring-2 ring-card"
            data-testid="header-notifications-count"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl p-0"
        data-testid="notifications-panel"
      >
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <p className="text-sm font-bold text-ink">Notifications</p>
          {unread > 0 && (
            <button
              onClick={() => read.mutate("")}
              className="text-xs font-semibold text-violet-brand"
              data-testid="notifications-mark-read"
            >
              Mark all read
            </button>
          )}
        </div>
        <div className="max-h-96 overflow-y-auto">
          {q.isLoading && <Loading label="Loading notifications" layout="rows" className="px-4" />}
          {q.isError && (
            <button className="p-4 text-sm" onClick={() => q.refetch()}>
              Retry loading notifications
            </button>
          )}
          {q.data && q.data.items.length === 0 && (
            <p className="px-4 py-6 text-center text-sm text-ink-2">You're all caught up.</p>
          )}
          {q.data?.items.map((n) => (
            <button
              key={n.id}
              onClick={() => {
                if (!n.read) read.mutate(n.id);
                setOpen(false);
                if (n.link) navigate(n.link);
              }}
              className={cn(
                "flex w-full gap-3 border-b border-line px-4 py-3 text-left transition-colors last:border-0 hover:bg-lav-3",
                !n.read && "bg-lav-3/60",
              )}
              data-testid={`notification-${n.id}`}
            >
              <span className="mt-0.5">{ICON[n.tone]}</span>
              {!n.read && show && <span className="text-[11px] font-semibold text-violet-brand">New</span>}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink">{n.title}</span>
                {n.body && <span className="block text-xs text-ink-2">{n.body}</span>}
                <span className="mt-0.5 block text-[10px] text-ink-2">{fmtDate(n.created_at)}</span>
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
