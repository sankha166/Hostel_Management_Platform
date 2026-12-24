import {PropertyNav} from "./PropertyNav"
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck, Gem, ReceiptText, Building2, CreditCard, Heart, Home, LayoutDashboard, LogOut, Menu, MessageSquare,
  PlusSquare, Search, Settings, ShieldCheck, Sparkles, User, Utensils, Wallet, Star, MapPin, ArrowRight,
 Users,
 ChevronRight,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useMe, homeFor } from "@/lib/useMe";
import { FALLBACK_IMG, initials, inr } from "@/lib/format";
import type { PropertyCard, Role } from "@/lib/types";
import { NotificationBell } from "@/components/NotificationBell";
import { ApiError, apiPost } from "@/lib/api";
import { toast } from "sonner";

export function Logo({
  light = false,
  blueBrand = false,
  size = "md",
}: {
  light?: boolean;
  blueBrand?: boolean;
  size?: "sm" | "md";
}) {
  const iconClass = size === "sm" ? "h-6 w-6" : "h-8 w-8";

  return (
    <Link
      to="/"
      className="flex items-center gap-2"
      data-testid="brand-logo-link"
    >
      <img
        src="/favicon.png"
        onError={e=>{e.currentTarget.hidden=true}}
        alt="Residential Nexus logo"
        className={`${iconClass} shrink-0 rounded-md object-contain`}
      />
      <span
        className={cn(
          "font-extrabold leading-[1.05] tracking-tight",
          size === "sm" ? "text-base" : "text-xl",
          blueBrand && "text-[#152338]",
        )}
      >
        Residential{" "}
        <span className={blueBrand ? "text-[#1765C0]" : light ? "text-[#DBEAFE]" : "text-violet-brand"}>
          Nexus
        </span>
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
  return <span data-testid={testid} className={cn("inline-flex items-center rounded-lg px-2.5 py-0.5 text-[11px] font-semibold capitalize", map[tone])}>{children}</span>;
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
      {icon ? (
        <div className="mb-2 flex items-center justify-center">{icon}</div>
      ) : (
        <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-xl bg-lav-2 text-violet-brand">
          <Sparkles className="h-5 w-5" />
        </div>
      )}
      <p className="font-bold text-ink">{title}</p>
      {hint && <p className="max-w-sm text-sm text-ink-2">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function StatCard({ label, value, icon, testid, sub }: { label: string; value: ReactNode; icon?: ReactNode; testid: string; sub?: ReactNode }) {
  return (
    <div className="card-soft rn-stat p-4 sm:p-5" data-testid={testid}>
      <div className="flex items-center gap-2 text-xs font-medium text-ink-2">{icon}{label}</div>
      <div className="mt-2 text-xl font-extrabold tracking-tight text-ink sm:text-[26px]">{value}</div>
      {sub && <div className="mt-1 text-xs text-ink-2">{sub}</div>}
    </div>
  );
}

function propertyMapsUrl(p: PropertyCard): string {
  if (p.lat != null && p.lng != null) {
    return `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`;
  }
  const query = [p.name, p.address, p.city, p.pincode].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function PropertyCardView({ p, wished, onWish, testid, landing }: { landing?: boolean; p: PropertyCard; wished?: boolean; onWish?: (id: string) => void; testid?: string }) {
  return (
    <div
      className={cn("card-soft card-hover flex overflow-hidden rounded-lg bg-white", landing ? "min-h-[270px] sm:min-h-[300px]" : "h-[270px] border border-[#DCE5EF] sm:h-[300px]")}
      data-testid={testid ?? `property-card-${p.id}`}
    >
      {/* Left 40% Full-Height Image */}
      <div className="relative w-[40%] shrink-0 overflow-hidden">
        <img
          src={p.images[0] || FALLBACK_IMG}
          alt={p.name}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 hover:scale-105"
          loading="lazy"
        />
      </div>

      {/* Right 60% Details */}
      <div className="flex min-w-0 flex-1 flex-col justify-between p-3.5 sm:p-4">
        {/* Top: Title + Heart + Rating + City */}
        <div>
          <div className="flex items-start justify-between gap-2">
            <div className={cn("flex min-w-0 gap-y-1", landing ? "flex-col items-start" : "flex-wrap items-center gap-x-2")}>
              <h3 className={cn("line-clamp-2 text-[15px] font-bold leading-snug text-[#17375F]", landing && "min-h-[2lh] break-words")}>{p.name}</h3>
              {p.status === "active" && <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700" title="Approved property listing"><BadgeCheck className="h-3 w-3" />Verified</span>}
            </div>
            {onWish && (
              <button
                onClick={() => onWish(p.id)}
                data-testid={`wishlist-toggle-${p.id}`}
                aria-label="Save to wishlist"
                className="shrink-0 p-0.5 text-[#1765C0] transition-transform active:scale-90"
              >
                <Heart className={cn("h-4 w-4", wished ? "fill-[#EF4444] text-[#EF4444]" : "text-[#1765C0]")} />
              </button>
            )}
          </div>

          <div className="mt-1.5 flex items-center gap-1 text-xs font-bold text-[#17375F]">
            <a href={propertyMapsUrl(p)} target="_blank" rel="noreferrer" aria-label={`View ${p.name} on Google Maps`} title="View on Google Maps" className="mr-1 inline-flex shrink-0 items-center justify-center rounded-md p-1 text-[#1765C0] hover:bg-[#EFF5FC]" data-testid={`property-map-link-${p.id}`}>
              <MapPin className="h-3.5 w-3.5" />
            </a>
            <Star className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />
            <span>{p.rating.toFixed(1)}</span>
            <span className="font-normal text-[#667B93]">({p.reviews_count} reviews)</span>
          </div>

          <p className="mt-1 flex items-center gap-1 truncate text-xs text-[#667B93]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#1765C0]" />
            <span className="truncate">{p.city}</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-medium">
            {p.occupancy_types.slice(0, 2).map((occupancy) => <span key={occupancy} className="rounded-md border border-[#DCE5EF] px-2 py-0.5 capitalize text-[#3D5A78]">{occupancy} sharing</span>)}
            {p.meals_available && <span className="rounded-md border border-[#F9D7B5] bg-[#FFF4E8] px-2 py-0.5 text-[#A95108]">Meals available</span>}
            {p.beds_available > 0 && <span className={cn("rounded-md px-2 py-0.5", p.beds_available <= 2 ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700")}>{p.beds_available <= 2 ? `Only ${p.beds_available} bed${p.beds_available === 1 ? "" : "s"} left` : `${p.beds_available} beds available`}</span>}
          </div>
        </div>

        {/* Bottom: Price + Amenities + View Details Button */}
        <div>
          <p className="text-base font-extrabold text-[#17375F]">
            {inr(p.price_from)}{" "}
            <span className="text-[11px] font-normal text-[#667B93]">/ month</span>
          </p>

          <div className="mt-2 flex items-end justify-between gap-2">
            <p className="line-clamp-2 text-[11px] leading-tight text-[#667B93]">
              {p.amenities.slice(0, 3).join(" · ")}
            </p>
            <Link
              to={`/property/${p.id}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1765C0] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#12529C]"
              data-testid={`view-details-${p.id}`}
            >
              View Details<ChevronRight className="h-3 w-3" />
            </Link>
          </div>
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
    { to: "/student/nexus-plus", label: "Nexus Plus", icon: <Gem className="h-4 w-4" /> },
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
    { to: "/owner/billing", label: "Billing", icon: <ReceiptText className="h-4 w-4" /> },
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
  const selected=useLocation().pathname.match(/^\/owner\/properties\/([^/]+)(?:\/edit)?\/?$/)?.[1];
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
      {selected&&selected!=="new"?<PropertyNav id={selected} close={onNavigate}/>:<nav className="flex-1 space-y-1 overflow-y-auto px-2.5">
        {NAV[role].map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} onClick={onNavigate}
            data-testid={`nav-${n.label.toLowerCase().replace(/\s+/g, "-")}`}
            className={({ isActive }) => cn("group relative flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1 text-[13px] font-medium leading-5 transition-colors duration-150",
              isActive
                ? "bg-[#F2F5F9] font-semibold text-[#111827] before:absolute before:left-0 before:top-1/2 before:h-4 before:w-[3px] before:-translate-y-1/2 before:rounded-r-full before:bg-[#1765E8] dark:bg-[#101A28] dark:text-[#E8F0FC] dark:before:bg-[#60A5FA]"
                : "text-[#4B5563] hover:bg-[#F8FAFC] hover:text-[#111827] dark:text-[#A8B6C8] dark:hover:bg-[#0B1420] dark:hover:text-[#E8F0FC]")}>
            {({ isActive }) => (
              <>
                <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors",
                  isActive
                    ? "bg-white text-[#1765E8] shadow-sm dark:bg-[#16243A] dark:text-[#60A5FA]"
                    : "text-[#6B7280] group-hover:text-[#1765E8] dark:text-[#A8B6C8] dark:group-hover:text-[#93C5FD]")}>
                  {n.icon}
                </span>
                <span className="truncate">{n.label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>}
      <div className="border-t border-line p-3">
        <button onClick={() => void logout().catch(() => toast.error("Couldn't log out. Please try again."))} data-testid="nav-logout-button"
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-ink-2 transition-colors hover:bg-[#FEE2E2] hover:text-[#B91C1C]">
          <LogOut className="h-4 w-4" /> Logout
        </button>
      </div>
    </div>
  );
}

/** Signed-in shell: role-gated, sidebar on desktop, sheet drawer on mobile. */
export function DashboardLayout({ allow }: { allow?: Role[] }) {
  const { data, isLoading, error } = useMe();
  const location = useLocation();
  if (isLoading) return <div className="app-page-background flex min-h-screen items-center justify-center bg-lav"><div role="status" aria-label="Loading dashboard" className="rn-loading h-2 w-48" /></div>;
  if (error && (!(error instanceof ApiError) || error.status !== 401)) {
    return <div className="app-page-background flex min-h-screen flex-col items-center justify-center gap-3 bg-lav p-6 text-center"><p className="font-bold text-ink">We couldn't reach your account.</p><button className="btn-pill" onClick={() => window.location.reload()}>Try again</button></div>;
  }
  if (!data) {
    const redirect = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirect)}`} state={{ backgroundLocation: { pathname: "/", search: "", hash: "" } }} replace />;
  }
  if (!data.bootstrapped) return <Navigate to="/app" replace />;
  if (allow && !allow.includes(data.profile.role)) return <Navigate to={homeFor(data.profile.role)} replace />;
  return <DashboardInner allow={allow} />;
}

function DashboardInner({ allow }: { allow?: Role[] }) {
  const [width,setWidth]=useState(256)
  const resize=(v:number)=>setWidth(Math.min(380,Math.max(216,v)))
  const { data, isLoading, isError } = useMe();
  const [open, setOpen] = useState(false);
  if (isLoading) return <div className="app-page-background flex min-h-screen items-center justify-center bg-lav"><div role="status" aria-label="Loading dashboard" className="rn-loading h-2 w-48" /></div>;
  if (isError || !data) return <div className="app-page-background flex min-h-screen flex-col items-center justify-center gap-3 bg-lav p-6 text-center"><p className="font-bold text-ink">We couldn't load your account.</p><Link to="/" className="btn-pill">Back home</Link></div>;
  if (!data.bootstrapped) return <Navigate to="/app" replace />;
  const role = data.profile.role;
  if (allow && !allow.includes(role)) return <Navigate to={homeFor(role)} replace />;
  const p = data.profile;
  return (
    <div className="app-page-background min-h-screen bg-lav" style={{"--nav-width":width+"px"} as React.CSSProperties}>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[var(--nav-width)] border-r border-line bg-white lg:block"><SidebarNav role={role} />
      <div role="separator" tabIndex={0} aria-label="Resize navigation" aria-orientation="vertical" aria-valuemin={216} aria-valuemax={380} aria-valuenow={width}
        className="absolute inset-y-0 -right-1 w-2 cursor-col-resize touch-none hover:bg-blue-400/20 focus-visible:bg-blue-400/30"
        onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))resize(e.clientX)}} onDoubleClick={()=>resize(256)}
        onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();resize(width+(e.key==="ArrowLeft"?-12:12))}}}/>
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72 bg-white p-0" data-testid="mobile-nav-sheet">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarNav role={role} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="dashboard-content lg:pl-[var(--nav-width)]">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-white/85 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button className="rounded-lg p-2 text-ink hover:bg-lav-3 lg:hidden" onClick={() => setOpen(true)} data-testid="mobile-menu-button" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
            <div className="lg:hidden"><Logo size="sm" /></div>
            <span className="hidden rounded-lg bg-lav-2 px-3 py-1 text-xs font-semibold capitalize text-violet-deep lg:inline" data-testid="role-badge">{role} portal</span>
          </div>
          <div className="flex items-center gap-2">
            <NotificationBell />
            <Link to="/messages" className="hidden rounded-lg p-2 text-ink-2 hover:bg-lav-3 sm:block" data-testid="header-messages-link" aria-label="Messages"><MessageSquare className="h-5 w-5" /></Link>
            <Link to={role === "owner" ? "/owner/profile" : "/profile"} className="flex items-center gap-2 rounded-lg p-1 pr-3 hover:bg-lav-3" data-testid="header-profile-link">
              {p.avatar_url ? <img src={p.avatar_url} alt="" className="h-8 w-8 rounded-lg object-cover" /> :
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-brand text-xs font-bold text-white">{initials(p.full_name)}</span>}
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
