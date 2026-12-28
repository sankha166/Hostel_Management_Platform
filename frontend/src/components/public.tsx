import { Link, useLocation } from "react-router-dom";
import { useState } from "react";
import { Menu, X, Send } from "lucide-react";
import { SiFacebook, SiInstagram, SiYoutube } from "@icons-pack/react-simple-icons";
import { Linkedin } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/shell";
import { AuthModalLink } from "@/components/AuthModalLink";
import { cn } from "@/lib/utils";
import { useMe, homeFor } from "@/lib/useMe";
import { AccountMenu } from "./AccountMenu";
import type { MeResponse } from "@/lib/types";

const LINKS = [
  { to: "/", label: "Home" },
  { to: "/explore", label: "Explore Hostels" },
  { to: "/#for-owners", label: "For Owners" },
  { to: "/food", label: "Food Delivery" },
  { to: "/about", label: "About" },
];

function SignedInActions({ data, className }: { data: MeResponse; className: string }) {
  const { profile } = data;
  const portalLabel = profile.role === "student" ? "My Stay" : profile.role === "admin" ? "Admin Panel" : "Dashboard";
  return (
    <Link to={homeFor(profile.role)} className={cn(className, "hidden shrink-0 bg-white/15 sm:inline-flex")} data-testid="header-dashboard-button">
      {portalLabel}
    </Link>
  );
}

export function PublicHeader({ overlay = false }: { overlay?: boolean }) {
  const [open, setOpen] = useState(false);
  const { data } = useMe();
  const location = useLocation();
  const isLinkActive = (to: string) => {
    if (to === "/#for-owners") return location.pathname === "/" && ["#for-owners", "#owner-benefits"].includes(location.hash);
    if (to === "/") return location.pathname === "/" && !location.hash;
    return location.pathname === to;
  };
  const navLinkClass = (active: boolean) => cn(
    "inline-flex items-center whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors",
    data && "lg:max-xl:px-1.5",
    overlay
      ? "text-white/90 hover:bg-white/25 hover:text-white"
      : "text-ink-2 hover:bg-[#1765E8]/5 hover:text-[#1765E8] dark:hover:bg-[#60A5FA]/10 dark:hover:text-[#BFDBFE]",
    active && "underline decoration-2 underline-offset-[6px]",
  );
  return (
    <header className={cn(
      overlay
        ? "absolute inset-x-0 top-0 z-40 text-white"
        : "sticky top-0 z-40 border-b border-white/40 bg-white/55 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-card/90",
    )}>
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-5">
          <Logo light={overlay} blueBrand={overlay} />
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
            {LINKS.map((l) => {
              const active = isLinkActive(l.to);
              return (
                <Link key={l.label} to={l.to} aria-current={active ? "page" : undefined} data-testid={`public-nav-${l.label.toLowerCase().replace(/\s+/g, "-")}`} className={navLinkClass(active)}>
                  {l.label}
                </Link>
              );
            })}
          </nav>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {data
            ? <SignedInActions data={data} className={navLinkClass(false)} />
            : <div className="hidden items-center gap-2 lg:flex">
                <AuthModalLink to="/login" className={cn(
                  "rounded-lg px-4 py-2 text-sm font-semibold transition-colors",
                  overlay
                    ? "border border-white/45 text-white hover:border-white hover:bg-white/10"
                    : "border border-ink/15 text-ink hover:border-violet-brand hover:text-violet-brand",
                )} data-testid="header-login-button">Login</AuthModalLink>
                <AuthModalLink to="/register" className={cn(
                  "rounded-lg !py-2",
                  overlay
                    ? "bg-white/60 dark:bg-blue-600 dark:text-white dark:hover:bg-blue-700 px-3 text-[#17375F] hover:bg-white/90"
                    : "btn-pill",
                )} data-testid="header-register-button">Register</AuthModalLink>
              </div>}
          {data && <AccountMenu profile={data.profile} publicPage overlay={overlay} onOpen={() => setOpen(false)} />}
          <button className={cn("rounded-xl p-2", "lg:hidden", overlay && "text-white")} onClick={() => setOpen((o) => !o)} data-testid="public-mobile-menu-button" aria-label="Menu">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
      </div>
      {open && (
        <div className={cn(
          "border-t px-4 pb-4", "lg:hidden",
          overlay
            ? "border-white/15 bg-[#02050A]/80 text-white backdrop-blur-md"
            : "border-white/40 bg-white/75 backdrop-blur-xl dark:border-white/10 dark:bg-card/95",
        )} data-testid="public-mobile-menu">
          <nav aria-label="Main navigation" className="flex flex-col gap-1 pt-3">
            {LINKS.map((l) => {
              const active = isLinkActive(l.to);
              return <Link key={l.label} to={l.to} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={cn(navLinkClass(active), "w-full")}>{l.label}</Link>;
            })}
          </nav>
          {!data && <div className="mt-2 flex gap-2">
              <AuthModalLink to="/login" className={cn(
                "flex-1 rounded-lg px-4 py-2 text-sm font-semibold",
                overlay
                  ? "border border-white/45 text-white hover:bg-white/25"
                  : "btn-outline",
              )} onClick={() => setOpen(false)}>Login</AuthModalLink>
              <AuthModalLink to="/register" className={cn(
                "flex-1 rounded-lg",
                overlay
                  ? "bg-white px-4 py-2 text-sm font-semibold text-[#17375F] hover:bg-white/90"
                  : "btn-pill",
              )} onClick={() => setOpen(false)}>Register</AuthModalLink>
          </div>}
        </div>
      )}
    </header>
  );
}

export function Newsletter() {
  const [email, setEmail] = useState("");
  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="grad-violet relative flex flex-col gap-5 overflow-hidden rounded-3xl px-6 py-7 text-white md:flex-row md:items-center md:justify-between md:px-10">
        <div className="flex items-center gap-4">
          <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl border-2 border-white/50 sm:flex"><Send className="h-6 w-6" /></div>
          <div>
            <h3 className="text-lg font-bold sm:text-xl">Stay Updated with Residential Nexus</h3>
            <p className="text-sm text-white/75">Get the latest hostels, offers and food deals!</p>
          </div>
        </div>
        <form className="flex w-full max-w-md items-center gap-2 rounded-lg bg-white p-1.5" data-testid="newsletter-form"
          onSubmit={(e) => { e.preventDefault(); if (!/^\S+@\S+\.\S+$/.test(email)) { toast.error("Enter a valid email address"); return; } toast.success("Subscribed! Watch your inbox for deals."); setEmail(""); }}>
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Enter your email address" className="min-w-0 flex-1 bg-transparent px-4 text-sm text-ink outline-none placeholder:text-ink-2/70" data-testid="newsletter-email-input" />
          <button className="rounded-lg px-4 py-2 text-sm font-bold text-violet-deep transition-colors hover:bg-lav-3" data-testid="newsletter-subscribe-button">Subscribe →</button>
        </form>
      </div>
    </section>
  );
}

export function PublicFooter() {
  return (
    <footer className="mt-16 bg-navy text-[#F3EFFB]">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-5 lg:px-8">
        <div className="lg:col-span-1">
          <Logo light />
          <p className="mt-3 text-sm text-[#A294BA]">Find · Book · Live Better</p>
        </div>
        {[
          { h: "Quick Links", l: [["Home", "/"], ["Explore Hostels", "/explore"], ["Food Delivery", "/food"], ["About", "/about"]] },
          { h: "Support", l: [["Help Center", "/about"], ["FAQs", "/about"], ["Contact Us", "/about"]] },
          { h: "Legal", l: [["Privacy Policy", "/about"], ["Terms of Service", "/about"]] },
        ].map((c) => (
          <div key={c.h}>
            <h4 className="font-bold">{c.h}</h4>
            <ul className="mt-3 space-y-2 text-sm text-[#A294BA]">{c.l.map(([t, to]) => <li key={t}><Link to={to} className="transition-colors hover:text-white">{t}</Link></li>)}</ul>
          </div>
        ))}
        <div>
          <h4 className="font-bold">Follow Us</h4>
          <div className="mt-3 flex gap-3">
            {[<SiFacebook key="f" size={16} />, <SiInstagram key="i" size={16} />, <SiYoutube key="y" size={16} />, <Linkedin key="l" className="h-4 w-4" />].map((ic, i) => (
              <span key={i} className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-navy dark:bg-white/10 dark:text-blue-100 transition-transform hover:-translate-y-0.5">{ic}</span>
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto flex max-w-7xl flex-col gap-2 border-t border-[#2D1B4D] px-4 py-5 text-xs text-[#A294BA] sm:flex-row sm:justify-between sm:px-6 lg:px-8">
        <span>© 2025 Residential Nexus. All rights reserved.</span>
        <span>Built for a Better Student Life ❤️</span>
      </div>
    </footer>
  );
}
