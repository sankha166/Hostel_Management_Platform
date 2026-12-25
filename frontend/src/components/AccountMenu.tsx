import { useState } from "react";
import { Link } from "react-router-dom";
import { BadgeCheck, ChevronDown, CircleHelp, Gem, LayoutDashboard, LogOut, Settings, UserRound } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { apiPost } from "@/lib/api";
import { initials } from "@/lib/format";
import type { Profile } from "@/lib/types";
import { homeFor } from "@/lib/useMe";
import { cn } from "@/lib/utils";

function Avatar({ profile }: { profile: Profile }) {
  const [failed, setFailed] = useState("");
  return (
    <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-violet-brand text-xs font-semibold text-white">
      {profile.avatar_url && failed !== profile.avatar_url
        ? <img src={profile.avatar_url} alt="" className="size-full object-cover" onError={() => setFailed(profile.avatar_url)} />
        : initials(profile.full_name)}
    </span>
  );
}

function Status({ profile }: { profile: Profile }) {
  const host = profile.role === "owner";
  if (profile.kyc_status === "verified") {
    return <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400" data-testid="header-kyc-status">
      <BadgeCheck size={13} />{host ? "Verified Host" : "Verified"}
    </span>;
  }
  if (!host) return <span className="capitalize text-ink-2">{profile.role}</span>;
  return <span className="text-amber-700 dark:text-amber-400" data-testid="header-kyc-status">
    {profile.kyc_status === "pending" ? "Verification pending" : profile.kyc_status === "rejected" ? "Review required" : "Not verified"}
  </span>;
}

export function useLogout() {
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    try {
      await apiPost("/auth/logout");
      // Start a fresh session without retaining private dashboard queries.
      window.location.replace("/");
    } catch {
      setBusy(false);
      toast.error("Couldn't log out. Please try again.");
    }
  }
  return { busy, logout };
}

export function AccountMenu({ profile, publicPage = false, overlay = false, onOpen }: {
  profile: Profile;
  publicPage?: boolean;
  overlay?: boolean;
  onOpen?: () => void;
}) {
  const { busy, logout } = useLogout();
  const owner = profile.role === "owner";
  const links = [
    ...(publicPage ? [{ label: "Dashboard", to: homeFor(profile.role), icon: LayoutDashboard }] : []),
    ...(profile.role === "admin" ? [] : [{ label: "Upgrade plan", to: owner ? "/owner/billing" : "/student/nexus-plus", icon: Gem }]),
    { label: owner ? "Profile & KYC" : "Profile", to: owner ? "/owner/profile" : "/profile", icon: UserRound },
    { label: "Settings", to: "/settings", icon: Settings },
    { label: "Help & Support", to: "/about#help", icon: CircleHelp },
  ];
  const row = "cursor-pointer gap-3 rounded-lg px-3 py-2.5 font-medium transition-colors data-highlighted:bg-lav-3";
  return (
    <DropdownMenu onOpenChange={open => { if (open) onOpen?.(); }}>
      <DropdownMenuTrigger
        data-testid="header-profile-button" aria-label={`Account menu for ${profile.full_name}`} disabled={busy}
        className={cn("group flex shrink-0 items-center gap-2 rounded-lg p-1 text-left transition-colors focus-visible:outline-2 focus-visible:outline-violet-brand sm:pr-2", overlay ? "text-white  bg-white/15 hover:bg-white/25" : "text-ink hover:bg-lav-3")}
      >
        <Avatar profile={profile} />
        <span className="hidden flex-col text-[11px] font-medium leading-tight sm:flex">
          <span className="max-w-36 truncate text-sm font-medium lg:max-xl:max-w-24" data-testid="header-user-name">{profile.full_name}</span>
          {overlay ? (
            profile.kyc_status === "verified" && <span className="flex items-center gap-1 text-white/90"><BadgeCheck size={13} />{owner ? "Verified Host" : "Verified"}</span>
          ) : <Status profile={profile} />}
        </span>
        <ChevronDown className="hidden size-4 opacity-75 transition-transform group-aria-expanded:rotate-180 sm:block" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} className="w-72 max-w-[calc(100vw-1.5rem)] rounded-lg bg-card p-2 text-ink shadow-xl ring-ink/5" aria-label="Account">
        <div className="fin-head mb-2 flex items-center gap-3 rounded-lg border border-line p-3">
          <Avatar profile={profile} />
          <div className="min-w-0 text-xs font-medium">
            <p className="truncate text-sm font-semibold">{profile.full_name}</p>
            <p className="mb-1 truncate font-normal text-ink-2">{profile.email}</p>
            <Status profile={profile} />
          </div>
        </div>
        {links.map(({ label, to, icon: Icon }) => (
          <DropdownMenuItem key={to} render={<Link to={to} />} className={cn(row, Icon === Gem && "text-violet-brand", Icon === LayoutDashboard && "sm:hidden")}>
            <span className={"fin-mark "+(Icon===Gem?"amber":Icon===UserRound?"blue":Icon===Settings?"violet":"teal")}><Icon /></span>{label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="mx-2 my-1 bg-ink/10" />
        <DropdownMenuItem variant="destructive" className={row} onClick={logout} data-testid="account-logout-button">
          <LogOut />Logout
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
