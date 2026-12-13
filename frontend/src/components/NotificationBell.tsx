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
  info: <Info className="h-4 w-4 text-violet-brand" />, success: <CheckCircle2 className="h-4 w-4 text-[#15803D]" />,
  warning: <TriangleAlert className="h-4 w-4 text-[#B45309]" />, danger: <XCircle className="h-4 w-4 text-[#B91C1C]" />,
};

export function NotificationBell() {
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["notifications"], queryFn: () => apiGet<NotificationList>("/notifications"), refetchInterval: 60_000 });
  const read = useMutation({
    mutationFn: () => apiPost("/notifications/read-all"),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["notifications"] }); queryClient.invalidateQueries({ queryKey: ["me"] }); },
  });
  const unread = q.data?.unread ?? 0;
  return (
    <Popover onOpenChange={(o) => { if (o) queryClient.invalidateQueries({ queryKey: ["me"] }); if (!o && unread) read.mutate(); }}>
      <PopoverTrigger className="relative rounded-xl p-2 text-ink-2 transition-colors hover:bg-lav-3" data-testid="header-notifications-button" aria-label="Notifications">
        <Bell className="h-5 w-5" />
        {unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EF4444] px-1 text-[9px] font-bold text-white" data-testid="header-notifications-count">{unread > 9 ? "9+" : unread}</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 rounded-2xl p-0" data-testid="notifications-panel">
        <div className="flex items-center justify-between border-b border-line px-4 py-3"><p className="text-sm font-bold text-ink">Notifications</p>{unread > 0 && <button onClick={() => read.mutate()} className="text-xs font-semibold text-violet-brand" data-testid="notifications-mark-read">Mark all read</button>}</div>
        <div className="max-h-96 overflow-y-auto">
          {(q.data?.items ?? []).length === 0 && <p className="px-4 py-6 text-center text-sm text-ink-2">You're all caught up.</p>}
          {q.data?.items.map((n) => (
            <button key={n.id} onClick={() => n.link && navigate(n.link)} className={cn("flex w-full gap-3 border-b border-line px-4 py-3 text-left transition-colors last:border-0 hover:bg-lav-3", !n.read && "bg-lav-3/60")} data-testid={`notification-${n.id}`}>
              <span className="mt-0.5">{ICON[n.tone]}</span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{n.title}</span>{n.body && <span className="block text-xs text-ink-2">{n.body}</span>}<span className="mt-0.5 block text-[10px] text-ink-2">{fmtDate(n.created_at)}</span></span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
