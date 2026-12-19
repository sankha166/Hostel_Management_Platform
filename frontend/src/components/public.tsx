import { Link, NavLink } from "react-router-dom";
import { useState } from "react";
import { Menu, X, Send } from "lucide-react";
import { SiFacebook, SiInstagram, SiYoutube } from "@icons-pack/react-simple-icons";
import { Linkedin } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/shell";
import { cn } from "@/lib/utils";
import { useMe, homeFor } from "@/lib/useMe";

const LINKS = [
  { to: "/", label: "Home" },
  { to: "/explore", label: "Explore Hostels" },
  { to: "/register?role=owner", label: "For Owners" },
  { to: "/food", label: "Food Delivery" },
  { to: "/about", label: "About" },
];

function PortalButton() {
  const { data } = useMe();
  return <Link to={data ? homeFor(data.profile.role) : "/login"} className="btn-pill !py-2" data-testid="header-dashboard-button">Dashboard</Link>;
}

export function PublicHeader() {
  const [open, setOpen] = useState(false);
  const { data } = useMe();
  return (
    <header className="sticky top-0 z-40 border-b border-white/60 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Logo />
        <nav className="hidden items-center gap-7 md:flex">
          {LINKS.map((l) => (
            <NavLink key={l.label} to={l.to} end data-testid={`public-nav-${l.label.toLowerCase().replace(/\s+/g, "-")}`}
              className={({ isActive }) => cn("relative py-1 text-sm font-medium transition-colors", isActive && l.to === "/" ? "text-ink after:absolute after:-bottom-1 after:left-0 after:h-0.5 after:w-full after:rounded-lg after:bg-violet-brand" : "text-ink-2 hover:text-violet-brand")}>
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          {data
            ? <PortalButton />
            : <>
                <Link to="/login" className="rounded-lg border border-ink/15 px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-violet-brand hover:text-violet-brand" data-testid="header-login-button">Login</Link>
                <Link to="/register" className="btn-pill rounded-lg !py-2" data-testid="header-register-button">Register</Link>
              </>}
        </div>
        <div className="flex items-center gap-2 md:hidden">
          <button className="rounded-xl p-2" onClick={() => setOpen((o) => !o)} data-testid="public-mobile-menu-button" aria-label="Menu">{open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}</button>
        </div>
      </div>
      {open && (
        <div className="border-t border-line bg-white px-4 pb-4 md:hidden" data-testid="public-mobile-menu">
          {LINKS.map((l) => <Link key={l.label} to={l.to} onClick={() => setOpen(false)} className="block py-3 text-sm font-medium text-ink">{l.label}</Link>)}
          <div className="mt-2 flex gap-2">
            {data
              ? <PortalButton />
              : <>
                  <Link to="/login" className="btn-outline flex-1" onClick={() => setOpen(false)}>Login</Link>
                  <Link to="/register" className="btn-pill flex-1" onClick={() => setOpen(false)}>Register</Link>
                </>}
          </div>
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
            <p className="text-sm text-[#DDD6FE]">Get the latest hostels, offers and food deals!</p>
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
              <span key={i} className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-navy transition-transform hover:-translate-y-0.5">{ic}</span>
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
