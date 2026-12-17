import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { MapView, googleMapsUrl } from "@/components/MapPicker";
import { useMemo, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight, BadgeCheck, CalendarDays, ChevronLeft, ChevronRight, Cpu, GraduationCap, Headphones, Home as HomeIcon,
  MapPin, Search, ShieldCheck, Star, Users, Zap, ChefHat, BedDouble, Building, Landmark, Castle, Mountain, Waves, Heart, User, SlidersHorizontal, List, Map as MapIcon, X,
} from "lucide-react";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import type { Booking, PropertyCard, PropertyDetail } from "@/lib/types";
import { PublicFooter, PublicHeader, Newsletter } from "@/components/public";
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
  const toggle = useMutation({
    mutationFn: (id: string) => apiPost<{ wished: boolean }>(`/wishlist/${id}`),
    onSuccess: (r) => { toast.success(r.wished ? "Saved to wishlist" : "Removed from wishlist"); queryClient.invalidateQueries({ queryKey: ["wishlist-ids"] }); queryClient.invalidateQueries({ queryKey: ["wishlist"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const onWish = (id: string) => {
    if (!me) { navigate("/login"); return; }
    if (!isStudent) { toast.info("Wishlist is for student accounts"); return; }
    toggle.mutate(id);
  };
  return { wished: new Set(ids.data ?? []), onWish };
}

export function Landing() {
  const navigate = useNavigate();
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

  return (
    <div className="min-h-screen bg-white">
      <PublicHeader />
      {/* HERO — exact apartment photo extracted from the user's supplied reference */}
      <section className="relative bg-white" data-testid="landing-hero">
        <div className="relative h-[270px] overflow-hidden sm:h-[220px] lg:h-[180px]">
          <img
            src="/images/hero-reference.jpg"
            alt="Modern apartment buildings beneath a clear blue sky"
            className="absolute inset-0 h-full w-full object-fill"
            fetchPriority="high"
          />
          <div className="relative mx-auto flex h-full max-w-7xl items-start px-4 pt-6 sm:px-6 sm:pt-5 lg:px-8 lg:pt-5">
            <div className="max-w-[480px]">
              <h1 className="max-w-[450px] text-[34px] font-bold leading-[1.02] tracking-[-0.045em] text-[#102F57] sm:text-[40px] lg:text-[40px]" data-testid="hero-title">
                Find a place that<br />feels like <span className="text-[#F07818]">home.</span>
              </h1>
              <p className="mt-2 max-w-[420px] text-[12px] leading-[1.4] text-[#294563] sm:text-[13px]">
                Discover student-friendly hostels with AI,<br className="hidden sm:block" /> direct owner connections. <span className="font-semibold text-[#102F57]">No brokerage!</span>
              </p>
            </div>
          </div>
        </div>

        {/* Search controls centred beneath the image, not tucked under the left headline */}
        <div className="relative z-10 mx-auto flex max-w-7xl items-center justify-center gap-3 bg-white px-4 py-3 sm:px-6 lg:px-8">
          <form
            className="flex w-full max-w-[790px] flex-col gap-1.5 rounded-2xl border border-[#D8E3EF] bg-white p-1.5 shadow-[0_5px_18px_rgba(21,58,101,.12)] sm:flex-row sm:items-center sm:rounded-full"
            data-testid="hero-search-form"
            onSubmit={(e) => { e.preventDefault(); navigate(`/explore?city=${encodeURIComponent(q.city)}&q=${encodeURIComponent(q.text)}`); }}
          >
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full px-3 sm:border-r sm:border-[#E4EAF1]">
              <MapPin className="h-4 w-4 shrink-0 text-[#1765C0]" />
              <input value={q.city} onChange={(e) => setQ({ ...q, city: e.target.value })} placeholder="Kolkata, West Bengal" className="w-full min-w-0 bg-transparent py-2 text-xs text-[#203B5B] outline-none placeholder:text-[#8798AA]" data-testid="hero-city-input" />
            </label>
            <label className="flex min-w-0 flex-[1.4] items-center gap-2 rounded-full px-3">
              <Search className="h-4 w-4 shrink-0 text-[#6C8098]" />
              <input value={q.text} onChange={(e) => setQ({ ...q, text: e.target.value })} placeholder="Search hostels, e.g. near college..." className="w-full min-w-0 bg-transparent py-2 text-xs text-[#203B5B] outline-none placeholder:text-[#8798AA]" data-testid="hero-search-input" />
            </label>
            <button className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#F07818] px-5 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#D96816]" data-testid="hero-search-button">
              Search Hostels <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </form>
          <Link
            to="/register?role=owner"
            className="hidden shrink-0 items-center justify-center gap-2 rounded-full border border-[#D6E1ED] bg-white px-4 py-3 text-xs font-bold text-[#17375F] shadow-sm transition-colors hover:border-[#1765C0] hover:text-[#1765C0] sm:inline-flex"
            data-testid="hero-list-property-button"
          >
            <HomeIcon className="h-4 w-4 text-[#1765C0]" /> List Your Property
          </Link>
        </div>
        <div className="px-4 pb-3 sm:hidden">
          <Link to="/register?role=owner" className="flex items-center justify-center gap-2 rounded-full border border-[#D6E1ED] bg-white px-4 py-2.5 text-xs font-bold text-[#17375F]" data-testid="hero-list-property-button-mobile">
            <HomeIcon className="h-4 w-4 text-[#1765C0]" /> List Your Property
          </Link>
        </div>
      </section>

      {/* Trust strip — directly attached to the hero */}
      <section className="border-b border-[#E3EBF5] bg-[#F7FAFE]">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-[#CBD8E8] px-4 py-2 sm:px-6 md:grid-cols-4 lg:px-8">
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-bold text-[#27496F]"><Users className="h-4 w-4 text-[#1765C0]" />10K+ Students</div>
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-bold text-[#27496F]"><Building className="h-4 w-4 text-[#1765C0]" />500+ Verified Hostels</div>
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-bold text-[#27496F]"><ShieldCheck className="h-4 w-4 text-[#1765C0]" />Secure & Trusted</div>
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-bold text-[#27496F]"><Zap className="h-4 w-4 text-[#1765C0]" />Instant Booking</div>
        </div>
      </section>

      {/* ACCOMMODATIONS */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-3">
          <div><h2 className="text-xl font-bold tracking-tight text-[#17375F] sm:text-2xl">Available Accommodations</h2><p className="mt-1 text-xs text-[#6B7F96]">Find the perfect hostel in your city</p></div>
          <Link to="/explore" className="inline-flex items-center gap-1 text-xs font-semibold text-[#1765C0] hover:underline" data-testid="view-all-properties-button">View All <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
        <div className="mt-4 flex gap-2 overflow-x-auto pb-2 sm:flex-wrap" data-testid="city-filter-bar">
          {["All Cities", ...(cities.data ?? ["Kolkata", "Delhi", "Mumbai", "Bangalore", "Pune", "Hyderabad"])].map((c) => (
            <button key={c} onClick={() => setCity(c)} data-testid={`city-filter-${c.toLowerCase().replace(/\s+/g, "-")}`}
              className={cn("flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-colors duration-150",
                city === c ? "border-[#1765C0] bg-[#1765C0] text-white shadow-sm" : "border-line bg-white text-ink-2 hover:border-[#1765C0] hover:text-[#1765C0]")}>
              {CITY_ICONS[c] ?? <MapPin className="h-4 w-4" />}{c}
            </button>
          ))}
        </div>
        <div className="mt-5 grid w-full grid-cols-1 items-stretch gap-4 md:grid-cols-2 lg:grid-cols-3" data-testid="accommodations-grid">
          {props.isLoading && [0, 1, 2].map((i) => <div key={i} className="card-soft h-64 animate-pulse" />)}
          {props.isError && <div><Empty title="Listings are unavailable right now" hint="Please refresh in a moment." /></div>}
          {props.data?.length === 0 && <div><Empty title={`No hostels in ${city} yet`} hint="Try another city." /></div>}
          {!props.isError && props.data?.slice(0, 3).map((p) => (
            <article key={p.id} className="group flex min-h-[260px] w-full self-stretch overflow-hidden rounded-2xl border border-[#E1E9F2] bg-white shadow-[0_5px_20px_-16px_rgba(16,46,85,.28)] transition-shadow hover:shadow-[0_12px_28px_-18px_rgba(16,46,85,.30)] sm:min-h-[280px]" data-testid={`property-card-${p.id}`}>
              <div className="relative w-[40%] shrink-0 overflow-hidden bg-[#EAF3FF] sm:w-[40%]">
                <img src={p.images[0] || FALLBACK_IMG} alt={p.name} className="h-full min-h-[260px] w-full object-cover transition-transform duration-500 group-hover:scale-[1.03] sm:min-h-[280px]" loading="lazy" />
                <div className="absolute bottom-2 left-2 flex items-center gap-1 rounded-md bg-white/95 px-2 py-1 text-[10px] font-semibold text-[#203B5B] shadow-sm sm:bottom-3 sm:left-3 sm:text-xs">
                  <Star className="h-3 w-3 fill-[#F59E0B] text-[#F59E0B] sm:h-3.5 sm:w-3.5" /> {p.rating.toFixed(1)} <span className="font-normal text-[#71839A]">({p.reviews_count} reviews)</span>
                </div>
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-between p-4 sm:p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="line-clamp-1 text-sm font-bold text-[#17375F] sm:text-base">{p.name}</h3>
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-[#71839A] sm:text-xs"><MapPin className="h-3 w-3 shrink-0 text-[#1765C0]" />{p.city}</p>
                    </div>
                    {onWish && <button onClick={() => onWish(p.id)} data-testid={`wishlist-toggle-${p.id}`} aria-label="Save to wishlist" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E5ECF4] bg-white text-[#667B93] transition-colors hover:border-[#FECACA] hover:text-[#EF4444]"><Heart className={cn("h-4 w-4", wished.has(p.id) && "fill-[#EF4444] text-[#EF4444]")} /></button>}
                  </div>
                  <p className="mt-2 text-base font-bold text-[#1765C0] sm:mt-3 sm:text-lg">{inr(p.price_from)} <span className="text-[10px] font-medium text-[#71839A] sm:text-xs">/ month</span></p>
                  <div className="mt-2 flex flex-wrap gap-1 sm:mt-2.5">{p.amenities.slice(0, 3).map((a) => <span key={a} className="rounded-md bg-[#F3F7FC] px-2 py-1 text-[9px] font-medium text-[#526A85] sm:text-[10px]">{a}</span>)}</div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#EEF2F7] pt-2 sm:mt-3 sm:pt-3">
                  <span className="flex min-w-0 items-center gap-1 text-[10px] text-[#71839A] sm:text-xs"><User className="h-3 w-3 shrink-0" /><span className="truncate">{p.owner_name}</span></span>
                  <Link to={`/property/${p.id}`} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1765C0] px-3 py-1.5 text-[10px] font-semibold text-white transition-colors hover:bg-[#1252A5] sm:px-4 sm:py-2 sm:text-xs" data-testid={`view-details-${p.id}`}>View Details <ArrowRight className="h-3 w-3" /></Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* WHY */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-6 rounded-3xl bg-gradient-to-r from-[#EFF6FF] to-[#F8FBFF] p-6 sm:p-8 lg:grid-cols-[1fr_2fr]">
          <div>
            <span className="eyebrow">Why Choose Us?</span>
            <h2 className="mt-3 text-2xl font-extrabold leading-tight text-ink sm:text-3xl">Your Smart Choice for Student Living</h2>
            <p className="mt-3 text-sm text-ink-2">Enjoy a seamless experience with our AI-powered platform.</p>
            <Link to="/about" className="btn-pill mt-5" data-testid="learn-more-button">Learn More <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { i: <Cpu className="h-7 w-7" />, t: "AI Recommendations", d: "Find hostels that match your needs" },
              { i: <BadgeCheck className="h-7 w-7" />, t: "Verified Properties", d: "Trusted and verified listings" },
              { i: <Zap className="h-7 w-7" />, t: "End-to-End Support", d: "From booking to move-in" },
              { i: <HomeIcon className="h-7 w-7" />, t: "Student Friendly", d: "Designed for students" },
            ].map((f) => (
              <div key={f.t} className="card-soft card-hover flex flex-col items-center p-4 text-center">
                <span className="text-[#1765C0]">{f.i}</span>
                <p className="mt-3 text-sm font-bold text-ink">{f.t}</p>
                <p className="mt-1 text-xs text-ink-2">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* HOW */}
      <section className="mx-auto max-w-5xl px-4 py-14 text-center sm:px-6">
        <span className="eyebrow">Simple Process</span>
        <h2 className="mt-3 text-2xl font-extrabold text-ink sm:text-3xl">How It <span className="text-[#1765C0]">Works</span></h2>
        <div className="mt-10 grid gap-8 sm:grid-cols-3">
          {[
            { n: 1, i: <Search className="h-6 w-6" />, t: "Discover", d: "Search hostels in your preferred city." },
            { n: 2, i: <CalendarDays className="h-6 w-6" />, t: "Connect & Visit", d: "Book or schedule a visit." },
            { n: 3, i: <HomeIcon className="h-6 w-6" />, t: "Move In", d: "Start your new journey!" },
          ].map((s) => (
            <div key={s.n} className="flex flex-col items-center">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#1765C0] text-sm font-bold text-white">{s.n}</span>
              <span className="mt-3 flex h-14 w-14 items-center justify-center rounded-full bg-[#EAF3FF] text-[#1765C0]">{s.i}</span>
              <p className="mt-3 font-bold text-ink">{s.t}</p>
              <p className="mt-1 text-sm text-ink-2">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FOR PROPERTY OWNERS */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8" data-testid="for-owners-section">
        <div className="grid items-center gap-0 overflow-hidden rounded-2xl border border-[#E0E9F3] bg-white shadow-[0_8px_28px_-22px_rgba(16,46,85,.24)] md:grid-cols-[0.82fr_1.18fr]">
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
              Have a hostel or PG? <span className="text-[#1765C0]">List it with us.</span>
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
              <Link to="/register?role=owner" className="inline-flex items-center justify-center gap-2 rounded-full bg-[#E87924] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#D96816]" data-testid="owners-list-property-button">
                List Your Property <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <span className="text-[11px] text-[#8798AA]">Simple setup · Owner dashboard</span>
            </div>
          </div>
        </div>
      </section>

            {/* FOOD */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-6 overflow-hidden rounded-3xl bg-gradient-to-r from-[#FFF7EF] to-[#FFF1E7] p-6 sm:p-8 lg:grid-cols-[1.2fr_1fr_0.9fr]">
          <div>
            <span className="inline-flex rounded-full bg-[#FFE4CC] px-3 py-1 text-xs font-semibold text-[#9A3412]">Home Food Delivery</span>
            <h2 className="mt-3 text-2xl font-extrabold leading-tight text-ink sm:text-3xl">Delicious Home-Cooked Meals, Right at Your Hostel!</h2>
            <p className="mt-3 text-sm text-ink-2">Order from trusted home cooks near you.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/student/food" className="btn-pill" data-testid="order-food-button">Order Food Now <ArrowRight className="h-4 w-4" /></Link>
              <Link to="/about" className="btn-outline" data-testid="register-cook-button">Register as a Cook <ArrowRight className="h-4 w-4" /></Link>
            </div>
          </div>
          <div className="relative flex justify-center">
            <img src={IMAGES.chef} alt="Home cook" className="h-56 w-56 rounded-full object-cover shadow-xl ring-8 ring-white sm:h-64 sm:w-64" />
            <img src={IMAGES.thali} alt="Thali" className="absolute -bottom-2 left-2 h-24 w-24 rounded-full object-cover shadow-lg ring-4 ring-white sm:left-6" />
          </div>
          <div className="card-soft p-5">
            <p className="flex items-center gap-2 font-bold text-ink"><ChefHat className="h-5 w-5 text-[#1765C0]" />Become a Home Cook</p>
            <p className="mt-2 text-sm text-ink-2">Share your cooking talent and start earning!</p>
            <Link to="/about" className="btn-pill mt-4 w-full" data-testid="become-cook-button">Register Now <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section className="mx-auto max-w-7xl px-4 py-14 text-center sm:px-6 lg:px-8">
        <span className="eyebrow">Testimonials</span>
        <h2 className="mt-3 text-2xl font-extrabold text-ink sm:text-3xl">What Our <span className="text-[#1765C0]">Users Say</span></h2>
        <div className="relative mt-8 flex items-center gap-3">
          <button onClick={() => setSlide((s) => (s - 1 + testimonials.length) % testimonials.length)} className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white shadow sm:flex" data-testid="testimonial-prev-button" aria-label="Previous"><ChevronLeft className="h-4 w-4" /></button>
          <div className="grid flex-1 gap-4 md:grid-cols-3">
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
        <div className="mt-5 flex justify-center gap-1.5">{testimonials.map((_, i) => <button key={i} onClick={() => setSlide(i)} aria-label={`Slide ${i + 1}`} data-testid={`testimonial-dot-${i}`} className={cn("h-2 rounded-full transition-[width,background-color]", i === slide ? "w-6 bg-[#1765C0]" : "w-2 bg-[#EAF3FF]")} />)}</div>
      </section>

      <Newsletter />
      <PublicFooter />
    </div>
  );
}

export function Explore() {
  const [sp, setSp] = useSearchParams();
  const city = sp.get("city") || "";
  const text = sp.get("q") || "";
  const [draft, setDraft] = useState({ city, text });
  const [maxPrice, setMaxPrice] = useState(Number(sp.get("max_price") || 30000));
  const [minPrice, setMinPrice] = useState(Number(sp.get("min_price") || 0));
  const [types, setTypes] = useState<string[]>(sp.get("type")?.split(",").filter(Boolean) || []);
  const [amenities, setAmenities] = useState<string[]>(sp.get("amenities")?.split(",").filter(Boolean) || []);
  const [gender, setGender] = useState(sp.get("gender") || "any");
  const [meals, setMeals] = useState(sp.get("meals") === "true");
  const [forWhom, setForWhom] = useState(sp.get("for") || "any");
  const [minRating, setMinRating] = useState(Number(sp.get("rating") || 0));
  const [sort, setSort] = useState(sp.get("sort") || "recommended");
  const [view, setView] = useState<"list" | "map">("list");
  const [filtersOpen, setFiltersOpen] = useState(true);
  const { wished, onWish } = useWishlist();
  const props = useQuery({
    queryKey: ["properties", "explore", city, text],
    queryFn: () => apiGet<PropertyCard[]>(`/properties?limit=100${city ? `&search=${encodeURIComponent(city)}` : ""}${text ? `&search=${encodeURIComponent(text)}` : ""}`),
  });
  const availableAmenities = useMemo(() => Array.from(new Set((props.data ?? []).flatMap((p) => p.amenities))).sort(), [props.data]);
  const list = useMemo(() => {
    const q = text.trim().toLowerCase();
    const filtered = (props.data ?? []).filter((p) => {
      const location = `${p.city} ${p.state} ${p.district} ${p.address} ${p.pincode}`.toLowerCase();
      const matchesCity = !city || location.includes(city.toLowerCase());
      const matchesText = !q || `${p.name} ${location}`.toLowerCase().includes(q);
      return matchesCity && matchesText &&
        p.price_from >= minPrice && p.price_from <= maxPrice &&
        (!types.length || types.includes(p.type)) &&
        amenities.every((a) => p.amenities.some((v) => v.toLowerCase() === a.toLowerCase())) &&
        (gender === "any" || p.gender_policy === gender || p.gender_policy === "any") &&
        (!meals || p.meals_available) &&
        (forWhom === "any" || p.recommended_for === forWhom || p.recommended_for === "both") &&
        p.rating >= minRating;
    });
    return [...filtered].sort((a, b) => sort === "price-low" ? a.price_from - b.price_from :
      sort === "price-high" ? b.price_from - a.price_from :
      sort === "rating" ? b.rating - a.rating : 0);
  }, [props.data, city, text, minPrice, maxPrice, types, amenities, gender, meals, forWhom, minRating, sort]);
  const applySearch = (e: React.FormEvent) => {
    e.preventDefault();
    applyFilters();
  };
  const applyFilters = () => {
    const params = new URLSearchParams();
    if (draft.city.trim()) params.set("city", draft.city.trim());
    if (draft.text.trim()) params.set("q", draft.text.trim());
    if (minPrice > 0) params.set("min_price", String(minPrice));
    if (maxPrice < 30000) params.set("max_price", String(maxPrice));
    if (types.length) params.set("type", types.join(","));
    if (amenities.length) params.set("amenities", amenities.join(","));
    if (gender !== "any") params.set("gender", gender);
    if (meals) params.set("meals", "true");
    if (forWhom !== "any") params.set("for", forWhom);
    if (minRating) params.set("rating", String(minRating));
    if (sort !== "recommended") params.set("sort", sort);
    setSp(params);
  };
  const clearFilters = () => {
    setDraft({ city: "", text: "" }); setMinPrice(0); setMaxPrice(30000);
    setTypes([]); setAmenities([]); setGender("any"); setMeals(false);
    setForWhom("any"); setMinRating(0); setSort("recommended"); setSp({});
  };
  const pin = L.divIcon({ className: "", html: '<div style="background:#1765C0;color:white;border:2px solid white;border-radius:18px 18px 18px 2px;padding:5px 8px;font-size:11px;font-weight:700;box-shadow:0 2px 8px #17375f55;white-space:nowrap">₹</div>', iconSize: [30, 30], iconAnchor: [8, 28] });
  const mapped = list.filter((p) => p.lat != null && p.lng != null);
  const center: [number, number] = mapped.length ? [mapped[0].lat!, mapped[0].lng!] : [22.5726, 88.3639];
  const toggleValue = (items: string[], value: string, setter: (v: string[]) => void) =>
    setter(items.includes(value) ? items.filter((x) => x !== value) : [...items, value]);
  return (
    <div className="min-h-screen bg-[#F5F8FC]">
      <PublicHeader />
      <div className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-xs font-semibold uppercase tracking-[.14em] text-[#1765C0]">Find your next stay</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-[#17375F] sm:text-3xl" data-testid="page-title">Search Hostels & PGs</h1><p className="mt-1 text-sm text-[#71839A]">{props.isLoading ? "Finding available properties…" : `Showing ${list.length} of ${props.data?.length ?? 0} properties`}</p></div>
          <form className="flex w-full flex-col gap-2 sm:w-auto sm:min-w-[440px] sm:flex-row" data-testid="explore-search-form" onSubmit={applySearch}>
            <input value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} placeholder="City or area" className="min-w-0 flex-1 rounded-xl border border-[#DCE5EF] bg-white px-4 py-3 text-sm outline-none focus:border-[#1765C0]" data-testid="explore-city-input" />
            <input value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder="Hostel name or keyword" className="min-w-0 flex-1 rounded-xl border border-[#DCE5EF] bg-white px-4 py-3 text-sm outline-none focus:border-[#1765C0]" data-testid="explore-text-input" />
            <button className="btn-pill shrink-0" data-testid="explore-search-button"><Search className="h-4 w-4" />Search</button>
          </form>
        </div>
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
          <div className="flex justify-end lg:hidden"><button type="button" onClick={() => setFiltersOpen((v) => !v)} className="inline-flex items-center gap-2 rounded-xl border border-[#DCE5EF] bg-white px-3 py-2 text-xs font-semibold text-[#405B78]"><SlidersHorizontal className="h-4 w-4 text-[#1765C0]"/>{filtersOpen ? "Hide filters" : "Show filters"}</button></div>
          <aside className={cn("rounded-2xl border border-[#E1E9F2] bg-white p-4 shadow-[0_4px_20px_rgba(24,55,95,.05)]", !filtersOpen && "hidden lg:block")}>
            <div className="flex items-center justify-between border-b border-[#EDF1F6] pb-3"><h2 className="flex items-center gap-2 text-sm font-bold text-[#17375F]"><SlidersHorizontal className="h-4 w-4 text-[#1765C0]"/>Filters</h2><button type="button" onClick={clearFilters} className="text-xs font-semibold text-[#1765C0] hover:underline">Clear all</button></div>
            <div className="space-y-5 pt-4">
              <div><label className="mb-2 block text-xs font-semibold text-[#405B78]">Location</label><input value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} placeholder="City, area or PIN code" className="w-full rounded-lg border border-[#DCE5EF] px-3 py-2.5 text-sm outline-none focus:border-[#1765C0]"/></div>
              <div><div className="mb-2 flex items-center justify-between"><label className="text-xs font-semibold text-[#405B78]">Monthly rent</label><span className="text-[11px] font-semibold text-[#1765C0]">{inr(minPrice)} – {inr(maxPrice)}</span></div><input aria-label="Minimum monthly rent" type="range" min="0" max="30000" step="500" value={minPrice} onChange={(e) => setMinPrice(Math.min(Number(e.target.value), maxPrice))} className="w-full accent-[#1765C0]"/><input aria-label="Maximum monthly rent" type="range" min="0" max="30000" step="500" value={maxPrice} onChange={(e) => setMaxPrice(Math.max(Number(e.target.value), minPrice))} className="w-full accent-[#1765C0]"/><div className="flex justify-between text-[10px] text-[#8798AA]"><span>₹0</span><span>₹30,000+</span></div></div>
              <div><label className="mb-2 block text-xs font-semibold text-[#405B78]">Property type</label><div className="space-y-2">{[["pg","PG"],["hostel","Hostel"],["coliving","Co-living"],["apartment","Apartment"]].map(([v,l])=><label key={v} className="flex items-center gap-2 text-sm text-[#526A85]"><input type="checkbox" checked={types.includes(v)} onChange={() => toggleValue(types,v,setTypes)} className="h-4 w-4 accent-[#1765C0]"/>{l}</label>)}</div></div>
              <div><label className="mb-2 block text-xs font-semibold text-[#405B78]">Amenities</label><div className="grid grid-cols-2 gap-x-2 gap-y-2">{availableAmenities.map(a=><label key={a} className="flex min-w-0 items-center gap-2 text-xs text-[#526A85]"><input type="checkbox" checked={amenities.includes(a)} onChange={() => toggleValue(amenities,a,setAmenities)} className="h-4 w-4 shrink-0 accent-[#1765C0]"/><span className="truncate">{a}</span></label>)}</div>{!availableAmenities.length&&<p className="text-xs text-[#8798AA]">Amenities will appear when listings load.</p>}</div>
              <div><label className="mb-2 block text-xs font-semibold text-[#405B78]">Suitable for</label><select value={forWhom} onChange={(e)=>setForWhom(e.target.value)} className="w-full rounded-lg border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm"><option value="any">Everyone</option><option value="students">Students</option><option value="working_professionals">Working professionals</option></select></div>
              <div><label className="mb-2 block text-xs font-semibold text-[#405B78]">Gender preference</label><select value={gender} onChange={(e)=>setGender(e.target.value)} className="w-full rounded-lg border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm"><option value="any">Any</option><option value="male">Male</option><option value="female">Female</option></select></div>
              <label className="flex items-center gap-2 text-sm text-[#526A85]"><input type="checkbox" checked={meals} onChange={(e)=>setMeals(e.target.checked)} className="h-4 w-4 accent-[#1765C0]"/>Meals available</label>
              <div><label className="mb-2 block text-xs font-semibold text-[#405B78]">Minimum rating</label><select value={minRating} onChange={(e)=>setMinRating(Number(e.target.value))} className="w-full rounded-lg border border-[#DCE5EF] bg-white px-3 py-2.5 text-sm"><option value="0">Any rating</option><option value="3">3.0+ stars</option><option value="3.5">3.5+ stars</option><option value="4">4.0+ stars</option><option value="4.5">4.5+ stars</option></select></div>
              <button type="button" onClick={applyFilters} className="btn-pill w-full justify-center" data-testid="apply-filters-button">Apply filters</button>
            </div>
          </aside>
          <section className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E1E9F2] bg-white px-4 py-3">
              <p className="text-sm text-[#526A85]"><b className="text-[#17375F]">{list.length}</b> matching properties</p>
              <div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 text-xs text-[#71839A]">Sort by<select value={sort} onChange={(e)=>setSort(e.target.value)} className="rounded-lg border border-[#DCE5EF] bg-white px-2 py-2 text-xs text-[#17375F]"><option value="recommended">Recommended</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="rating">Top rated</option></select></label><div className="flex rounded-lg border border-[#DCE5EF] p-1"><button type="button" onClick={()=>setView("list")} className={cn("flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold",view==="list"?"bg-[#EAF3FF] text-[#1765C0]":"text-[#71839A]")} aria-pressed={view==="list"}><List className="h-3.5 w-3.5"/>List</button><button type="button" onClick={()=>setView("map")} className={cn("flex items-center gap-1.5 rounded-md px-3 py-2 text-xs font-semibold",view==="map"?"bg-[#EAF3FF] text-[#1765C0]":"text-[#71839A]")} aria-pressed={view==="map"}><MapIcon className="h-3.5 w-3.5"/>Map</button></div></div>
            </div>
            {props.isLoading ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{[0,1,2].map(i=><div key={i} className="card-soft h-80 animate-pulse"/>)}</div> :
              !list.length ? <Empty title="No matching hostels" hint="Try increasing your rent range or removing one or two filters." action={<button onClick={clearFilters} className="btn-pill">Clear filters</button>}/> :
              view === "list" ? <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{list.map((p)=><PropertyCardView key={p.id} p={p} wished={wished.has(p.id)} onWish={onWish}/>)}</div> :
              <div className="overflow-hidden rounded-2xl border border-[#DCE5EF] bg-white shadow-sm"><div className="h-[560px]"><MapContainer center={center} zoom={mapped.length===1?13:5} scrollWheelZoom className="h-full w-full"><TileLayer attribution='&copy; OpenStreetMap' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>{mapped.map((p)=><Marker key={p.id} position={[p.lat!,p.lng!]} icon={pin}><Popup><div className="min-w-[180px]"><p className="font-semibold text-[#17375F]">{p.name}</p><p className="text-xs text-slate-600">{p.city}</p><p className="mt-1 text-sm font-semibold">{inr(p.price_from)} / month</p><Link className="mt-2 inline-block text-xs font-semibold text-blue-700" to={`/property/${p.id}`}>View details</Link></div></Popup></Marker>)}</MapContainer></div><div className="border-t border-[#E7EDF4] px-4 py-3 text-xs text-[#71839A]">{mapped.length} properties with map locations shown{mapped.length<list.length? ` · ${list.length-mapped.length} listings do not have coordinates yet`:""}</div></div>}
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
  const book = useMutation({
    mutationFn: () => apiPost<Booking>("/bookings", { property_id: id, room_id: roomId, message: msg }),
    onSuccess: () => { toast.success("Booking request sent! The owner will respond in Messages."); setMsg(""); queryClient.invalidateQueries({ queryKey: ["my-bookings"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const p = q.data;
  return (
    <div className="min-h-screen bg-lav">
      <PublicHeader />
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <button onClick={() => navigate(-1)} className="mb-4 flex items-center gap-1 text-sm font-semibold text-[#1765C0]" data-testid="back-button"><ChevronLeft className="h-4 w-4" />Back</button>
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
                  <div className="flex items-center gap-1 rounded-xl bg-[#F4F8FD] px-3 py-1.5 text-sm font-bold"><Star className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />{p.rating.toFixed(1)} <span className="font-medium text-ink-2">({p.reviews_count})</span></div>
                </div>
                <p className="mt-4 text-sm leading-relaxed text-ink-2">{p.description}</p>
                <div className="mt-4 flex flex-wrap gap-2">{p.amenities.map((a) => <span key={a} className="chip !text-xs">{a}</span>)}</div>
                <div className="mt-4 flex flex-wrap gap-4 text-sm text-ink-2"><span className="capitalize">Type: <b className="text-ink">{p.type}</b></span><span>Occupancy: <b className="text-ink">{p.occupancy}%</b></span><span>Owner: <b className="text-ink">{p.owner_name}</b></span>{p.recommended_for && <span>For: <b className="text-ink">{p.recommended_for === "both" ? "Students & professionals" : p.recommended_for.replace("_", " ")}</b></span>}</div>
                {(p.lat != null && p.lng != null) && <div className="mt-5"><MapView lat={p.lat} lng={p.lng} />
                  <a href={p.maps_url || googleMapsUrl(p.lat, p.lng)} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#1765C0] hover:underline" data-testid="property-google-maps-link"><MapPin className="h-3.5 w-3.5" />Get directions on Google Maps</a></div>}
                {p.contact_phone && <p className="mt-3 text-sm text-ink-2" data-testid="property-contact">Contact: <b className="text-ink">{p.contact_name || p.owner_name}</b> · <a href={`tel:${p.contact_phone.replace(/\s/g, "")}`} className="font-semibold text-[#1765C0]">{p.contact_phone}</a></p>}
              </div>
              <div className="card-soft p-5 sm:p-6">
                <h2 className="font-bold text-ink">Rooms</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="property-rooms-list">
                  {p.rooms.map((r) => {
                    const left = r.beds_left ?? 0;
                    return (
                      <button key={r.id} disabled={left === 0} onClick={() => setRoomId(r.id === roomId ? null : r.id)} data-testid={`room-option-${r.room_number}`}
                        className={cn("flex items-center justify-between rounded-xl border p-3 text-left transition-colors", roomId === r.id ? "border-[#1765C0] bg-[#F7FAFE]" : "border-line bg-white hover:border-[#1765C0]/50", left === 0 && "opacity-50")}>
                        <div><p className="flex items-center gap-1.5 text-sm font-bold text-ink"><BedDouble className="h-4 w-4 text-[#1765C0]" />Room {r.room_number} · {roomTypeLabel(r.room_type)}</p><p className="text-xs text-ink-2">Floor {r.floor} · {left} bed{left !== 1 ? "s" : ""} left</p></div>
                        <p className="text-sm font-extrabold text-[#1765C0]">{inr(r.rent_amount)}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <div className="card-soft p-5 sm:p-6" data-testid="booking-panel">
                <p className="text-sm text-ink-2">Starting from</p>
                <p className="text-3xl font-extrabold text-[#1765C0]">{inr(p.price_from)}<span className="text-sm font-medium text-ink-2"> / month</span></p>
                <p className="mt-3 text-sm text-ink-2">{roomId ? <>Selected: <b className="text-ink">Room {p.rooms.find((r) => r.id === roomId)?.room_number}</b></> : "Pick a room, or let the owner assign the best bed."}</p>
                <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} placeholder="Introduce yourself — college, move-in date…" className="mt-3 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-[#1765C0]" data-testid="booking-message-input" />
                {meLoading ? <div className="mt-3 h-11 animate-pulse rounded-full bg-[#EAF3FF]" />
                  : !me ? <Link to={`/login?redirect=${encodeURIComponent(`/property/${id}`)}`} className="btn-pill mt-3 w-full" data-testid="booking-login-button">Sign in to book</Link>
                  : me.profile.role !== "student" ? <p className="mt-3 rounded-xl bg-[#F7FAFE] p-3 text-xs text-ink-2" data-testid="booking-role-note">Booking requests are made from a student account.</p>
                  : <button onClick={() => book.mutate()} disabled={book.isPending} className="btn-pill mt-3 w-full" data-testid="booking-submit-button">{book.isPending ? "Sending…" : "Request to Book"}</button>}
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
  return (
    <div className="min-h-screen bg-lav">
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
        <div className="card-soft mt-8 p-5"><p className="flex items-center gap-2 font-bold text-ink"><Headphones className="h-5 w-5 text-[#1765C0]" />Help & Contact</p><p className="mt-1 text-sm text-ink-2">Questions or want to list as a home cook? Sign in and message the Support Team from Messages.</p></div>
      </div>
      <PublicFooter />
    </div>
  );
}

export function Pills() { return <Pill tone="violet">x</Pill>; }
