import { Link, NavLink, Navigate, Outlet, useNavigate } from "react-router-dom";
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck, Building2, CreditCard, Heart, Home, LayoutDashboard, LogOut, Menu, MessageSquare,
  PlusSquare, Search, Settings, ShieldCheck, Sparkles, User, Utensils, Wallet, Star, MapPin, ArrowRight,
 Users,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useMe, homeFor } from "@/lib/useMe";
import { FALLBACK_IMG, initials, inr } from "@/lib/format";
import type { PropertyCard, Role } from "@/lib/types";
import { NotificationBell } from "@/components/NotificationBell";
import { ApiError, apiPost } from "@/lib/api";
import { toast } from "sonner";

export function Logo({ light = false, size = "md" }: { light?: boolean; size?: "sm" | "md" }) {
  return (
    <Link to="/" className="flex items-center gap-2" data-testid="brand-logo-link">
      <svg viewBox="0 0 40 40" className={size === "sm" ? "h-8 w-8" : "h-9 w-9"} aria-hidden>
        <path d="M5 19 20 6l15 13" fill="none" stroke={light ? "#fff" : "#7C3AED"} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M10 17v16h20V17" fill="none" stroke={light ? "#fff" : "#7C3AED"} strokeWidth="3.4" strokeLinejoin="round" />
        <path d="M16 33v-9h8v9" fill="none" stroke={light ? "#DDD6FE" : "#C026D3"} strokeWidth="3" strokeLinejoin="round" />
      </svg>
      <span className={cn("font-extrabold leading-[1.05] tracking-tight", size === "sm" ? "text-sm" : "text-[15px]", light ? "text-white" : "text-ink")}>
        Residential <span className={light ? "text-[#C4B5FD]" : "text-violet-brand"}>Nexus</span>
      </span>
    </Link>
  );
}

export function Pill({ tone, children, testid }: { tone: "green" | "amber" | "red" | "violet" | "gray"; children: ReactNode; testid?: string }) {
  const map = {
    green: "bg-[#DCFCE7] text-[#15803D]",
    amber: "bg-[#FEF3C7] text-[#B45309]",
    red: "bg-[#FEE2E2] text-[#B91C1C]",
    violet: "bg-lav-2 text-violet-deep",
    gray: "bg-gray-100 text-gray-600",
  };
  return <span data-testid={testid} className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize", map[tone])}>{children}</span>;
}

export const statusTone = (s: string): "green" | "amber" | "red" | "violet" | "gray" =>
  ({ paid: "green", active: "green", approved: "green", resolved: "green", closed: "gray", delivered: "green",
     pending: "amber", in_progress: "amber", new: "amber", open: "violet", placed: "violet",
     overdue: "red", rejected: "red", suspended: "red", critical: "red", high: "red", medium: "amber", low: "gray",
     waived: "gray", checked_out: "gray", notice_given: "amber", pending_review: "amber", verified: "green", draft: "gray", none: "gray" } as Record<string, "green" | "amber" | "red" | "violet" | "gray">)[s] ?? "gray";

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl" data-testid="page-title">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Empty({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="card-soft flex flex-col items-center justify-center gap-2 px-6 py-12 text-center" data-testid="empty-state">
      <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl bg-lav-2 text-violet-brand">{icon ?? <Sparkles className="h-5 w-5" />}</div>
      <p className="font-bold text-ink">{title}</p>
      {hint && <p className="max-w-sm text-sm text-ink-2">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function StatCard({ label, value, icon, testid, sub }: { label: string; value: ReactNode; icon?: ReactNode; testid: string; sub?: ReactNode }) {
  return (
    <div className="card-soft p-4 sm:p-5" data-testid={testid}>
      <div className="flex items-center gap-2 text-xs font-medium text-ink-2">{icon}{label}</div>
      <div className="mt-2 text-xl font-extrabold tracking-tight text-ink sm:text-[26px]">{value}</div>
      {sub && <div className="mt-1 text-xs text-ink-2">{sub}</div>}
    </div>
  );
}

export function PropertyCardView({ p, wished, onWish, testid }: { p: PropertyCard; wished?: boolean; onWish?: (id: string) => void; testid?: string }) {
  return (
    <div className="card-soft card-hover overflow-hidden" data-testid={testid ?? `property-card-${p.id}`}>
      <div className="relative h-44 overflow-hidden">
        <img src={p.images[0] || FALLBACK_IMG} alt={p.name} className="h-full w-full object-cover transition-transform duration-500 hover:scale-105" loading="lazy" />
        {onWish && (
          <button onClick={() => onWish(p.id)} data-testid={`wishlist-toggle-${p.id}`} aria-label="Save to wishlist"
            className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-xl bg-white/95 shadow-sm transition-transform active:scale-90">
            <Heart className={cn("h-4 w-4", wished ? "fill-[#EF4444] text-[#EF4444]" : "text-ink")} />
          </button>
        )}
        <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-lg bg-white/95 px-2 py-1 text-xs font-bold text-ink shadow-sm">
          <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" /> {p.rating.toFixed(1)}
          <span className="font-medium text-ink-2">({p.reviews_count} reviews)</span>
        </div>
      </div>
      <div className="p-4">
        <h3 className="truncate font-bold text-ink">{p.name}</h3>
        <p className="mt-1 flex items-center gap-1 text-xs text-ink-2"><MapPin className="h-3.5 w-3.5" />{p.city}</p>
        <p className="mt-2 text-lg font-extrabold text-violet-brand">{inr(p.price_from)} <span className="text-xs font-medium text-ink-2">/ month</span></p>
        <div className="mt-2 flex flex-wrap gap-1.5">{p.amenities.slice(0, 3).map((a) => <span key={a} className="chip">{a}</span>)}</div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1.5 truncate text-xs text-ink-2"><User className="h-3.5 w-3.5 shrink-0" />{p.owner_name}</span>
          <Link to={`/property/${p.id}`} className="btn-pill shrink-0 !px-3.5 !py-1.5 !text-xs" data-testid={`view-details-${p.id}`}>View Details <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
      </div>
    </div>
  );
}

type NavItem = { to: string; label: string; icon: ReactNode; end?: boolean };
const NAV: Record<Role, NavItem[]> = {
  student: [
    { to: "/student", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" />, end: true },
    { to: "/explore", label: "Explore Hostels", icon: <Search className="h-4 w-4" /> },
    { to: "/student/stay", label: "My Stay", icon: <Home className="h-4 w-4" /> },
    { to: "/student/smart-match", label: "Smart Match", icon: <Sparkles className="h-4 w-4" /> },
    { to: "/student/roommates", label: "Roommates", icon: <Users className="h-4 w-4" /> },
    { to: "/student/food", label: "Food Delivery", icon: <Utensils className="h-4 w-4" /> },
    { to: "/student/wallet", label: "Wallet", icon: <Wallet className="h-4 w-4" /> },
    { to: "/messages", label: "Messages", icon: <MessageSquare className="h-4 w-4" /> },
    { to: "/student/wishlist", label: "Wishlist", icon: <Heart className="h-4 w-4" /> },
    { to: "/profile", label: "Profile", icon: <User className="h-4 w-4" /> },
    { to: "/settings", label: "Settings", icon: <Settings className="h-4 w-4" /> },
  ],
  owner: [
    { to: "/owner", label: "Overview", icon: <LayoutDashboard className="h-4 w-4" />, end: true },
    { to: "/owner/properties", label: "My Properties", icon: <Building2 className="h-4 w-4" /> },
    { to: "/owner/properties/new", label: "Add Property", icon: <PlusSquare className="h-4 w-4" /> },
    { to: "/owner/payments", label: "Rent Collection", icon: <CreditCard className="h-4 w-4" /> },
    { to: "/messages", label: "Messages", icon: <MessageSquare className="h-4 w-4" /> },
    { to: "/owner/profile", label: "Profile & KYC", icon: <User className="h-4 w-4" /> },
    { to: "/settings", label: "Settings", icon: <Settings className="h-4 w-4" /> },
  ],
  admin: [
    { to: "/admin", label: "Control Center", icon: <ShieldCheck className="h-4 w-4" />, end: true },
    { to: "/owner", label: "Owner View", icon: <Building2 className="h-4 w-4" /> },
    { to: "/explore", label: "Explore Hostels", icon: <Search className="h-4 w-4" /> },
    { to: "/messages", label: "Messages", icon: <MessageSquare className="h-4 w-4" /> },
    { to: "/profile", label: "Profile", icon: <User className="h-4 w-4" /> },
    { to: "/settings", label: "Settings", icon: <Settings className="h-4 w-4" /> },
  ],
};

function SidebarNav({ role, onNavigate }: { role: Role; onNavigate?: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const logout = async () => {
    await apiPost("/auth/logout");
    queryClient.removeQueries({ queryKey: ["me"] });
    navigate("/");
  };
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5"><Logo /></div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {NAV[role].map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} onClick={onNavigate}
            data-testid={`nav-${n.label.toLowerCase().replace(/\s+/g, "-")}`}
            className={({ isActive }) => cn("flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors duration-150",
              isActive ? "bg-lav-2 font-semibold text-violet-brand" : "text-ink-2 hover:bg-lav-3 hover:text-ink")}>
            {n.icon}{n.label}
          </NavLink>
        ))}
      </nav>
      <div className="border-t border-line p-3">
        <button onClick={() => void logout().catch(() => toast.error("Couldn't log out. Please try again."))} data-testid="nav-logout-button"
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-2 transition-colors hover:bg-[#FEE2E2] hover:text-[#B91C1C]">
          <LogOut className="h-4 w-4" /> Logout
        </button>
      </div>
    </div>
  );
}

/** Signed-in shell: role-gated, sidebar on desktop, sheet drawer on mobile. */
export function DashboardLayout({ allow }: { allow?: Role[] }) {
  const { data, isLoading, error } = useMe();
  if (isLoading) return <div className="flex min-h-screen items-center justify-center bg-lav"><div className="h-10 w-10 animate-spin rounded-full border-4 border-lav-2 border-t-violet-brand" /></div>;
  if (error && (!(error instanceof ApiError) || error.status !== 401)) {
    return <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-lav p-6 text-center"><p className="font-bold text-ink">We couldn't reach your account.</p><button className="btn-pill" onClick={() => window.location.reload()}>Try again</button></div>;
  }
  if (!data) return <Navigate to="/login" replace />;
  if (!data.bootstrapped) return <Navigate to="/app" replace />;
  if (allow && !allow.includes(data.profile.role)) return <Navigate to={homeFor(data.profile.role)} replace />;
  return <DashboardInner allow={allow} />;
}

function DashboardInner({ allow }: { allow?: Role[] }) {
  const { data, isLoading, isError } = useMe();
  const [open, setOpen] = useState(false);
  if (isLoading) return <div className="flex min-h-screen items-center justify-center bg-lav"><div className="h-10 w-10 animate-spin rounded-full border-4 border-lav-2 border-t-violet-brand" /></div>;
  if (isError || !data) return <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-lav p-6 text-center"><p className="font-bold text-ink">We couldn't load your account.</p><Link to="/" className="btn-pill">Back home</Link></div>;
  if (!data.bootstrapped) return <Navigate to="/app" replace />;
  const role = data.profile.role;
  if (allow && !allow.includes(role)) return <Navigate to={homeFor(role)} replace />;
  const p = data.profile;
  return (
    <div className="min-h-screen bg-lav">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-white lg:block"><SidebarNav role={role} /></aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 bg-white p-0" data-testid="mobile-nav-sheet">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarNav role={role} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-white/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button className="rounded-xl p-2 text-ink hover:bg-lav-3 lg:hidden" onClick={() => setOpen(true)} data-testid="mobile-menu-button" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
            <div className="lg:hidden"><Logo size="sm" /></div>
            <span className="hidden rounded-full bg-lav-2 px-3 py-1 text-xs font-semibold capitalize text-violet-deep lg:inline" data-testid="role-badge">{role} portal</span>
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell />
            <Link to="/messages" className="hidden rounded-xl p-2 text-ink-2 hover:bg-lav-3 sm:block" data-testid="header-messages-link" aria-label="Messages"><MessageSquare className="h-5 w-5" /></Link>
            <Link to={role === "owner" ? "/owner/profile" : "/profile"} className="flex items-center gap-2 rounded-full p-1 pr-3 hover:bg-lav-3" data-testid="header-profile-link">
              {p.avatar_url ? <img src={p.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" /> :
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-brand text-xs font-bold text-white">{initials(p.full_name)}</span>}
              <span className="hidden flex-col leading-tight sm:flex"><span className="max-w-[140px] truncate text-sm font-semibold text-ink" data-testid="header-user-name">{p.full_name}</span>
                {role === "owner" && <span className={cn("inline-flex items-center gap-1 text-[11px] font-semibold", p.kyc_status === "verified" ? "text-[#15803D]" : "text-[#B45309]")} data-testid="header-kyc-status">{p.kyc_status === "verified" ? <><BadgeCheck className="h-3 w-3" />Verified Host</> : p.kyc_status === "pending" ? "Verification pending" : "Not verified"}</span>}</span>
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-7xl animate-fade-up px-4 py-6 sm:px-6 lg:px-8"><Outlet /></main>
      </div>
    </div>
  );
}
