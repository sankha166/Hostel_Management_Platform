import { HeroSnow, isChristmasSeason } from "@/components/Christmas";
import { LandingOffer } from "@/components/LandingOffer";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { MapView, PropertyMap, googleMapsUrl } from "@/components/MapPicker";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  BadgeCheck, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Cpu, GraduationCap, Headphones, Home as HomeIcon,
  Heart, KeyRound, LayoutDashboard, List, Mail, Map as MapIcon, MapPin, MessageSquare, Search, ShieldCheck, SlidersHorizontal, Sparkles, Star, Users, Zap, ChefHat, BedDouble, Building, Landmark, Castle, Mountain, Waves,
} from "lucide-react";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import type { Booking, PropertyCard, PropertyDetail, PropertySearchFacets, PropertySearchResult } from "@/lib/types";
import { PublicFooter, PublicHeader, Newsletter } from "@/components/public";
import { AuthModalLink } from "@/components/AuthModalLink";
import { Empty, Pill, PropertyCardView } from "@/components/shell";
import { FALLBACK_IMG, IMAGES, inr, roomTypeLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useMe } from "@/lib/useMe";
import { queryClient } from "@/lib/queryClient";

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
    <article className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-[#DCE5EF] bg-white shadow-[0_3px_12px_rgba(27,65,112,.07)] transition-shadow hover:shadow-[0_8px_20px_rgba(27,65,112,.12)] md:h-[248px] md:flex-row" data-testid={`property-card-${p.id}`}>
      <div className="relative aspect-[1.05/1] w-full shrink-0 overflow-hidden bg-[#EAF1F8] md:aspect-auto md:h-full md:w-[28%]">
        <img src={p.images[0] || FALLBACK_IMG} alt={p.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 hover:scale-105" />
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
            <span className="flex items-center gap-1 rounded-lg bg-[#FFF4E8] px-2 py-1 text-xs font-bold text-[#A95108]"><Star className="h-3.5 w-3.5 fill-[#F07818] text-[#F07818]" />{p.rating.toFixed(1)}<span className="font-normal text-[#667B93]">({p.reviews_count})</span></span>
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

const SAMPLE_PROPERTIES: import("@/lib/types").PropertyCard[] = [
  {
    id: "sample-1",
    name: "Sunrise Boys Hostel",
    type: "hostel",
    city: "Kolkata",
    address: "12 Lake Road, Ballygunge",
    state: "West Bengal",
    district: "Kolkata",
    pincode: "700019",
    lat: 22.5261, lng: 88.3639,
    amenities: ["Wi-Fi", "Laundry", "CCTV", "Water Purifier"],
    images: ["https://images.unsplash.com/photo-1555854877-bab0e564b8d5?auto=format&fit=crop&w=800&q=80"],
    rating: 4.5, reviews_count: 38,
    price_from: 5500,
    owner_name: "Rajan Mehta",
    meals_available: true,
    gender_policy: "male",
    status: "active",
    recommended_for: "students",
    occupancy_types: ["single", "double"],
    beds_available: 4,
  },
  {
    id: "sample-2",
    name: "Green Leaf PG for Girls",
    type: "pg",
    city: "Bangalore",
    address: "7 BTM 2nd Stage, Near Forum Mall",
    state: "Karnataka",
    district: "Bangalore Urban",
    pincode: "560076",
    lat: 12.9165, lng: 77.6101,
    amenities: ["Wi-Fi", "AC", "Housekeeping", "Security"],
    images: ["https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=800&q=80"],
    rating: 4.7, reviews_count: 61,
    price_from: 8000,
    owner_name: "Priya Nair",
    meals_available: false,
    gender_policy: "female",
    status: "active",
    recommended_for: "students",
    occupancy_types: ["single", "double", "triple"],
    beds_available: 7,
  },
];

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
  {props.isLoading && [0, 1, 2].map((i) => <div key={i} className="card-soft h-[270px] rounded-xl animate-pulse sm:h-[300px]" />)}
  {props.isError && (
    <div className="sm:col-span-2 lg:col-span-3">
      <Empty
        icon={<img src="/unavailable.png" alt="Listings unavailable" className="h-60 w-60 object-contain" />}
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

      {/* HOW IT WORKS */}
      <section className="bg-gradient-to-b from-[#F0F6FF] to-white py-16 sm:py-20">
        <div className="mx-auto max-w-5xl px-4 sm:px-6">
          {/* Header */}
          <div className="text-center">
            <span className="eyebrow">Simple Process</span>
            <h2 className="mt-3 text-2xl font-extrabold text-ink sm:text-3xl lg:text-4xl">
              Get Settled in{" "}
              <span className="text-violet-brand">3 Easy Steps</span>
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ink-2 sm:text-base">
              From searching your ideal hostel to moving in — we make every step straightforward and stress-free.
            </p>
          </div>

          {/* Steps */}
          <div className="relative mt-12 grid grid-cols-1 gap-6 sm:grid-cols-3 sm:gap-4">
            {/* Dashed connector — desktop only */}
            <div className="pointer-events-none absolute inset-x-0 top-[2.75rem] hidden border-t-2 border-dashed border-violet-brand/20 sm:block" style={{ left: "calc(16.66% + 2rem)", right: "calc(16.66% + 2rem)" }} />

            {[
              {
                n: 1,
                icon: <MapPin className="h-7 w-7" />,
                title: "Discover Hostels",
                desc: "Search verified hostels by city, budget, and amenities. Use AI-powered filters to find your perfect match instantly.",
              },
              {
                n: 2,
                icon: <MessageSquare className="h-7 w-7" />,
                title: "Connect & Visit",
                desc: "Chat with property owners, ask questions, and schedule an in-person or virtual visit before committing.",
              },
              {
                n: 3,
                icon: <KeyRound className="h-7 w-7" />,
                title: "Move In & Settle",
                desc: "Confirm your booking, complete KYC, pay securely, and move in — with 24/7 support every step of the way.",
              },
            ].map((s) => (
              <div
                key={s.n}
                className="card-soft card-hover relative flex flex-col items-center rounded-lg p-7 text-center"
              >
                {/* Step number badge */}
                <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 flex h-7 w-7 items-center justify-center rounded-full bg-[#1765C0] text-xs font-bold text-white shadow-sm">
                  {s.n}
                </span>

                {/* Icon circle */}
                <span className="flex h-16 w-16 items-center justify-center rounded-lg bg-lav-2 text-violet-brand">
                  {s.icon}
                </span>

                {/* Text */}
                <p className="mt-4 text-base font-bold text-ink">{s.title}</p>
                <p className="mt-2 text-sm leading-relaxed text-ink-2">{s.desc}</p>
              </div>
            ))}
          </div>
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

export function Explore() {
  const [sp, setSp] = useSearchParams();
  const searchText = sp.get("q") || "";
  const emptyFilters = {
    city: "",
    area: "",
    pincode: "",
    minPrice: "",
    maxPrice: "",
    propertyType: "",
    amenities: [] as string[],
    genderPolicy: "",
    occupancyType: "",
    mealsOnly: false,
    minRating: "",
  };
  const initialFilters = {
    ...emptyFilters,
    city: sp.get("city") || "",
  };
  const [searchDraft, setSearchDraft] = useState(searchText);
  const [filterDraft, setFilterDraft] = useState(initialFilters);
  const [appliedFilters, setAppliedFilters] = useState(initialFilters);
  const [sort, setSort] = useState("recommended");
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"list" | "map">("list");
  const { wished, onWish } = useWishlist();
  const facets = useQuery({ queryKey: ["property-search-facets"], queryFn: () => apiGet<PropertySearchFacets>("/properties/facets") });
  const props = useQuery({
    queryKey: ["properties", "search", appliedFilters, searchText, sort, page, view],
    queryFn: () => {
      const params = new URLSearchParams({
        limit: String(view === "map" ? 100 : 24),
        offset: String(view === "map" ? 0 : page * 24),
        sort,
      });
      if (appliedFilters.city) params.set("city", appliedFilters.city);
      if (appliedFilters.area) params.set("area", appliedFilters.area);
      if (appliedFilters.pincode) params.set("pincode", appliedFilters.pincode);
      if (searchText) params.set("search", searchText);
      if (appliedFilters.minPrice) params.set("min_price", appliedFilters.minPrice);
      if (appliedFilters.maxPrice) params.set("max_price", appliedFilters.maxPrice);
      if (appliedFilters.propertyType) params.set("property_type", appliedFilters.propertyType);
      if (appliedFilters.genderPolicy) params.set("gender_policy", appliedFilters.genderPolicy);
      if (appliedFilters.occupancyType) params.set("occupancy_type", appliedFilters.occupancyType);
      if (appliedFilters.mealsOnly) params.set("meals_available", "true");
      if (appliedFilters.minRating) params.set("min_rating", appliedFilters.minRating);
      appliedFilters.amenities.forEach((amenity) => params.append("amenities", amenity));
      return apiGet<PropertySearchResult>(`/properties/search?${params.toString()}`);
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
  const applyFilters = () => {
    if (filterDraft.minPrice && filterDraft.maxPrice && Number(filterDraft.minPrice) > Number(filterDraft.maxPrice)) {
      toast.error("Minimum rent cannot be higher than maximum rent");
      return;
    }
    setAppliedFilters({ ...filterDraft });
    setPage(0);
    const params = new URLSearchParams();
    if (filterDraft.city) params.set("city", filterDraft.city);
    if (searchDraft.trim()) params.set("q", searchDraft.trim());
    setSp(params, { replace: true });
  };
  const clearFilters = () => {
    const cleared = { ...emptyFilters };
    setFilterDraft(cleared);
    setAppliedFilters(cleared);
    setSearchDraft("");
    setSp({}, { replace: true });
    setSort("recommended");
    setPage(0);
  };
  const toggleAmenity = (amenity: string) => {
    setFilterDraft((current) => ({
      ...current,
      amenities: current.amenities.includes(amenity)
        ? current.amenities.filter((item) => item !== amenity)
        : [...current.amenities, amenity],
    }));
  };
  return (
    <div className="app-page-background min-h-screen bg-[#F8F5F2]">
      <PublicHeader />
      <div className="mx-auto max-w-7xl px-4 py-0 sm:px-6 lg:px-8">
        <form className="mt-5 flex flex-col gap-2 rounded-2xl border border-[#DCE5EF] bg-white p-3 shadow-[0_5px_18px_rgba(21,58,101,.08)] sm:flex-row" data-testid="explore-search-form" onSubmit={(e) => { e.preventDefault(); applyFilters(); }}>
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#DCE5EF] px-3">
            <Search className="h-4 w-4 shrink-0 text-[#1765C0]" />
            <input value={searchDraft} onChange={(e) => setSearchDraft(e.target.value)} placeholder="Search by property, landmark or neighbourhood" className="w-full min-w-0 py-2.5 text-sm text-[#17375F] outline-none placeholder:text-[#8798AA]" data-testid="explore-text-input" />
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
                  <input value={filterDraft.area} onChange={(e) => setFilterDraft({ ...filterDraft, area: e.target.value })} placeholder="e.g. Koramangala" className="mt-1.5 w-full rounded-xl border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm font-normal text-[#17375F] outline-none placeholder:text-[#9AAABC] focus:border-[#1765C0]" data-testid="explore-filter-area" />
                </label>
                <label className="block text-[11px] font-medium text-[#667B93]">PIN code
                  <input inputMode="numeric" maxLength={6} value={filterDraft.pincode} onChange={(e) => setFilterDraft({ ...filterDraft, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })} placeholder="6-digit PIN" className="mt-1.5 w-full rounded-xl border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm font-normal text-[#17375F] outline-none placeholder:text-[#9AAABC] focus:border-[#1765C0]" data-testid="explore-filter-pincode" />
                </label>
                </div>
              </FilterSection>
              <FilterSection title="Monthly rent (₹)">
                <div className="grid grid-cols-2 gap-2">
                  <label className="min-w-0 text-[11px] text-[#667B93]">Minimum
                    <input aria-label="Minimum monthly rent" type="number" min="0" value={filterDraft.minPrice} onChange={(e) => setFilterDraft({ ...filterDraft, minPrice: e.target.value })} placeholder="₹ min" className="mt-1.5 w-full min-w-0 rounded-xl border border-[#DCE5EF] bg-white px-3 py-2 text-sm text-[#17375F] outline-none focus:border-[#1765C0]" data-testid="explore-min-price" />
                  </label>
                  <label className="min-w-0 text-[11px] text-[#667B93]">Maximum
                    <input aria-label="Maximum monthly rent" type="number" min="0" value={filterDraft.maxPrice} onChange={(e) => setFilterDraft({ ...filterDraft, maxPrice: e.target.value })} placeholder="₹ max" className="mt-1.5 w-full min-w-0 rounded-xl border border-[#DCE5EF] bg-white px-3 py-2 text-sm text-[#17375F] outline-none focus:border-[#1765C0]" data-testid="explore-max-price" />
                  </label>
                </div>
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
            <div className="mt-5 border-t border-[#E6EDF4] pt-4">
              <button type="button" onClick={applyFilters} disabled={props.isFetching} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1765C0] px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-[#12529C] disabled:cursor-wait disabled:opacity-60" data-testid="explore-apply-filters">
                <SlidersHorizontal className="h-4 w-4" />{props.isFetching ? "Updating results…" : "Apply filters"}
              </button>
              <p className="mt-2 text-center text-[11px] text-[#8798AA]">{activeFilters ? `${activeFilters} filter${activeFilters === 1 ? "" : "s"} applied` : "No filters applied"}</p>
            </div>
          </aside>
          <section className="w-full min-w-0 max-w-[820px]">
            <div className="flex flex-col gap-3 rounded-2xl border border-[#DCE5EF] bg-white p-4 shadow-[0_4px_18px_rgba(27,65,112,.05)] sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-bold text-[#17375F]" data-testid="explore-result-count">{props.isLoading ? "Loading listings…" : `Showing ${firstResult}–${lastResult} of ${total} properties`}</p>
                <p className="mt-0.5 text-xs text-[#667B93]">{activeFilters ? "Results match your applied filters." : "Browse all active listings."}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="explore-sort">Sort listings</label>
                <select id="explore-sort" value={sort} onChange={(e) => { setSort(e.target.value); setPage(0); }} className="min-w-40 rounded-xl border border-[#DCE5EF] bg-white px-3 py-2 text-sm text-[#17375F] outline-none focus:border-[#1765C0]" data-testid="explore-sort">
                  <option value="recommended">Short By</option><option value="rating">Highest rated</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option>
                </select>
                <div className="inline-flex rounded-xl border border-[#DCE5EF] bg-[#F7FAFD] p-1" role="group" aria-label="Result view">
                  <button type="button" onClick={() => { setView("list"); setPage(0); }} aria-pressed={view === "list"} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold", view === "list" ? "bg-[#1765C0] text-white shadow-sm" : "text-[#526B85] hover:bg-white")} data-testid="explore-list-view"><List className="h-4 w-4" />List</button>
                  <button type="button" onClick={() => { setView("map"); setPage(0); }} aria-pressed={view === "map"} className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold", view === "map" ? "bg-[#1765C0] text-white shadow-sm" : "text-[#526B85] hover:bg-white")} data-testid="explore-map-view"><MapIcon className="h-4 w-4" />Map</button>
                </div>
              </div>
            </div>
            {props.isError && <div className="mt-4"><Empty title="Listings are unavailable right now" hint="Please try again in a moment." action={<button onClick={() => props.refetch()} className="rounded-lg bg-[#1765C0] px-4 py-2 text-sm font-semibold text-white">Retry</button>} /></div>}
            {!props.isError && props.isLoading && <div className="mt-4 grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl border border-[#DCE5EF] bg-white" />)}</div>}
            {!props.isLoading && !props.isError && listings.length === 0 && <div className="mt-4"><Empty title="No matching stays" hint="Try changing your search or clearing some filters." action={activeFilters > 0 ? <button onClick={clearFilters} className="rounded-lg bg-[#1765C0] px-4 py-2 text-sm font-semibold text-white">Clear all filters</button> : undefined} /></div>}
            {!props.isLoading && !props.isError && listings.length > 0 && (view === "map"
              ? <div className="mt-4">
                {total > listings.length && <p className="mb-2 text-xs text-[#667B93]">Map shows the first {listings.length} matches. Add filters to narrow the results.</p>}
                <PropertyMap properties={listings} />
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
  const selected=q.data?.rooms.find(r=>r.label===roomId);
  const book = useMutation({
    mutationFn: (priority:boolean) => apiPost<Booking>("/bookings", {property_id:id,category:roomId,priority,expected_rent:selected?.rent_amount,expected_deposit:selected?.deposit_amount,message:msg}),
    onSuccess: (b) => { if(b.status==="holding"){queryClient.invalidateQueries();navigate("/student/stay");return} toast.success(b.status==="approved"?"Allocated. Open My Stay for your agreement and payment.":"Booking request sent! The owner will respond in Messages.");queryClient.invalidateQueries(); setMsg(""); queryClient.invalidateQueries({ queryKey: ["my-bookings"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const p = q.data;
  return (
    <div className="app-page-background min-h-screen bg-lav">
      <PublicHeader />
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-1 text-sm font-semibold text-violet-brand" data-testid="back-button"><ChevronLeft className="h-4 w-4" />Back</button>
        {q.isLoading && <div className="card-soft h-96 animate-pulse" />}
        {q.isError && <Empty title="Property not found" hint="It may have been removed." action={<Link to="/explore" className="btn-pill">Explore hostels</Link>} />}
        {p && (
          <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <div className="space-y-5">
              <div className="card-soft overflow-hidden">
                <img src={p.images[img] || FALLBACK_IMG} alt={p.name} className="h-64 w-full object-cover sm:h-96" data-testid="property-main-image" />
                {p.images.length > 1 && <div className="flex gap-2 p-3">{p.images.map((u, i) => <button key={u + i} onClick={() => setImg(i)} data-testid={`property-thumb-${i}`} className={cn("h-14 w-20 overflow-hidden rounded-lg ring-2", i === img ? "ring-violet-brand" : "ring-transparent")}><img src={u} alt="" className="h-full w-full object-cover" /></button>)}</div>}
              </div>
              <div className="card-soft p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h1 className="text-2xl font-extrabold text-ink" data-testid="property-name">{p.name}</h1>
                    <p className="mt-1 flex items-center gap-1 text-sm text-ink-2"><MapPin className="h-4 w-4" />{p.address}, {p.city}</p>
                  </div>
                  <div className="flex items-center gap-1 rounded-xl bg-lav-3 px-3 py-1.5 text-sm font-bold"><Star className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />{p.rating.toFixed(1)} <span className="font-medium text-ink-2">({p.reviews_count})</span></div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-ink-2">{p.description}</p>
                <div className="mt-4 flex flex-wrap gap-2">{p.amenities.map((a) => <span key={a} className="chip !text-xs">{a}</span>)}</div>
                <div className="mt-4 flex flex-wrap gap-4 text-sm text-ink-2"><span className="capitalize">Type: <b className="text-ink">{p.type}</b></span><span>Occupancy: <b className="text-ink">{p.occupancy}%</b></span><span>Owner: <b className="text-ink">{p.owner_name}</b></span>{p.recommended_for && <span>For: <b className="text-ink">{p.recommended_for === "both" ? "Students & professionals" : p.recommended_for.replace("_", " ")}</b></span>}</div>
                {(p.lat != null && p.lng != null) && <div className="mt-5"><MapView lat={p.lat} lng={p.lng} />
                  <a href={p.maps_url || googleMapsUrl(p.lat, p.lng)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-violet-brand hover:underline" data-testid="property-google-maps-link"><MapPin className="h-3.5 w-3.5" />Get directions on Google Maps</a></div>}
                {p.contact_phone && <p className="mt-3 text-sm text-ink-2" data-testid="property-contact">Contact: <b className="text-ink">{p.contact_name || p.owner_name}</b> · <a href={`tel:${p.contact_phone.replace(/\s/g, "")}`} className="font-semibold text-violet-brand">{p.contact_phone}</a></p>}
              </div>
              <div className="card-soft p-5 sm:p-6">
                <h2 className="font-semibold text-ink">Available room types</h2>
                <div className="mt-4 grid gap-3" data-testid="property-rooms-list">
                  {!p.rooms.length && <p>No beds currently available</p>}
                  {p.rooms.map(r=><button key={r.label} aria-pressed={roomId===r.label} onClick={()=>setRoomId(r.label)} data-testid={"room-option-"+r.label}
                    className={cn("flex flex-wrap items-center justify-between gap-3 rounded-lg p-4 text-left text-sm transition",roomId===r.label?"bg-blue-50 ring-1 ring-blue-400":"bg-slate-50 hover:shadow-md")}>
                    <span className="flex items-center gap-3"><BedDouble className="text-violet-brand"/><span><strong>{r.room_type==="custom"?r.label:roomTypeLabel(r.room_type)}</strong><small className="block text-emerald-700">{r.beds_left} available {r.discount>0&&" · "+r.discount+"% off"}</small></span></span>
                    <span className="text-right"><strong>{inr(r.rent_amount)}{r.max_price>r.rent_amount&&" – "+inr(r.max_price)}</strong> / month<small className="block text-ink-2">{r.deposit_amount?"Security deposit "+inr(r.deposit_amount):"No security deposit"}</small></span>
                  </button>)}
                </div>
              </div>
            </div>
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <div className="card-soft p-5 sm:p-6" data-testid="booking-panel">
                <p className="text-sm text-ink-2">{selected?"Monthly rent":"Starting from"}</p>
                <p className="text-3xl font-extrabold text-violet-brand">{inr(selected?.rent_amount??p.price_from)}<span className="text-sm font-medium text-ink-2"> / month</span></p>
                <p className="mt-3 text-sm text-ink-2">{selected?<><strong className="capitalize">{selected.label}</strong> · {inr(selected.rent_amount)} / month</>:"Choose an available room type to continue."}</p>
                {!!p.house_rules?.length&&<section className="my-4 rounded-lg bg-slate-50 p-4 text-sm"><strong>Hostel rules</strong><ul className="mt-2 list-disc space-y-1 pl-4 break-words">{p.house_rules.map((rule,i)=><li key={i}>{rule}</li>)}</ul></section>}
                <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} placeholder="Introduce yourself — college, move-in date…" className="mt-3 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-violet-brand" data-testid="booking-message-input" />
                {meLoading ? <div className="mt-3 h-11 animate-pulse rounded-full bg-lav-2" />
                  : !me ? <AuthModalLink to={`/login?redirect=${encodeURIComponent(`/property/${id}`)}`} className="btn-pill mt-3 w-full" data-testid="booking-login-button">Sign in to book</AuthModalLink>
                  : me.profile.role !== "student" ? <p className="mt-3 rounded-xl bg-lav-3 p-3 text-xs text-ink-2" data-testid="booking-role-note">Booking requests are made from a student account.</p>
                  : <>{!!selected?.deposit_amount&&<><p className="my-3 text-xs text-ink-2">Reserve a bed and pay the security deposit in My Stay. Your booking is confirmed as soon as payment is verified. Standard requests need owner approval.</p><button className="btn-pill w-full" disabled={book.isPending} onClick={()=>book.mutate(true)}>Reserve with {inr(selected.deposit_amount)} deposit</button></>}<button onClick={() => book.mutate(false)} disabled={book.isPending||!selected} className={cn(selected?.deposit_amount?"btn-soft":"btn-pill","mt-3 w-full")} data-testid="booking-submit-button">{book.isPending ? "Sending…" : p.quick&&!selected?.deposit_amount?"Book now":"Request to Book"}</button></>}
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

  const audiences = [
    {
      icon: <GraduationCap className="h-6 w-6" />,
      title: "For Students",
      color: "from-blue-500/10 to-blue-500/5",
      ring: "ring-blue-200",
      iconBg: "bg-blue-50 text-blue-600",
      features: [
        { icon: <Sparkles className="h-4 w-4" />, text: "AI-powered smart room matching" },
        { icon: <ShieldCheck className="h-4 w-4" />, text: "Verified, KYC-approved properties" },
        { icon: <Zap className="h-4 w-4" />, text: "Instant booking & secure wallet" },
        { icon: <ChefHat className="h-4 w-4" />, text: "Home-cooked food delivery" },
        { icon: <MessageSquare className="h-4 w-4" />, text: "Direct chat with owners" },
      ],
    },
    {
      icon: <Building className="h-6 w-6" />,
      title: "For Owners",
      color: "from-violet-500/10 to-violet-500/5",
      ring: "ring-violet-200",
      iconBg: "bg-violet-50 text-violet-600",
      features: [
        { icon: <BedDouble className="h-4 w-4" />, text: "Manage rooms, beds & availability" },
        { icon: <Users className="h-4 w-4" />, text: "Tenant profiles & booking requests" },
        { icon: <Zap className="h-4 w-4" />, text: "Automated rent collection" },
        { icon: <BadgeCheck className="h-4 w-4" />, text: "Maintenance tickets with SLA tracking" },
        { icon: <LayoutDashboard className="h-4 w-4" />, text: "Unified owner dashboard" },
      ],
    },
    {
      icon: <ChefHat className="h-6 w-6" />,
      title: "For Home Cooks",
      color: "from-emerald-500/10 to-emerald-500/5",
      ring: "ring-emerald-200",
      iconBg: "bg-emerald-50 text-emerald-600",
      features: [
        { icon: <Zap className="h-4 w-4" />, text: "List your meals & daily menu" },
        { icon: <Users className="h-4 w-4" />, text: "Reach students in your locality" },
        { icon: <Star className="h-4 w-4" />, text: "Build your reputation with ratings" },
        { icon: <MessageSquare className="h-4 w-4" />, text: "Take orders via in-app messaging" },
        { icon: <BadgeCheck className="h-4 w-4" />, text: "Get paid securely through the platform" },
      ],
    },
  ];

  const stats = [
    { value: "10K+", label: "Students Housed" },
    { value: "500+", label: "Verified Properties" },
    { value: "3-in-1", label: "Roles Supported" },
    { value: "24/7", label: "Support Available" },
  ];

  return (
    <div className="app-page-background min-h-screen">
      <PublicHeader />

      {/* Hero */}
      <section className="bg-gradient-to-b from-[#EEF4FF] to-white py-16 sm:py-20">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6">
          <span className="eyebrow">About Residential Nexus</span>
          <h1
            className="mt-4 text-3xl font-extrabold leading-tight text-ink sm:text-4xl lg:text-5xl"
            data-testid="page-title"
          >
            Every property. Every bed.{" "}
            <span className="text-violet-brand">Every resident.</span>
            <br className="hidden sm:block" /> One platform.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-ink-2">
            Residential Nexus digitises hostels, PGs, and co-living spaces end-to-end.
            Students find verified stays with AI-powered matching, owners manage everything
            from one dashboard, and home cooks bring nutritious meals right to the doorstep.
          </p>
        </div>

        {/* Stats strip */}
        <div className="mx-auto mt-12 max-w-3xl px-4 sm:px-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {stats.map((s) => (
              <div
                key={s.label}
                className="flex flex-col items-center rounded-2xl bg-white px-4 py-5 shadow-sm ring-1 ring-blue-100"
              >
                <span className="text-2xl font-extrabold text-violet-brand">{s.value}</span>
                <span className="mt-1 text-center text-xs font-medium text-ink-2">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Mission */}
      <section className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
        <div className="rounded-2xl bg-gradient-to-br from-[#1765E8] to-[#1252C0] p-8 text-white shadow-lg sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-200">Our Mission</p>
          <h2 className="mt-3 text-xl font-bold leading-snug sm:text-2xl">
            Making student accommodation simple, safe, and transparent — for everyone involved.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-blue-100">
            We believe finding and managing a hostel shouldn't be a painful, opaque process.
            By bringing students, owners, and home cooks onto one connected platform, we
            eliminate paperwork, reduce friction, and let everyone focus on what matters.
          </p>
        </div>
      </section>

      {/* Audience cards */}
      <section className="mx-auto max-w-4xl px-4 pb-14 sm:px-6">
        <div className="text-center">
          <span className="eyebrow">Built For Everyone</span>
          <h2 className="mt-3 text-2xl font-extrabold text-ink sm:text-3xl">
            One platform, three powerful experiences
          </h2>
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-3">
          {audiences.map((a) => (
            <div
              key={a.title}
              className={`flex flex-col rounded-2xl bg-gradient-to-b ${a.color} p-6 ring-1 ${a.ring} shadow-sm`}
            >
              {/* Header */}
              <div className="flex items-center gap-3">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${a.iconBg} shadow-sm`}>
                  {a.icon}
                </span>
                <p className="text-base font-bold text-ink">{a.title}</p>
              </div>
              {/* Feature list */}
              <ul className="mt-5 flex flex-col gap-2.5">
                {a.features.map((f) => (
                  <li key={f.text} className="flex items-start gap-2.5 text-sm text-ink-2">
                    <span className="mt-0.5 shrink-0 text-violet-brand">{f.icon}</span>
                    {f.text}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {/* Help & Contact */}
      <section className="mx-auto max-w-4xl px-4 pb-16 sm:px-6">
        <div
          id="help"
          tabIndex={-1}
          className="scroll-mt-20 rounded-2xl border border-blue-100 bg-white p-7 shadow-sm sm:p-8"
        >
          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-lav-2 text-violet-brand">
                <Headphones className="h-5 w-5" />
              </span>
              <div>
                <p className="font-bold text-ink">Help &amp; Contact</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-2">
                  Have questions, or want to list as a home cook? Sign in and message our
                  Support Team directly from the Messages section — we respond within 24 hours.
                </p>
              </div>
            </div>
            <AuthModalLink
              to="/messages"
              className="btn-pill shrink-0 gap-2 px-5 py-2 text-sm"
            >
              <Mail className="h-4 w-4" />
              Message Support
            </AuthModalLink>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}

export function Pills() { return <Pill tone="violet">x</Pill>; }
