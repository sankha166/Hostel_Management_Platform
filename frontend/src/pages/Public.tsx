import { PropertyImage } from "@/components/PropertyImage";
import { Loading } from "@/components/Loading";
import { ListingContacts } from "@/components/ListingContacts";
import { ContactOwner } from "@/components/ContactOwner";
import { ProfileGate, useAdmission } from "@/components/ProfileGate";
import { HeroSnow, isChristmasSeason } from "@/components/Christmas";
import { LandingOffer } from "@/components/LandingOffer";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { googleMapsUrl } from "@/lib/mapUrl";
import { lazy, Suspense } from "react";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  BadgeCheck, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Cpu, GraduationCap, Headphones, Home as HomeIcon,
  Heart, List, Map as MapIcon, MapPin, Search, ShieldCheck, SlidersHorizontal, Star, Users, Zap, ChefHat, BedDouble, Building, Landmark, Castle, Mountain, Waves,
} from "lucide-react";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import type { Booking, PropertyCard, PropertyDetail, PropertySearchFacets, PropertySearchResult } from "@/lib/types";
import { PublicFooter, PublicHeader, Newsletter } from "@/components/public";
import { AuthModalLink } from "@/components/AuthModalLink";
import { Empty, Pill, PropertyCardView } from "@/components/shell";
import { FALLBACK_IMG, IMAGES, inr, roomTypeLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMe } from "@/lib/useMe";
import { queryClient, refreshRecords } from "@/lib/queryClient";

const MapView = lazy(() => import("@/components/MapPicker").then(m => ({default:m.MapView})));
const PropertyMap = lazy(() => import("@/components/MapPicker").then(m => ({default:m.PropertyMap})));

const CITY_ICONS: Record<string, React.ReactNode> = {
  Kolkata: <Landmark className="h-4 w-4" />, Delhi: <Building className="h-4 w-4" />, Mumbai: <Waves className="h-4 w-4" />,
  Bangalore: <Castle className="h-4 w-4" />, Pune: <Mountain className="h-4 w-4" />, Hyderabad: <Landmark className="h-4 w-4" />,
};

function useWishlist() {
  const { data: me } = useMe();
  const isStudent = me?.profile.role === "student";
  const ids = useQuery({ queryKey: ["wishlist-ids"], queryFn: () => apiGet<string[]>("/wishlist/ids"), enabled: isStudent });
  const navigate = useNavigate();
  const location = useLocation();
  const toggle = useMutation({
    mutationFn: (id: string) => apiPost<{ wished: boolean }>(`/wishlist/${id}`),
    onSuccess: (r) => { toast.success(r.wished ? "Saved to wishlist" : "Removed from wishlist"); queryClient.invalidateQueries({ queryKey: ["wishlist-ids"] }); queryClient.invalidateQueries({ queryKey: ["wishlist"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const onWish = (id: string) => {
    if (!me) { navigate("/login", { state: { backgroundLocation: location } }); return; }
    if (!isStudent) { toast.info("Wishlist is for student accounts"); return; }
    toggle.mutate(id);
  };
  return { wished: new Set(ids.data ?? []), onWish };
}

function ExplorePropertyCard({ p, wished, onWish }: { p: PropertyCard; wished: boolean; onWish: (id: string) => void }) {
  const typeLabel = p.type === "pg" ? "PG" : p.type === "coliving" ? "Co-living" : p.type === "apartment" ? "Apartment" : "Hostel";
  const mapUrl = p.lat != null && p.lng != null
    ? googleMapsUrl(p.lat, p.lng)
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([p.name, p.address, p.city, p.pincode].filter(Boolean).join(", "))}`;
  return (
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#DCE5EF] bg-white shadow-[0_3px_12px_rgba(27,65,112,.07)] transition-shadow hover:shadow-[0_8px_20px_rgba(27,65,112,.12)] md:min-h-[260px] md:flex-row" data-testid={`property-card-${p.id}`}>
      <div className="relative aspect-[1.05/1] w-full shrink-0 overflow-hidden bg-[#EAF1F8] md:aspect-auto md:w-[28%]">
        <PropertyImage src={p.images[0] || FALLBACK_IMG} alt={p.name} loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 hover:scale-105" />
        <button type="button" onClick={() => onWish(p.id)} aria-label={wished ? "Remove from wishlist" : "Save to wishlist"} aria-pressed={wished} className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 text-[#1765C0] shadow-sm" data-testid={`wishlist-toggle-${p.id}`}>
          <Heart className={cn("h-4 w-4", wished && "fill-rose-500 text-rose-500")} />
        </button>
        <span className="absolute left-3 top-3 rounded-lg bg-[#F07818] px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">{typeLabel}</span>
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between p-3 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h2 className="line-clamp-1 text-sm font-bold text-[#17375F] sm:text-base">{p.name}</h2>
              {p.status === "active" && <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700" title="Approved property listing"><BadgeCheck className="h-3 w-3" />Verified</span>}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <p className="flex min-w-0 items-center gap-1 text-xs text-[#667B93]"><MapPin className="h-3.5 w-3.5 shrink-0 text-[#1765C0]" />{[p.address, p.city, p.pincode].filter(Boolean).join(", ")}</p>
              <a href={mapUrl} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-semibold text-[#1765C0] hover:underline" data-testid={`property-map-text-link-${p.id}`}>Show on map</a>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <a href={mapUrl} target="_blank" rel="noreferrer" aria-label={`View ${p.name} on Google Maps`} title="View on Google Maps" className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#DCE5EF] text-[#1765C0] hover:bg-[#EFF5FC]" data-testid={`property-map-link-${p.id}`}><MapPin className="h-3.5 w-3.5" /></a>
            {p.reviews_count > 0 ? (<span className="flex items-center gap-1 rounded-lg bg-[#FFF4E8] px-2 py-1 text-xs font-bold text-[#A95108]"><Star className="h-3.5 w-3.5 fill-[#F07818] text-[#F07818]" />{p.rating.toFixed(1)}<span className="font-normal text-[#667B93]">({p.reviews_count})</span></span>) : <span className="rounded-lg bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800">No reviews yet</span>}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-1.5 md:mt-2 md:max-h-12 md:overflow-hidden">
          {p.amenities.map((amenity) => <span key={amenity} className="rounded-lg border border-[#DCE5EF] bg-white px-2.5 py-1 text-[11px] font-medium text-[#3D5A78]">{amenity}</span>)}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-l-2 border-[#DCE5EF] pl-2.5 text-[11px]">
          {p.occupancy_types.slice(0, 2).map((occupancy) => <span key={occupancy} className="inline-flex items-center gap-1 font-semibold capitalize text-[#3D5A78]"><BedDouble className="h-3.5 w-3.5" />{occupancy} sharing</span>)}
          {p.meals_available && <span className="inline-flex items-center gap-1 font-medium text-[#A95108]"><ChefHat className="h-3.5 w-3.5" />Meals available</span>}
          {p.beds_available > 0 && <span className={cn("font-semibold", p.beds_available <= 2 ? "text-rose-700" : "text-emerald-700")}>{p.beds_available <= 2 ? `Only ${p.beds_available} bed${p.beds_available === 1 ? "" : "s"} left` : `${p.beds_available} beds available`}</span>}
        </div>
        <ListingContacts property={p} />
        <div className="mt-3 flex flex-wrap items-end justify-between gap-2 border-t border-[#E6EDF4] pt-2">
          <div>
            <p className="text-[10px] text-[#667B93]">Monthly rent from</p>
            <p className="text-base font-extrabold text-[#17375F]">{inr(p.price_from)} <span className="text-[10px] font-medium text-[#667B93]">/ month</span></p>
          </div>
          <Link to={`/property/${p.id}`} className="shrink-0 rounded-lg bg-[#1765C0] px-3 py-2 text-[11px] font-semibold text-white transition-colors hover:bg-[#12529C]">See availability</Link>
        </div>
      </div>
    </article>
  );
}

function FilterSection({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(() =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(min-width: 1024px)").matches,
  );
  const sectionId = `explore-filter-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  return (
    <section className="border-b border-[#E6EDF4] pb-3 last:border-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={sectionId}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-3 py-1 text-left text-xs font-bold uppercase tracking-wide text-[#3D5A78]"
        data-testid={`${sectionId}-toggle`}
      >
        {title}
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      <div id={sectionId} className={open ? "pt-3" : "hidden"}>{children}</div>
    </section>
  );
}

export function Landing() {
  const christmas = isChristmasSeason();
  const navigate = useNavigate();
  const location = useLocation();
  const [city, setCity] = useState("All Cities");
  const [q, setQ] = useState({ city: "", text: "" });
  const cities = useQuery({ queryKey: ["cities"], queryFn: () => apiGet<string[]>("/properties/cities") });
  const props = useQuery({ queryKey: ["properties", city], queryFn: () => apiGet<PropertyCard[]>(`/properties?city=${encodeURIComponent(city)}&limit=6`) });
  const { wished, onWish } = useWishlist();
  const [slide, setSlide] = useState(0);
  const testimonials = [
    { q: "Residential Nexus made finding a hostel so easy! AI recommendations are super accurate.", n: "Ananya Das", img: IMAGES.t1 },
    { q: "Great platform for both students and owners. The food delivery feature is a cherry on top!", n: "Rohan Mehta", img: IMAGES.t2 },
    { q: "Smooth booking process and excellent support. Highly recommended!", n: "Sneha Roy", img: IMAGES.t3 },
    { q: "As an owner, rent collection and complaints are finally in one place. Huge time saver.", n: "Rajesh Kumar", img: IMAGES.t2 },
  ];
  const visible = [0, 1, 2].map((i) => testimonials[(slide + i) % testimonials.length]);

  useEffect(() => {
    if (location.pathname !== "/" || !["#for-owners", "#owner-benefits"].includes(location.hash)) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.hash, location.pathname]);

  return (
    <div className="app-page-background relative min-h-screen bg-[#F8F5F2] [&_.card-soft]:border-transparent">
      <PublicHeader overlay />
      {/* HERO */}
      <section className="relative bg-white" data-testid="landing-hero">
        <img
          src={christmas ? "/hero-winter.webp" : "/hero-bg.png"}
          alt={christmas ? "Snow-covered trees and hostel balconies beside a winter walkway" : "Modern apartment buildings beneath a clear blue sky"}
          className={cn("absolute inset-x-0 top-0 w-full object-cover", christmas ? "h-[350px] object-[34%_58%] sm:object-[30%_58%] lg:object-[50%_58%]" : "h-full")}
          fetchPriority="high"
        />
        {christmas && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[350px] bg-gradient-to-r from-[#F1F7FF]/15 to-transparent lg:hidden dark:hidden" />
        )}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-28 bg-gradient-to-b from-[#07182B]/70 via-[#07182B]/35 to-transparent" aria-hidden="true" />
        <div className="absolute inset-0 hidden bg-gradient-to-r from-[#02050A]/95 via-[#040912]/82 to-[#02050A]/35 dark:block" aria-hidden="true" />
        <div className="relative flex min-h-[350px] flex-col justify-center px-4">
          {christmas && <HeroSnow />}
          <div className="relative z-10 animate-fade-up">
            <h1 className={cn("text-4xl font-extrabold leading-[1.02] tracking-tight text-[#30599b]", christmas ? "max-w-[480px] sm:text-[40px] lg:max-w-[620px] xl:max-w-[1020px] xl:text-[50px]" : "max-w-[1020px] sm:text-5xl lg:text-[50px]")} data-testid="hero-title">
              Find Your Perfect  Student Hostel<br /><span className="text-grad">Smarter with AI</span>
            </h1>
            <p className={cn("mt-4 max-w-md text-sm leading-5 text-[#3D3561]", christmas && "max-sm:max-w-[75%] max-lg:[text-shadow:0_0_3px_white,0_0_6px_white] dark:[text-shadow:none]")}>Discover student-friendly hostels with AI,<br className="hidden sm:block" /> direct owner connections. No brokers, no hidden fees.</p>
          </div>
        </div>

        {/* Search controls centred beneath the image, not tucked under the left headline */}
        <div className="relative z-10 mx-auto flex max-w-9xl items-center justify-center gap-3 bg-white px-4 py-3 sm:px-6 lg:px-8">
          <form
            className="flex w-full max-w-[790px] flex-col gap-1.5 rounded-2xl border border-[#E6EDF4] bg-white p-1.5 shadow-[0_5px_18px_rgba(21,58,101,.12)] sm:flex-row sm:items-center sm:rounded-lg"
            data-testid="hero-search-form"
            onSubmit={(e) => { e.preventDefault(); navigate(`/explore?city=${encodeURIComponent(q.city)}&q=${encodeURIComponent(q.text)}`); }}
          >
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full px-3 sm:border-r sm:border-[#E4EAF1]">
              <MapPin className="h-5 w-5 shrink-0 text-[#1765C0]" />
              <input value={q.city} onChange={(e) => setQ({ ...q, city: e.target.value })} placeholder="Kolkata, West Bengal" className="w-full min-w-0 bg-transparent py-2 text-xs text-[#203B5B]  placeholder:text-sm outline-none placeholder:text-[#8798AA]" data-testid="hero-city-input" />
            </label>
            <label className="flex min-w-0 flex-[1.4] items-center gap-2 rounded-full px-3">
              <Search className="h-5 w-5 shrink-0 text-[#6C8098]" />
              <input value={q.text} onChange={(e) => setQ({ ...q, text: e.target.value })} placeholder="Search hostels, e.g. near college..." className="w-full min-w-0 bg-transparent py-2 text-xs text-[#203B5B] placeholder:text-sm outline-none placeholder:text-[#8798AA]" data-testid="hero-search-input" />
            </label>
            <button className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-[#F07818] px-5 py-3 text-xs font-bold text-white transition-colors hover:bg-[#D96816]" data-testid="hero-search-button">
              Search Hostels 
            </button>
          </form>
        
        </div>
        
      </section>


           <section className="border-b border-[#E5EDF6] bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-[#DCE5EF] px-4 py-3 sm:px-6 md:grid-cols-4 lg:px-8">
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-semibold text-[#27496F]"><Users className="h-4 w-4 text-[#1765C0]" />10K+ Students</div>
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-semibold text-[#27496F]"><Building className="h-4 w-4 text-[#1765C0]" />500+ Verified Hostels</div>
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-semibold text-[#27496F]"><ShieldCheck className="h-4 w-4 text-[#1765C0]" />Secure & Trusted</div>
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-semibold text-[#27496F]"><Zap className="h-4 w-4 text-[#1765C0]" />Instant Booking</div>
        </div>
      </section> 

      {/* ACCOMMODATIONS */}
      <section className="mx-auto max-w-7xl px-4 py-12 rounded-lg sm:px-6 lg:px-8">
        <div className="text-center"><span className="eyebrow">Explore Best Options</span></div>
        <div className="mt-3 flex flex-col items-center gap-3 sm:flex-row sm:justify-center sm:relative">
          <h2 className="text-center text-2xl font-extrabold text-ink sm:text-3xl">Available <span className="text-violet-brand ">Accommodations</span></h2>
          <Link to="/explore" className="btn-outline !py-2 !text-xs sm:absolute sm:right-0" data-testid="view-all-properties-button">View All Properties </Link>
        </div>
        <div className="mt-6 flex gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:justify-center" data-testid="city-filter-bar">
          {["All Cities", ...(cities.data ?? ["Kolkata", "Delhi", "Mumbai", "Bangalore", "Pune", "Hyderabad"])].map((c) => (
            <button key={c} onClick={() => setCity(c)} data-testid={`city-filter-${c.toLowerCase().replace(/\s+/g, "-")}`}
              className={cn("flex shrink-0 items-center gap-2 rounded-lg border px-4 py-2 text-xs font-semibold transition-colors duration-150",
                city === c ? "border-[#1765C0] bg-[#1765C0] text-white shadow-md" : "border-[#E6EDF4] bg-white text-ink-2 hover:border-violet-brand hover:text-violet-brand")}>
              {CITY_ICONS[c] ?? <MapPin className="h-4 w-4" />}{c}
            </button>
          ))}
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5" data-testid="accommodations-grid">
  {props.isLoading && <Loading label="Loading hostels" layout="properties" className="col-span-full" />}
  {props.isError && (
    <div className="sm:col-span-2 lg:col-span-3">
      <Empty
        icon={<img src="/unavailable.webp" alt="Listings unavailable" className="h-60 w-60 object-contain" />}
        title="Listings are unavailable right now"
        hint="Please refresh in a moment."
        action={
          <button
            onClick={() => props.refetch()}
            className="mt-1 inline-flex items-center gap-1.5 rounded-lg bg-[#1765C0] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#12529C]"
          >
            Refresh
          </button>
        }
      />
    </div>
  )}
  {props.data?.length === 0 && <div className="sm:col-span-2 lg:col-span-3"><Empty title={`No hostels in ${city} yet`} hint="Try another city." /></div>}
  {!props.isError && props.data?.slice(0, 3).map((p) => <PropertyCardView landing key={p.id} p={p} wished={wished.has(p.id)} onWish={onWish} />)}
</div>
      </section>

      <LandingOffer christmas={christmas} audience="student" />

      {/* WHY */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-6 rounded-3xl bg-gradient-to-r from-[#EFF6FF] to-[#F8FAFC] p-6 sm:p-8 dark:from-[#070C13] dark:to-[#0B1420] lg:grid-cols-[1fr_2fr]">
          <div>
            <span className="eyebrow">Why Choose Us?</span>
            <h2 className="mt-3 text-2xl font-extrabold leading-tight text-ink sm:text-3xl">Your Smart Choice for Student Living</h2>
            <p className="mt-3 text-sm text-ink-2">Enjoy a seamless experience with our AI-powered platform.</p>
            <Link to="/about" className="btn-pill rounded-lg mt-5" data-testid="learn-more-button">Learn More <ChevronRight className="h-4 w-4" /></Link>
          </div>
          <div className="grid gap-3 min-[360px]:grid-cols-2 md:grid-cols-4">
            {[
              { tone: "bg-blue-50 text-[#1765C0]", i: <Cpu className="h-7 w-7" />, t: "AI Recommendations", d: "Find hostels that match your needs" },
              { tone: "bg-emerald-50 text-emerald-700", i: <BadgeCheck className="h-7 w-7"  />, t: "Verified Properties", d: "Trusted and verified listings" },
              { tone: "bg-amber-50 text-amber-700", i: <Zap className="h-7 w-7" />, t: "End-to-End Support", d: "From booking to move-in" },
              { tone: "bg-violet-50 text-violet-700", i: <HomeIcon className="h-7 w-7" />, t: "Student Friendly", d: "Designed for students" },
            ].map((f) => (
              <div key={f.t} className="card-soft rounded-lg card-hover flex min-w-0 flex-col items-center px-2 py-4 text-center xl:px-4">
                <span className={cn("grid h-12 w-12 place-items-center rounded-lg", f.tone)}>{f.i}</span>
                <p className="mt-3 text-balance text-xs font-bold text-ink min-[820px]:text-sm">{f.t}</p>
                <p className="mt-1 text-balance text-xs text-ink-2">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* HOW */}
      <section className="mx-auto max-w-5xl px-4 py-14 text-center sm:px-6">
        <span className="eyebrow">Simple Process</span>
        <h2 className="mt-3 text-2xl font-extrabold text-ink sm:text-3xl">How It <span className="text-violet-brand">Works</span></h2>
        <div className="mt-10 grid grid-cols-3">
          {[
            { n: 1, i: <Search className="h-6 w-6" />, t: "Discover", d: "Search hostels in your preferred city." },
            { n: 2, i: <CalendarDays className="h-6 w-6" />, t: "Connect & Visit", d: "Book or schedule a visit." },
            { n: 3, i: <HomeIcon className="h-6 w-6" />, t: "Move In", d: "Start your new journey!" },
          ].map((s) => (
            <div key={s.n} className="relative flex flex-col items-center px-1 after:absolute after:left-1/2 after:top-4 after:w-full after:border-t after:border-violet-brand/25 last:after:hidden sm:px-4">
              <span className="relative z-10 flex h-8 w-8 items-center justify-center rounded-full bg-violet-brand text-sm font-bold text-white">{s.n}</span>
              <span className="mt-3 flex h-14 w-14 items-center justify-center rounded-full bg-lav-2 text-violet-brand">{s.i}</span>
              <p className="mt-3 text-sm font-bold text-ink sm:text-base">{s.t}</p>
              <p className="mt-1 text-xs text-ink-2 sm:text-sm">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FOR PROPERTY OWNERS */}
      <section id="for-owners" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-8 sm:px-6 lg:px-8" data-testid="for-owners-section">
        <div id="owner-benefits" className="grid items-center gap-0 overflow-hidden rounded-2xl bg-white shadow-[0_8px_28px_-22px_rgba(16,46,85,.24)] md:grid-cols-[0.82fr_1.18fr]">
          <div className="relative h-[180px] overflow-hidden bg-[#EAF3FF] sm:h-[210px] md:h-[238px]">
            <img
              src="https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1000&q=80"
              alt="Well-maintained residential property"
              className="absolute inset-0 h-full w-full object-cover object-center"
              loading="lazy"
            />
          </div>
          <div className="px-5 py-6 sm:px-7 sm:py-7 lg:px-9">
            <p className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[#1765C0]">For property owners</p>
            <h2 className="mt-2 text-xl font-bold leading-snug tracking-tight text-[#17375F] sm:text-2xl">
              Have a property for hostel or PG? <span className="text-[#1765C0]">List it with us.</span>
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#667B93]">
              Reach students searching for accommodation and manage your property from one simple dashboard.
            </p>
            <div className="mt-4 grid gap-x-5 gap-y-2.5 sm:grid-cols-2">
              <div className="flex items-center gap-2 text-xs font-medium text-[#405B78]"><BedDouble className="h-4 w-4 shrink-0 text-[#1765C0]" />Add rooms and update availability</div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#405B78]"><Users className="h-4 w-4 shrink-0 text-[#1765C0]" />Manage tenants and enquiries</div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#405B78]"><CalendarDays className="h-4 w-4 shrink-0 text-[#1765C0]" />Track bookings and payments</div>
              <div className="flex items-center gap-2 text-xs font-medium text-[#405B78]"><ShieldCheck className="h-4 w-4 shrink-0 text-[#1765C0]" />Keep property details organised</div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <AuthModalLink to="/register?role=owner" className="btn-pill text-xs" data-testid="owners-list-property-button">
                <Building className="h-3.5 w-3.5" />List Your Property
              </AuthModalLink>
              <span className="text-[11px] text-[#8798AA]">Simple setup · Owner dashboard</span>
            </div>
          </div>
        </div>
      </section>

      <LandingOffer christmas={christmas} audience="owner" />

      {/* FOOD */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-6 overflow-hidden rounded-3xl bg-gradient-to-r from-[#FFF6EC] to-[#FFF1E6] p-6 sm:p-8 dark:from-[#070C13] dark:to-[#0B1420] lg:grid-cols-[1.2fr_1fr]">
          <div>
            <span className="inline-flex rounded-lg bg-[#FFE4CC] px-3 py-1 text-xs font-semibold text-[#9A3412]">Home Food Delivery</span>
            <h2 className="mt-3 text-2xl font-extrabold leading-tight text-ink sm:text-3xl">Delicious Home-Cooked Meals, Right at Your Hostel!</h2>
            <p className="mt-3 text-sm text-ink-2">Order from trusted home cooks near you.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/student/food" className="btn-pill rounded-lg" data-testid="order-food-button">Order Food Now </Link>
              <Link to="/about" className="btn-outline rounded-lg" data-testid="register-cook-button">Register as a Cook </Link>
            </div>
          </div>
          <div className="relative flex justify-center">
            <img src={IMAGES.chef} alt="Home cook" className="h-56 w-56 rounded-full object-cover shadow-xl ring-8 ring-white dark:ring-[#263A54] sm:h-64 sm:w-64" />
            <img src={IMAGES.thali} alt="Thali" className="absolute -bottom-2 left-2 h-24 w-24 rounded-full object-cover shadow-lg ring-4 ring-white dark:ring-[#263A54] sm:left-6" />
          </div>
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section className="mx-auto max-w-7xl px-4 py-14 text-center sm:px-6 lg:px-8">
        <span className="eyebrow">Testimonials</span>
        <h2 className="mt-3 text-2xl font-extrabold text-ink sm:text-3xl">What Our <span className="text-violet-brand">Users Say</span></h2>
        <div className="mx-auto mt-8 grid max-w-5xl items-center gap-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
          <button onClick={() => setSlide((s) => (s - 1 + testimonials.length) % testimonials.length)} className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white shadow sm:flex" data-testid="testimonial-prev-button" aria-label="Previous"><ChevronLeft className="h-4 w-4" /></button>
          <div className="grid gap-4 md:grid-cols-3">
            {visible.map((t, i) => (
              <div key={t.n + i} className={cn("card-soft p-5 text-left", i > 0 && "hidden md:block")} data-testid={`testimonial-card-${i}`}>
                <div className="flex gap-3">
                  <img src={t.img} alt={t.n} className="h-12 w-12 shrink-0 rounded-full object-cover" />
                  <div><p className="text-sm text-ink">"{t.q}"</p><p className="mt-3 text-sm font-semibold text-ink-2">— {t.n}</p>
                    <div className="mt-1 flex gap-0.5">{[0, 1, 2, 3, 4].map((s) => <Star key={s} className="h-3.5 w-3.5 fill-[#F59E0B] text-[#F59E0B]" />)}</div></div>
                </div>
              </div>
            ))}
          </div>
          <button onClick={() => setSlide((s) => (s + 1) % testimonials.length)} className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white shadow sm:flex" data-testid="testimonial-next-button" aria-label="Next"><ChevronRight className="h-4 w-4" /></button>
        </div>
        <div className="mt-5 flex justify-center gap-1.5">{testimonials.map((_, i) => <button key={i} onClick={() => setSlide(i)} aria-label={`Slide ${i + 1}`} data-testid={`testimonial-dot-${i}`} className={cn("h-2 rounded-full transition-[width,background-color]", i === slide ? "w-6 bg-violet-brand" : "w-2 bg-lav-2")} />)}</div>
      </section>

      <Newsletter />
      <PublicFooter />
    </div>
  );
}

const filterKeys = {
  city:"city", area:"area", pincode:"pincode", minPrice:"min_price", maxPrice:"max_price",
  propertyType:"property_type", genderPolicy:"gender_policy", occupancyType:"occupancy_type", minRating:"min_rating",
} as const;

function filtersFromURL(params: URLSearchParams) {
  const fields = Object.fromEntries(Object.entries(filterKeys).map(([key, param]) =>
    [key, params.get(param) || ""])) as Record<keyof typeof filterKeys, string>;
  return { ...fields, amenities: params.getAll("amenities"), mealsOnly: params.get("meals_available") === "true" };
}

type Filters = ReturnType<typeof filtersFromURL>;

function searchParams(filters: Filters, text: string) {
  const params = new URLSearchParams();
  if (text.trim()) params.set("q", text.trim());
  for (const key of Object.keys(filterKeys) as (keyof typeof filterKeys)[]) {
    if (filters[key].trim()) params.set(filterKeys[key], filters[key].trim());
  }
  if (filters.mealsOnly) params.set("meals_available","true");
  filters.amenities.forEach(value => params.append("amenities",value));
  return params;
}

function rentError({ minPrice, maxPrice }: Filters) {
  if ([minPrice,maxPrice].some(price => !Number.isFinite(Number(price)) || Number(price) < 0))
    return "Enter a rent of ₹0 or more.";
  if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice))
    return "Minimum rent cannot exceed maximum rent.";
  return "";
}

export function Explore() {
  const [sp, setSp] = useSearchParams();
  const searchText = sp.get("q") || "";
  const appliedFilters = filtersFromURL(sp);
  const [searchDraft, setSearchDraft] = useState(searchText);
  const [filterDraft, setDraft] = useState(appliedFilters);
  const debounce = useRef<number | undefined>(undefined);
  const validation = rentError(filterDraft);
  const [sort, setSort] = useState("recommended");
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"list" | "map">("list");
  const { wished, onWish } = useWishlist();
  const facets = useQuery({ queryKey: ["property-search-facets"], staleTime: 120_000, queryFn: () => apiGet<PropertySearchFacets>("/properties/facets") });
  const props = useQuery<PropertySearchResult>({
    queryKey: ["properties", "search", appliedFilters, searchText, sort, page, view],
    staleTime: 15_000,
    placeholderData: (previous, query) => query?.queryKey.at(-1) === view ? previous : undefined,
    queryFn: ({ signal }) => {
      const params = searchParams(appliedFilters, "");
      if (searchText) params.set("search",searchText);
      params.set("limit",String(view === "map" ? 100 : 24));
      params.set("offset",String(view === "map" ? 0 : page * 24));
      params.set("sort",sort);
      return apiGet<PropertySearchResult>(`/properties/search?${params}`,signal);
    },
  });
  const listings = props.data?.items ?? [];
  const total = props.data?.total ?? 0;
  const pageSize = 24;
  const totalPages = Math.ceil(total / pageSize);
  const firstResult = total === 0 ? 0 : view === "map" ? 1 : page * pageSize + 1;
  const lastResult = view === "map" ? Math.min(listings.length, total) : Math.min((page + 1) * pageSize, total);
  const activeFilters = [
    appliedFilters.city, appliedFilters.area, appliedFilters.pincode, appliedFilters.minPrice,
    appliedFilters.maxPrice, appliedFilters.propertyType, appliedFilters.amenities.length,
    appliedFilters.genderPolicy, appliedFilters.occupancyType, appliedFilters.mealsOnly, appliedFilters.minRating,
  ].filter(Boolean).length;
  // The URL is the committed search. Cancel any draft when navigating back or leaving Explore.
  useEffect(() => {
    setDraft(filtersFromURL(sp));
    setSearchDraft(sp.get("q") || "");
    setPage(0);
    return () => window.clearTimeout(debounce.current);
  }, [sp]);

  function updateResults(next: Filters, text = searchDraft, wait = false) {
    window.clearTimeout(debounce.current);
    setDraft(next);
    setSearchDraft(text);
    if (rentError(next)) return;
    const commit = () => {
      const params = searchParams(next,text);
      setPage(0);
      if (params.toString() !== sp.toString()) setSp(params,{ replace:true });
    };
    if (wait) debounce.current = window.setTimeout(commit, 300);
    else commit();
  }
  const setFilterDraft = (next: Filters) => updateResults(next);
  const clearFilters = () => {
    setSort("recommended");
    updateResults(filtersFromURL(new URLSearchParams()),"");
  };
  function toggleAmenity(amenity: string) {
    const items = filterDraft.amenities;
    setFilterDraft({ ...filterDraft, amenities: items.includes(amenity)
      ? items.filter(item => item !== amenity) : [...items, amenity] });
  }
  return (
    <div className="app-page-background min-h-screen bg-[#F8F5F2]">
      <PublicHeader />
      <div className="mx-auto max-w-7xl px-4 py-0 sm:px-6 lg:px-8">
        <form className="mt-5 flex flex-col gap-2 rounded-2xl border border-[#DCE5EF] bg-white p-3 shadow-[0_5px_18px_rgba(21,58,101,.08)] sm:flex-row" data-testid="explore-search-form" onSubmit={(e) => { e.preventDefault(); updateResults(filterDraft); }}>
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#DCE5EF] px-3">
            <Search className="h-4 w-4 shrink-0 text-[#1765C0]" />
            <input value={searchDraft} onChange={(e) => updateResults(filterDraft,e.target.value,true)} placeholder="Search by property, landmark or neighbourhood" className="w-full min-w-0 py-2.5 text-sm text-[#17375F] outline-none placeholder:text-[#8798AA]" data-testid="explore-text-input" />
          </label>
          <button className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#F07818] px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-[#D96816]" data-testid="explore-search-button"><Search className="h-4 w-4" />Search stays</button>
        </form>
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-[#DCE5EF] bg-white p-4 shadow-[0_4px_18px_rgba(27,65,112,.06)] sm:p-5 lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain" data-testid="explore-filters">
            <div className="flex items-center justify-between gap-2 border-b border-[#E6EDF4] pb-3">
              <h2 className="flex items-center gap-2 font-bold text-[#17375F]"><SlidersHorizontal className="h-4 w-4 text-[#1765C0]" />Filters</h2>
              <button type="button" onClick={clearFilters} className="text-xs font-semibold text-[#1765C0] hover:underline" data-testid="explore-clear-filters">Clear all</button>
            </div>
            <div className="mt-4 space-y-3">
              <FilterSection title="Location">
                <div className="space-y-2.5">
                <label className="block text-[11px] font-medium text-[#667B93]">City
                  <select value={filterDraft.city} onChange={(e) => setFilterDraft({ ...filterDraft, city: e.target.value })} className="mt-1.5 w-full rounded-xl border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm font-normal text-[#17375F] outline-none focus:border-[#1765C0]" data-testid="explore-filter-city">
                    <option value="">All cities</option>{(facets.data?.cities ?? []).map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </label>
                <label className="block text-[11px] font-medium text-[#667B93]">Area / neighbourhood
                  <input value={filterDraft.area} onChange={(e) => updateResults({ ...filterDraft, area: e.target.value }, searchDraft, true)} placeholder="e.g. Koramangala" className="mt-1.5 w-full rounded-xl border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm font-normal text-[#17375F] outline-none placeholder:text-[#9AAABC] focus:border-[#1765C0]" data-testid="explore-filter-area" />
                </label>
                <label className="block text-[11px] font-medium text-[#667B93]">PIN code
                  <input inputMode="numeric" maxLength={6} value={filterDraft.pincode} onChange={(e) => updateResults({ ...filterDraft, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) }, searchDraft, true)} placeholder="6-digit PIN" className="mt-1.5 w-full rounded-xl border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm font-normal text-[#17375F] outline-none placeholder:text-[#9AAABC] focus:border-[#1765C0]" data-testid="explore-filter-pincode" />
                </label>
                </div>
              </FilterSection>
              <FilterSection title="Monthly rent (₹)">
                <div className="grid grid-cols-2 gap-2">
                  <label className="min-w-0 text-[11px] text-[#667B93]">Minimum
                    <input aria-label="Minimum monthly rent" type="number" min="0" value={filterDraft.minPrice} onChange={(e) => updateResults({ ...filterDraft, minPrice: e.target.value }, searchDraft, true)} placeholder="₹ min" className="mt-1.5 w-full min-w-0 rounded-xl border border-[#DCE5EF] bg-white px-3 py-2 text-sm text-[#17375F] outline-none focus:border-[#1765C0]" data-testid="explore-min-price" />
                  </label>
                  <label className="min-w-0 text-[11px] text-[#667B93]">Maximum
                    <input aria-label="Maximum monthly rent" type="number" min="0" value={filterDraft.maxPrice} onChange={(e) => updateResults({ ...filterDraft, maxPrice: e.target.value }, searchDraft, true)} placeholder="₹ max" className="mt-1.5 w-full min-w-0 rounded-xl border border-[#DCE5EF] bg-white px-3 py-2 text-sm text-[#17375F] outline-none focus:border-[#1765C0]" data-testid="explore-max-price" />
                  </label>
                </div>
                {validation && <p role="alert" className="mt-2 text-xs text-red-700 dark:text-red-300">{validation}</p>}
              </FilterSection>
              <FilterSection title="Property type">
                <select value={filterDraft.propertyType} onChange={(e) => setFilterDraft({ ...filterDraft, propertyType: e.target.value })} className="w-full rounded-xl border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm font-normal text-[#17375F] outline-none focus:border-[#1765C0]" data-testid="explore-filter-type">
                  <option value="">All property types</option>{[["hostel", "Hostel"], ["pg", "PG"], ["coliving", "Co-living"], ["apartment", "Apartment"]].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </FilterSection>
              {facets.isError && <p className="text-xs text-[#B91C1C]">Live filter options couldn’t load. <button type="button" onClick={() => facets.refetch()} className="font-semibold underline">Retry</button></p>}
              {!!facets.data?.amenities.length && <FilterSection title="Amenities">
                <div className="grid grid-cols-2 gap-x-2 gap-y-2">
                  {facets.data.amenities.map((amenity) => <label key={amenity} className="flex min-w-0 items-center gap-2 text-xs text-[#526B85]">
                    <input type="checkbox" checked={filterDraft.amenities.includes(amenity)} onChange={() => toggleAmenity(amenity)} className="h-4 w-4 rounded border-[#C7D5E4] accent-[#1765C0]" data-testid={`explore-amenity-${amenity.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} />
                    <span className="truncate">{amenity}</span>
                  </label>)}
                </div>
              </FilterSection>}
              {!!facets.data?.occupancy_types.length && <FilterSection title="Occupancy type">
                <select value={filterDraft.occupancyType} onChange={(e) => setFilterDraft({ ...filterDraft, occupancyType: e.target.value })} className="w-full rounded-xl border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm font-normal capitalize text-[#17375F] outline-none focus:border-[#1765C0]" data-testid="explore-filter-occupancy">
                  <option value="">Any room type</option>{facets.data.occupancy_types.map((occupancy) => <option key={occupancy} value={occupancy}>{occupancy} sharing</option>)}
                </select>
              </FilterSection>}
              <FilterSection title="Gender preference">
                <div className="space-y-2">
                  {[["", "Any"], ["male", "Men only"], ["female", "Women only"]].map(([value, label]) => <label key={value || "any"} className="flex items-center gap-2 text-xs text-[#526B85]">
                    <input type="radio" name="gender-policy" checked={filterDraft.genderPolicy === value} onChange={() => setFilterDraft({ ...filterDraft, genderPolicy: value })} className="h-4 w-4 accent-[#1765C0]" />{label}
                  </label>)}
                </div>
              </FilterSection>
              <FilterSection title="Meals">
                <label className="flex items-center gap-2 text-xs font-semibold text-[#3D5A78]"><input type="checkbox" checked={filterDraft.mealsOnly} onChange={(e) => setFilterDraft({ ...filterDraft, mealsOnly: e.target.checked })} className="h-4 w-4 rounded border-[#C7D5E4] accent-[#1765C0]" data-testid="explore-meals-filter" />Meals available</label>
              </FilterSection>
              <FilterSection title="Minimum rating">
                <select value={filterDraft.minRating} onChange={(e) => setFilterDraft({ ...filterDraft, minRating: e.target.value })} className="w-full rounded-xl border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm font-normal text-[#17375F] outline-none focus:border-[#1765C0]" data-testid="explore-filter-rating">
                  <option value="">Any rating</option><option value="3">3+ stars</option><option value="4">4+ stars</option><option value="4.5">4.5+ stars</option>
                </select>
              </FilterSection>
            </div>
            <p className="mt-4 border-t border-line pt-3 text-xs text-ink-2" role="status">
              {props.isFetching ? "Updating results…" : activeFilters ? `${activeFilters} filter${activeFilters === 1 ? "" : "s"} applied` : "Results update automatically"}
            </p>
          </aside>
          <section className="w-full min-w-0 max-w-[820px]">
            <div className="flex flex-col gap-3 rounded-2xl border border-[#DCE5EF] bg-white p-4 shadow-[0_4px_18px_rgba(27,65,112,.05)] sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-bold text-[#17375F]" data-testid="explore-result-count" aria-live="polite">{props.isPlaceholderData ? "Updating results…" : props.isLoading ? "Search results" : `Showing ${firstResult}–${lastResult} of ${total} properties`}</p>
                <p className="mt-0.5 text-xs text-[#667B93]">{validation ? "Showing results from your last valid filters." : props.isPlaceholderData ? "Searching available stays" : activeFilters ? "Results match your filters." : "Browse all active listings."}</p>
                {appliedFilters.city && appliedFilters.pincode && <p className="mt-2 text-xs text-ink-2">
                  PIN {appliedFilters.pincode} · <button className="font-medium text-blue-700" onClick={() => setFilterDraft({...filterDraft,pincode:""})}>Search all of {appliedFilters.city}</button>
                </p>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="explore-sort">Sort listings</label>
                <select id="explore-sort" value={sort} onChange={(e) => { setSort(e.target.value); setPage(0); }} className="min-w-40 rounded-xl border border-[#DCE5EF] bg-white px-3 py-2 text-sm text-[#17375F] outline-none focus:border-[#1765C0]" data-testid="explore-sort">
                  <option value="recommended">Sort by</option><option value="rating">Highest rated</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option>
                </select>
                <div className="inline-flex rounded-xl border border-[#DCE5EF] bg-[#F7FAFD] p-1" role="group" aria-label="Result view">
                  <button type="button" onClick={() => { setView("list"); setPage(0); }} aria-pressed={view === "list"} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold", view === "list" ? "bg-[#1765C0] text-white shadow-sm" : "text-[#526B85] hover:bg-white")} data-testid="explore-list-view"><List className="h-4 w-4" />List</button>
                  <button type="button" onClick={() => { setView("map"); setPage(0); }} aria-pressed={view === "map"} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold", view === "map" ? "bg-[#1765C0] text-white shadow-sm" : "text-[#526B85] hover:bg-white")} data-testid="explore-map-view"><MapIcon className="h-4 w-4" />Map</button>
                </div>
              </div>
            </div>
            {props.isError && <div className="mt-4"><Empty title="Listings are unavailable right now" hint="Please try again in a moment." action={<button onClick={() => props.refetch()} className="rounded-lg bg-[#1765C0] px-4 py-2 text-sm font-semibold text-white">Retry</button>} /></div>}
            {!props.isError && props.isLoading && <Loading label="Finding stays" layout={view === "map" ? "map" : "explore"} className="mt-4" />}
            {!props.isLoading && !props.isPlaceholderData && !props.isError && listings.length === 0 && <div className="mt-4"><Empty title="No matching stays" hint="Try changing your search or clearing some filters." action={activeFilters > 0 ? <button onClick={clearFilters} className="rounded-lg bg-[#1765C0] px-4 py-2 text-sm font-semibold text-white">Clear all filters</button> : undefined} /></div>}
            {!props.isLoading && !props.isError && listings.length > 0 && (view === "map"
              ? <div className="mt-4">
                {total > listings.length && <p className="mb-2 text-xs text-[#667B93]">Map shows the first {listings.length} matches. Add filters to narrow the results.</p>}
                <Suspense fallback={<Loading label="Loading map" layout="map"/>}><PropertyMap properties={listings} /></Suspense>
              </div>
              : <div className="mt-4 grid min-w-0 grid-cols-1 gap-4">{listings.map((p) => <ExplorePropertyCard key={p.id} p={p} wished={wished.has(p.id)} onWish={onWish} />)}</div>)}
            {view === "list" && totalPages > 1 && <nav className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-[#DCE5EF] bg-white p-3" aria-label="Search result pages">
              <button type="button" onClick={() => setPage((current) => Math.max(0, current - 1))} disabled={page === 0 || props.isFetching} className="rounded-lg border border-[#DCE5EF] px-3 py-2 text-sm font-semibold text-[#1765C0] disabled:opacity-40" data-testid="explore-previous-page">Previous</button>
              <span className="text-xs font-medium text-[#667B93]">Page {page + 1} of {totalPages}</span>
              <button type="button" onClick={() => setPage((current) => Math.min(totalPages - 1, current + 1))} disabled={page >= totalPages - 1 || props.isFetching} className="rounded-lg border border-[#DCE5EF] px-3 py-2 text-sm font-semibold text-[#1765C0] disabled:opacity-40" data-testid="explore-next-page">Next</button>
            </nav>}
          </section>
        </div>
      </div>
      <PublicFooter />
    </div>
  );
}

export function PropertyPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data: me, isLoading: meLoading } = useMe();
  const [img, setImg] = useState(0);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const q = useQuery({ queryKey: ["property", id], queryFn: () => apiGet<PropertyDetail>(`/properties/${id}`) });
  const [moveIn,setMoveIn]=useState("")
  const info=useAdmission(me?.profile.role==="student")
  const selected=q.data?.rooms.find(r=>r.label===roomId);
  const book = useMutation({
    mutationFn: (priority:boolean) => apiPost<Booking>("/bookings", {property_id:id,category:roomId,priority,move_in_date:moveIn||undefined,expected_rent:selected?.rent_amount,expected_deposit:selected?.deposit_amount,message:msg}),
    onSuccess:b=>{
      refreshRecords("my-bookings","student-payments","student-dash","property","properties","notifications","convs","msgs")
      toast.success(b.status==="holding"?"Bed held. Pay your deposit in My Stay.":b.status==="approved"?"Room allocated":"Request sent. Continue in Messages.")
      navigate(b.status==="new"&&b.conversation_id?"/messages?c="+b.conversation_id:"/student/stay",{state:b.payment_id?{pay:b.payment_id}:null})
    },
    onError: (e) => toast.error(errMsg(e)),
  });
  const p = q.data;
  return (
    <div className="app-page-background min-h-screen bg-lav">
      <PublicHeader />
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-1 text-sm font-semibold text-violet-brand" data-testid="back-button"><ChevronLeft className="h-4 w-4" />Back</button>
        {q.isLoading && <Loading label="Loading property" layout="property" />}
        {q.isError && <Empty title="Property not found" hint="It may have been removed." action={<Link to="/explore" className="btn-pill">Explore hostels</Link>} />}
        {p && (
          <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <div className="space-y-5">
              <div className="card-soft overflow-hidden">
                <PropertyImage full fetchPriority="high" src={p.images[img] || FALLBACK_IMG} alt={p.name} className="h-64 w-full object-cover sm:h-96" data-testid="property-main-image" />
                {p.images.length > 1 && <div className="flex gap-2 p-3">{p.images.map((u, i) => <button key={u + i} onClick={() => setImg(i)} data-testid={`property-thumb-${i}`} className={cn("h-14 w-20 overflow-hidden rounded-lg ring-2", i === img ? "ring-violet-brand" : "ring-transparent")}><PropertyImage loading="lazy" src={u} alt="" className="h-full w-full object-cover" /></button>)}</div>}
              </div>
              <div className="card-soft p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h1 className="text-2xl font-extrabold text-ink" data-testid="property-name">{p.name}</h1>
                    <p className="mt-1 flex items-center gap-1 text-sm text-ink-2"><MapPin className="h-4 w-4" />{p.address}, {p.city}</p>
                  </div>
                  {p.reviews_count > 0 ? (<div className="flex items-center gap-1 rounded-xl bg-lav-3 px-3 py-1.5 text-sm font-bold"><Star className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />{p.rating.toFixed(1)} <span className="font-medium text-ink-2">({p.reviews_count})</span></div>) : <span className="rounded-lg bg-blue-50 px-2 py-1 text-xs font-medium text-blue-800">No reviews yet</span>}
                </div>
                <p className="mt-4 text-sm leading-relaxed text-ink-2">{p.description}</p>
                <div className="mt-4 flex flex-wrap gap-2">{p.amenities.map((a) => <span key={a} className="chip !text-xs">{a}</span>)}</div>
                <div className="mt-4 flex flex-wrap gap-4 text-sm text-ink-2"><span className="capitalize">Type: <b className="text-ink">{p.type}</b></span><span>Occupancy: <b className="text-ink">{p.occupancy}%</b></span><span>Owner: <b className="text-ink">{p.owner_name}</b></span>{p.recommended_for && <span>For: <b className="text-ink">{p.recommended_for === "both" ? "Students & professionals" : p.recommended_for.replace("_", " ")}</b></span>}</div>
                {(p.lat != null && p.lng != null) && <div className="mt-5"><Suspense fallback={<Loading label="Loading map" layout="map"/>}><MapView lat={p.lat} lng={p.lng} /></Suspense>
                  <a href={p.maps_url || googleMapsUrl(p.lat, p.lng)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-violet-brand hover:underline" data-testid="property-google-maps-link"><MapPin className="h-3.5 w-3.5" />Get directions on Google Maps</a></div>}
                {me?.profile.role==="student"&&<div className="mt-4"><ContactOwner pid={p.id}/></div>}
                {(p.contact_phone || p.contact_whatsapp) && <p className="mt-3 text-sm font-medium text-ink">Contact {p.contact_name || p.owner_name}</p>}
                <ListingContacts property={p} />
              </div>
              <div className="card-soft p-5 sm:p-6">
                <h2 className="font-semibold text-ink">Available room types</h2>
                <div className="mt-4 grid gap-3" data-testid="property-rooms-list">
                  {!p.rooms.length && <p>No beds currently available</p>}
                  {p.rooms.map(r=><button key={r.label} aria-pressed={roomId===r.label} onClick={()=>setRoomId(r.label)} data-testid={"room-option-"+r.label}
                    className={cn("flex flex-wrap items-center justify-between gap-3 rounded-lg p-4 text-left text-sm transition",roomId===r.label?"bg-blue-50 ring-1 ring-blue-400":"bg-slate-50 hover:shadow-md")}>
                    <span className="flex items-center gap-3"><BedDouble className="text-violet-brand"/><span><strong>{r.room_type==="custom"?r.label:roomTypeLabel(r.room_type)}</strong><small className="block text-emerald-700">{r.beds_left} available {r.discount>0&&" · "+r.discount+"% off "+(r.discount_target==="deposit"?"deposit":"rent")}</small></span></span>
                    <span className="text-right"><strong>{inr(r.rent_amount)}{r.max_price>r.rent_amount&&" – "+inr(r.max_price)}</strong> / month<small className="block text-ink-2">{r.deposit_amount?"Security deposit "+inr(r.deposit_amount):"No security deposit"}</small></span>
                  </button>)}
                </div>
              </div>
              {!!p.reviews?.length&&<section className="card-soft divide-y divide-line rounded-lg px-5">
                <h2 className="py-4 font-semibold">Resident reviews</h2>
                {p.reviews.map((r,i)=><article key={i} className="py-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2 font-medium"><Star size={16} className="fill-amber-400 text-amber-500"/>{r.rating} / 5 <span className="text-xs text-ink-2">Resident · {new Date(r.updated_at).toLocaleDateString("en-IN")}</span></div>
                  <p className="mt-2 whitespace-pre-wrap break-words text-ink-2">{r.comment}</p>
                </article>)}
              </section>}
            </div>
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <div className="card-soft p-5 sm:p-6" data-testid="booking-panel">
                <p className="text-sm text-ink-2">{selected?"Monthly rent":"Starting from"}</p>
                <p className="text-3xl font-extrabold text-violet-brand">{inr(selected?.rent_amount??p.price_from)}<span className="text-sm font-medium text-ink-2"> / month</span></p>
                <p className="mt-3 text-sm text-ink-2">{selected?<><strong className="capitalize">{selected.label}</strong> · {inr(selected.rent_amount)} / month</>:"Choose an available room type to continue."}</p>
                {!!p.house_rules?.length&&<section className="my-4 rounded-lg bg-slate-50 p-4 text-sm"><strong>Hostel rules</strong><ul className="mt-2 list-disc space-y-1 pl-4 break-words">{p.house_rules.map((rule,i)=><li key={i}>{rule}</li>)}</ul></section>}
                <label className="mt-3 block text-sm">Preferred check-in<input className="rn-field mt-2" type="date" min={p.business_date} value={moveIn} onChange={e=>setMoveIn(e.target.value)}/></label>
                <textarea maxLength={2000} value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} placeholder="Introduce yourself — college, move-in date…" className="mt-3 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-violet-brand" data-testid="booking-message-input" />
                {meLoading ? <Loading label="Checking account" layout="button" className="mt-3" />
                  : !me ? <AuthModalLink to={`/login?redirect=${encodeURIComponent(`/property/${id}`)}`} className="btn-pill mt-3 w-full" data-testid="booking-login-button">Sign in to book</AuthModalLink>
                  : me.profile.role !== "student" ? <p className="mt-3 rounded-xl bg-lav-3 p-3 text-xs text-ink-2" data-testid="booking-role-note">Booking requests are made from a student account.</p>
                  : <>{!!selected?.deposit_amount&&<>
                  <p className="my-3 text-xs leading-5 text-ink-2">{p.quick?"Reserve an available bed and pay in My Stay.":"The owner must accept your request before you can pay."} After payment, the owner reviews documents and confirms your room and check-in.</p>
                  {p.quick&&<ProfileGate ready={info.data?.ready} to={"/property/"+p.id}/>}
                  <button className="btn-pill w-full" disabled={book.isPending||(p.quick&&!info.data?.ready)} onClick={()=>book.mutate(true)}>{p.quick?"Reserve with ":"Request to pay "}{inr(selected.deposit_amount)} deposit</button></>}
                  <button onClick={()=>book.mutate(false)} disabled={book.isPending||!selected} className={cn(selected?.deposit_amount?"btn-soft":"btn-pill","mt-3 w-full")} data-testid="booking-submit-button">{book.isPending?"Sending…":p.quick&&!selected?.deposit_amount?"Book now":selected?.deposit_amount?"Message & request":"Request to book"}</button></>}
                {me?.profile.role === "student" && <Link to={`/student/smart-match?property=${p.id}`} className="btn-soft mt-2 w-full" data-testid="property-smart-match-button">See my best-match room</Link>}
              </div>
            </aside>
          </div>
        )}
      </div>
      <PublicFooter />
    </div>
  );
}

export function About() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash === "#help") document.getElementById("help")?.focus();
  }, [hash]);
  return (
    <div className="app-page-background min-h-screen bg-lav">
      <PublicHeader />
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <span className="eyebrow">About</span>
        <h1 className="mt-3 text-3xl font-extrabold text-ink" data-testid="page-title">Every property. Every bed. Every resident. One OS.</h1>
        <p className="mt-4 text-ink-2">Residential Nexus digitises hostels, PGs and co-living spaces. Students discover verified stays with explainable smart matching, pay rent and bills, report issues with SLA tracking, order home-cooked food and chat with owners. Owners manage properties, rooms, beds, tenants, booking requests, rent collection and maintenance from one dashboard — and admins oversee the whole platform.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {[["For Students", "Smart Match, rent & bills, wallet, food, chat"], ["For Owners", "Rooms & beds, tenants, rent ledger, tickets"], ["For Admins", "Users, properties, bookings, revenue oversight"]].map(([t, d]) => (
            <div key={t} className="card-soft p-5"><p className="font-bold text-ink">{t}</p><p className="mt-1 text-sm text-ink-2">{d}</p></div>
          ))}
        </div>
        <div id="help" tabIndex={-1} className="card-soft mt-8 scroll-mt-20 p-5"><p className="flex items-center gap-2 font-bold text-ink"><Headphones className="h-5 w-5 text-violet-brand" />Help & Contact</p><p className="mt-1 text-sm text-ink-2">Questions or want to list as a home cook? Sign in and message the Support Team from Messages.</p></div>
      </div>
      <PublicFooter />
    </div>
  );
}

export function Pills() { return <Pill tone="violet">x</Pill>; }
