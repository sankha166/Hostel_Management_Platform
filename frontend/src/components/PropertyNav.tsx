import { Loading } from "@/components/Loading";
import { useAlerts, NewDot } from "./NotificationBell";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  LayoutDashboard,
  Bed,
  Users,
  MessageSquare,
  CreditCard,
  Receipt,
  Wrench,
  Heart,
  Pencil,
  Settings,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import type { OwnerPropertyDetail, Booking } from "@/lib/types";
import { FALLBACK_IMG } from "@/lib/format";

export const sections = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["rooms", "Rooms & beds", Bed],
  ["tenants", "Tenants", Users],
  ["requests", "Requests", MessageSquare],
  ["payments", "Payments & Payouts", CreditCard],
  ["bills", "Bills", Receipt],
  ["report", "Maintenance", Wrench],
  ["compat", "Compatibility", Heart],
  ["edit", "Edit hostel details", Pencil],
  ["settings", "Settings & rules", Settings],
] as const;
export function PropertyNav({ id, close }: { id: string; close?: () => void }) {
  const alerts=useAlerts().data?.items.filter(n=>!n.read)??[];
  const loc = useLocation(),
    path = "/owner/properties/" + id;
  const tab = loc.pathname.endsWith("/edit")
    ? "edit"
    : new URLSearchParams(loc.search).get("tab") || "dashboard";
  const { data: p, isLoading } = useQuery({
    queryKey: ["owner-prop", id],
    queryFn: () => apiGet<OwnerPropertyDetail>(path),
  });
  const { data: b } = useQuery({
    queryKey: ["owner-bookings", id],
    queryFn: () => apiGet<Booking[]>("/owner/bookings?property_id=" + id),
    refetchInterval: 20000,
  });
  const n = b?.filter((x) => x.property_id === id && (x.status === "new"||x.status==="holding"&&x.deposit_paid)).length;
  return (
    <nav className="flex-1 overflow-y-auto px-2.5 text-[13px]">
      <Link
        to="/owner/properties" title="All properties" aria-label="All properties"
        onClick={close}
        className="mx-2 flex items-center gap-2 text-[#c2d5e9] hover:text-white"
      >
        <ArrowLeft size={16} />
        <span className="rn-side-label">All properties</span>
      </Link>
      {p ? (
        <div className="rn-side-property mx-2 my-6 flex items-center gap-3" title={p.name}>
          <div className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-lav-2 text-violet-brand">
            <Bed size={20} />
            {p.images[0] && (
              <img
                className="absolute inset-0 size-11 object-cover"
                onError={(e) => (e.currentTarget.hidden = true)}
                src={p.images[0]}
                alt=""
              />
            )}
          </div>
          <div className="min-w-0">
            <p title={p.name} className="truncate font-semibold text-white">
              {p.name}
            </p>
            <p className="mt-1 truncate text-xs capitalize text-[#aac6e5]">
              {p.city} · {p.type}
            </p>
          </div>
        </div>
      ) : isLoading ? (
        <Loading label="Loading property" layout="row" className="rn-side-label mx-2 my-6" />
      ) : null}
      {sections.map(([k, label, Icon]) => (
        <Link
          key={k} title={label} aria-label={label}
          onClick={close}
          aria-current={tab === k ? "page" : undefined}
          className={[
            "mb-1",
            "group relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1 text-[13px] font-medium leading-5 transition-colors duration-150",
            tab === k
              ? "bg-[#1765c0] font-semibold text-white before:absolute before:left-0 before:top-1/2 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-r-full before:bg-[#f2a34f]"
              : "text-[#c2d5e9] hover:bg-white/10 hover:text-white",
          ].join(" ")}
          to={path + (k === "edit" ? "/edit" : "?tab=" + k)}
        >
          <span
            className={[
              "flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors",
              tab === k
                ? "bg-white/15 text-white"
                : "text-[#aac6e5] group-hover:text-white",
            ].join(" ")}
          >
            <Icon size={16} />
          </span>
          <span className="rn-side-label">{label}</span>
          {alerts.some(n=>n.link.startsWith(path+"?")&&(k==="dashboard"||n.link.includes("tab="+k)))&&<NewDot/>}
          {k === "requests" && !!n && (
            <span className="rn-side-badge ml-auto rounded-lg bg-red-500 px-2 text-xs text-white">{n}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}
