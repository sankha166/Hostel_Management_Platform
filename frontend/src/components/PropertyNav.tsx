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
  ["payments", "Payments", CreditCard],
  ["bills", "Bills", Receipt],
  ["report", "Maintenance", Wrench],
  ["compat", "Compatibility", Heart],
  ["edit", "Edit hostel details", Pencil],
  ["settings", "Settings & rules", Settings],
] as const;
export function PropertyNav({ id, close }: { id: string; close?: () => void }) {
  const loc = useLocation(),
    path = "/owner/properties/" + id;
  const tab = loc.pathname.endsWith("/edit") ? "edit" : new URLSearchParams(loc.search).get("tab") || "dashboard";
  const { data: p } = useQuery({ queryKey: ["owner-prop", id], queryFn: () => apiGet<OwnerPropertyDetail>(path) });
  const { data: b } = useQuery({
    queryKey: ["owner-bookings", id],
    queryFn: () => apiGet<Booking[]>("/owner/bookings?property_id=" + id),
    refetchInterval: 20000,
  });
  const n = b?.filter((x) => x.property_id === id && x.status === "new").length;
  return (
    <nav className="h-full overflow-y-auto px-3 py-6 text-sm">
      <Link
        to="/owner/properties"
        onClick={close}
        className="mx-2 flex items-center gap-2 text-ink-2 hover:text-violet-brand"
      >
        <ArrowLeft size={16} />
        All properties
      </Link>
      {p ? (
        <div className="mx-2 my-6 flex items-center gap-3">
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
            <p title={p.name} className="truncate font-semibold">
              {p.name}
            </p>
            <p className="mt-1 truncate text-xs capitalize text-ink-2">
              {p.city} · {p.type}
            </p>
          </div>
        </div>
      ) : (
        <div className="rn-loading my-5 h-12" />
      )}
      {sections.map(([k, label, Icon]) => (
        <Link
          key={k}
          onClick={close}
          aria-current={tab === k ? "page" : undefined}
          className={
            "mb-1 flex items-center gap-3 rounded-lg px-3 py-3 font-medium transition-colors " +
            (tab === k ? "bg-violet-brand text-white shadow-sm" : "text-ink-2 hover:bg-lav-3")
          }
          to={path + (k === "edit" ? "/edit" : "?tab=" + k)}
        >
          <Icon size={17} />
          {label}
          {k === "requests" && !!n && (
            <span className="ml-auto rounded-lg bg-red-500 px-2 text-xs text-white">{n}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}
