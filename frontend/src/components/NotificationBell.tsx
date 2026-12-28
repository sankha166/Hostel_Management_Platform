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
  info: <Info className="h-4 w-4 text-violet-brand" />, success: <CheckCircle2 className="h-4 w-4 text-[#15803D]" />,
  warning: <TriangleAlert className="h-4 w-4 text-[#B45309]" />, danger: <XCircle className="h-4 w-4 text-[#B91C1C]" />,
};

function listenForPreferences(update:()=>void){
  window.addEventListener("rn-alerts",update);
  window.addEventListener("storage",update);
  return ()=>{window.removeEventListener("rn-alerts",update);window.removeEventListener("storage",update)};
}
function useHighlights(){
  return useSyncExternalStore(listenForPreferences,()=>localStorage.getItem("rn_notif")!=="off",()=>true);
}
export function useAlerts(){
  return useQuery({queryKey:["notifications"],queryFn:()=>apiGet<NotificationList>("/notifications"),refetchInterval:20000,staleTime:10000});
}
export function useReadAlert(){
  return useMutation({
    mutationFn:(id:string)=>apiPost(id?"/notifications/"+id+"/read":"/notifications/read-all"),
    onSuccess:()=>queryClient.invalidateQueries({queryKey:["notifications"]}),
  });
}
export function NewDot({label="Unread activity"}:{label?:string}){
  if(!useHighlights())return null;
  return <span className="rn-new-dot" role="img" aria-label={label} title={label}/>;
}
export function ActivityHighlights({propertyId}:{propertyId?:string}){
  const q=useAlerts(),read=useReadAlert(),navigate=useNavigate();
  const alerts=q.data?.items.filter(n=>!n.read&&n.link.startsWith(propertyId?"/owner/properties/"+propertyId+"?":"/owner/"))??[];
  const show=useHighlights();
  if(!show||!alerts.length)return null;
  return <section className="card-soft fin-head my-4 overflow-hidden" aria-label="New activity">
    <div className="flex items-center gap-2 px-4 pt-4"><NewDot/><h2 className="text-sm font-semibold">New activity</h2><span className="fin-tag blue">{alerts.length}</span></div>
    <div className="grid gap-2 p-3 lg:grid-cols-3">{alerts.slice(0,3).map(n=>
      <button key={n.id} onClick={()=>{read.mutate(n.id);navigate(n.link)}} className="flex min-w-0 items-center gap-3 rounded-lg border border-line bg-card p-3 text-left hover:border-blue-400">
        {ICON[n.tone]}<span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{n.title}</span><span className="block truncate text-xs text-ink-2">{n.body}</span></span><span className="text-violet-brand">→</span>
      </button>)}</div>
  </section>
}

export function NotificationBell() {
  const navigate = useNavigate();
  const q=useAlerts(),read=useReadAlert();
  const [open,setOpen]=useState(false);
  const unread=q.data?.unread??0;
  const show=useHighlights();
  return (
    <Popover open={open} onOpenChange={next=>{setOpen(next);if(next)q.refetch()}}>
      <PopoverTrigger className="relative rounded-xl p-2 text-ink-2 transition-colors hover:bg-lav-3" data-testid="header-notifications-button" aria-label="Notifications">
        <Bell className="h-5 w-5" />
        {show && unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#EF4444] px-1 text-[9px] font-bold text-white" data-testid="header-notifications-count">{unread > 9 ? "9+" : unread}</span>}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1.5rem)] rounded-2xl p-0" data-testid="notifications-panel">
        <div className="flex items-center justify-between border-b border-line px-4 py-3"><p className="text-sm font-bold text-ink">Notifications</p>{unread > 0 && <button onClick={() => read.mutate("")} className="text-xs font-semibold text-violet-brand" data-testid="notifications-mark-read">Mark all read</button>}</div>
        <div className="max-h-96 overflow-y-auto">
          {q.isLoading && <Loading label="Loading notifications" layout="rows" className="px-4" />}
          {q.isError&&<button className="p-4 text-sm" onClick={()=>q.refetch()}>Retry loading notifications</button>}
          {q.data&&q.data.items.length===0 && <p className="px-4 py-6 text-center text-sm text-ink-2">You're all caught up.</p>}
          {q.data?.items.map((n) => (
            <button key={n.id} onClick={()=>{if(!n.read)read.mutate(n.id);setOpen(false);if(n.link)navigate(n.link)}} className={cn("flex w-full gap-3 border-b border-line px-4 py-3 text-left transition-colors last:border-0 hover:bg-lav-3", !n.read && "bg-lav-3/60")} data-testid={`notification-${n.id}`}>
              <span className="mt-0.5">{ICON[n.tone]}</span>{!n.read&&<NewDot/>}
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-ink">{n.title}</span>{n.body && <span className="block text-xs text-ink-2">{n.body}</span>}<span className="mt-0.5 block text-[10px] text-ink-2">{fmtDate(n.created_at)}</span></span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
