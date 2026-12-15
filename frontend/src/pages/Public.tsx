import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { MapView, googleMapsUrl } from "@/components/MapPicker";
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight, BadgeCheck, CalendarDays, ChevronLeft, ChevronRight, Cpu, GraduationCap, Headphones, Home as HomeIcon,
  MapPin, Search, ShieldCheck, Star, Users, Zap, ChefHat, BedDouble, Building, Landmark, Castle, Mountain, Waves,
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
      {/* HERO — blue-to-white visual treatment inspired by the reference */}
      <section className="relative isolate overflow-hidden bg-[#F4F8FE]">
        <div className="absolute inset-y-0 right-0 hidden w-[64%] lg:block">
          <img src={IMAGES.heroBuilding} alt="Modern student accommodation" className="h-full w-full object-cover object-center" />
        </div>
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,#EAF3FF_0%,#EAF3FF_34%,rgba(234,243,255,.94)_43%,rgba(234,243,255,.68)_53%,rgba(234,243,255,.12)_70%,transparent_82%)]" />
        <div className="pointer-events-none absolute inset-y-0 left-0 w-[58%] bg-[radial-gradient(ellipse_at_12%_42%,rgba(34,112,205,.18),transparent_66%)]" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-5 px-4 pb-7 pt-9 sm:px-6 lg:min-h-[350px] lg:grid-cols-[1.08fr_.92fr] lg:px-8 lg:pb-9 lg:pt-8">
          <div className="relative z-10 max-w-[620px] animate-fade-up">
            <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#B9D5F5] bg-white/75 px-3 py-1 text-xs font-semibold text-[#174D91] shadow-sm">
              <ShieldCheck className="h-3.5 w-3.5" /> Student living, made simpler
            </p>
            <h1 className="max-w-[560px] text-[38px] font-bold leading-[1.08] tracking-[-0.04em] text-[#102E55] sm:text-5xl lg:text-[54px]" data-testid="hero-title">
              Find a place that<br />feels like <span className="text-[#E87924]">home.</span>
            </h1>
            <p className="mt-3 max-w-md text-sm leading-6 text-[#425873] sm:text-[15px]">
              Discover student-friendly hostels with AI,<br className="hidden sm:block" /> direct owner connections. <span className="font-semibold text-[#183B66]">No brokerage.</span>
            </p>
            <form className="mt-5 flex max-w-[650px] flex-col gap-2 rounded-2xl border border-[#DCE8F5] bg-white/95 p-2 shadow-[0_12px_34px_-12px_rgba(20,69,125,.22)] sm:flex-row sm:items-center sm:rounded-full"
              data-testid="hero-search-form"
              onSubmit={(e) => { e.preventDefault(); navigate(`/explore?city=${encodeURIComponent(q.city)}&q=${encodeURIComponent(q.text)}`); }}>
              <label className="flex flex-1 items-center gap-2 px-3"><MapPin className="h-4 w-4 shrink-0 text-[#1760B5]" />
                <input value={q.city} onChange={(e) => setQ({ ...q, city: e.target.value })} placeholder="City or location" className="w-full bg-transparent py-2 text-sm text-[#203B5B] outline-none placeholder:text-[#8798AA]" data-testid="hero-city-input" /></label>
              <span className="hidden h-6 w-px bg-[#E3EAF2] sm:block" />
              <label className="flex flex-1 items-center gap-2 px-3"><Search className="h-4 w-4 shrink-0 text-[#6C8098]" />
                <input value={q.text} onChange={(e) => setQ({ ...q, text: e.target.value })} placeholder="Search hostels, colleges..." className="w-full bg-transparent py-2 text-sm text-[#203B5B] outline-none placeholder:text-[#8798AA]" data-testid="hero-search-input" /></label>
              <button className="inline-flex items-center justify-center gap-2 rounded-full bg-[#E87924] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#D96816]" data-testid="hero-search-button">Search Hostels <ArrowRight className="h-4 w-4" /></button>
            </form>
            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-[#23476F]">
              <span className="flex items-center gap-2"><Users className="h-4 w-4 text-[#1760B5]" />10K+ Students</span>
              <span className="flex items-center gap-2"><Building className="h-4 w-4 text-[#1760B5]" />500+ Verified Hostels</span>
              <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#1760B5]" />Secure & Trusted</span>
              <span className="flex items-center gap-2"><Zap className="h-4 w-4 text-[#1760B5]" />Instant Booking</span>
            </div>
          </div>
          <div className="relative z-10 hidden min-h-[260px] lg:block">
            <div className="absolute right-3 top-5 flex animate-float items-center gap-3 rounded-2xl border border-white/80 bg-white/95 px-4 py-3 shadow-[0_14px_35px_-12px_rgba(16,46,85,.3)]" data-testid="hero-match-badge">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3FF] text-[#1760B5]"><GraduationCap className="h-5 w-5" /></span>
              <div><p className="text-base font-bold text-[#12345D]">95% Match</p><p className="text-xs text-[#687D95]">for your preferences</p></div>
            </div>
          </div>
          <div className="relative lg:hidden">
            <div className="overflow-hidden rounded-2xl shadow-lg"><img src={IMAGES.heroBuilding} alt="Modern student hostel building" className="h-[240px] w-full object-cover sm:h-[300px]" /></div>
            <div className="absolute left-3 top-4 flex items-center gap-3 rounded-xl bg-white px-3 py-2 shadow-lg">
              <GraduationCap className="h-5 w-5 text-[#1760B5]" /><div><p className="text-sm font-bold text-[#12345D]">95% Match</p><p className="text-xs text-[#687D95]">for your preferences</p></div>
            </div>
          </div>
        </div>
      </section>

      {/* ACCOMMODATIONS */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="text-center"><span className="eyebrow">Explore Best Options</span></div>
        <div className="mt-3 flex flex-col items-center gap-3 sm:flex-row sm:justify-center sm:relative">
          <h2 className="text-center text-2xl font-extrabold text-ink sm:text-3xl">Available <span className="text-violet-brand">Accommodations</span></h2>
          <Link to="/explore" className="btn-outline !py-2 !text-xs sm:absolute sm:right-0" data-testid="view-all-properties-button">View All Properties <ArrowRight className="h-3.5 w-3.5" /></Link>
        </div>
        <div className="mt-6 flex gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:justify-center" data-testid="city-filter-bar">
          {["All Cities", ...(cities.data ?? ["Kolkata", "Delhi", "Mumbai", "Bangalore", "Pune", "Hyderabad"])].map((c) => (
            <button key={c} onClick={() => setCity(c)} data-testid={`city-filter-${c.toLowerCase().replace(/\s+/g, "-")}`}
              className={cn("flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-colors duration-150",
                city === c ? "border-violet-brand bg-violet-brand text-white shadow-md" : "border-line bg-white text-ink-2 hover:border-violet-brand hover:text-violet-brand")}>
              {CITY_ICONS[c] ?? <MapPin className="h-4 w-4" />}{c}
            </button>
          ))}
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" data-testid="accommodations-grid">
          {props.isLoading && [0, 1, 2].map((i) => <div key={i} className="card-soft h-80 animate-pulse" />)}
          {props.isError && <div className="sm:col-span-2 lg:col-span-3"><Empty title="Listings are unavailable right now" hint="Please refresh in a moment." /></div>}
          {props.data?.length === 0 && <div className="sm:col-span-2 lg:col-span-3"><Empty title={`No hostels in ${city} yet`} hint="Try another city." /></div>}
          {!props.isError && props.data?.slice(0, 3).map((p) => <PropertyCardView key={p.id} p={p} wished={wished.has(p.id)} onWish={onWish} />)}
        </div>
      </section>

      {/* WHY */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-6 rounded-3xl bg-gradient-to-r from-[#F5F0FF] to-[#FBF9FF] p-6 sm:p-8 lg:grid-cols-[1fr_2fr]">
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
                <span className="text-violet-brand">{f.i}</span>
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
        <h2 className="mt-3 text-2xl font-extrabold text-ink sm:text-3xl">How It <span className="text-violet-brand">Works</span></h2>
        <div className="mt-10 grid gap-8 sm:grid-cols-3">
          {[
            { n: 1, i: <Search className="h-6 w-6" />, t: "Discover", d: "Search hostels in your preferred city." },
            { n: 2, i: <CalendarDays className="h-6 w-6" />, t: "Connect & Visit", d: "Book or schedule a visit." },
            { n: 3, i: <HomeIcon className="h-6 w-6" />, t: "Move In", d: "Start your new journey!" },
          ].map((s) => (
            <div key={s.n} className="flex flex-col items-center">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-violet-brand text-sm font-bold text-white">{s.n}</span>
              <span className="mt-3 flex h-14 w-14 items-center justify-center rounded-full bg-lav-2 text-violet-brand">{s.i}</span>
              <p className="mt-3 font-bold text-ink">{s.t}</p>
              <p className="mt-1 text-sm text-ink-2">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FOOD */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid items-center gap-6 overflow-hidden rounded-3xl bg-gradient-to-r from-[#FFF6EC] to-[#FFF1E6] p-6 sm:p-8 lg:grid-cols-[1.2fr_1fr_0.9fr]">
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
            <p className="flex items-center gap-2 font-bold text-ink"><ChefHat className="h-5 w-5 text-violet-brand" />Become a Home Cook</p>
            <p className="mt-2 text-sm text-ink-2">Share your cooking talent and start earning!</p>
            <Link to="/about" className="btn-pill mt-4 w-full" data-testid="become-cook-button">Register Now <ArrowRight className="h-4 w-4" /></Link>
          </div>
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section className="mx-auto max-w-7xl px-4 py-14 text-center sm:px-6 lg:px-8">
        <span className="eyebrow">Testimonials</span>
        <h2 className="mt-3 text-2xl font-extrabold text-ink sm:text-3xl">What Our <span className="text-violet-brand">Users Say</span></h2>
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
        <div className="mt-5 flex justify-center gap-1.5">{testimonials.map((_, i) => <button key={i} onClick={() => setSlide(i)} aria-label={`Slide ${i + 1}`} data-testid={`testimonial-dot-${i}`} className={cn("h-2 rounded-full transition-[width,background-color]", i === slide ? "w-6 bg-violet-brand" : "w-2 bg-lav-2")} />)}</div>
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
  const { wished, onWish } = useWishlist();
  const props = useQuery({
    queryKey: ["properties", "explore", city, text],
    queryFn: () => apiGet<PropertyCard[]>(`/properties?limit=60${city ? `&search=${encodeURIComponent(city)}` : ""}${text ? `&search=${encodeURIComponent(text)}` : ""}`),
  });
  const list = (props.data ?? []).filter((p) => (!city || p.city.toLowerCase().includes(city.toLowerCase()) || p.address.toLowerCase().includes(city.toLowerCase())));
  return (
    <div className="min-h-screen bg-lav">
      <PublicHeader />
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <h1 className="text-2xl font-extrabold text-ink sm:text-3xl" data-testid="page-title">Explore Hostels</h1>
        <form className="mt-4 flex flex-col gap-2 sm:flex-row" data-testid="explore-search-form" onSubmit={(e) => { e.preventDefault(); setSp({ city: draft.city, q: draft.text }); }}>
          <input value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} placeholder="City" className="rounded-xl border border-line bg-white px-4 py-2.5 text-sm outline-none focus:border-violet-brand" data-testid="explore-city-input" />
          <input value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder="Hostel name or area" className="flex-1 rounded-xl border border-line bg-white px-4 py-2.5 text-sm outline-none focus:border-violet-brand" data-testid="explore-text-input" />
          <button className="btn-pill" data-testid="explore-search-button"><Search className="h-4 w-4" />Search</button>
        </form>
        <p className="mt-4 text-sm text-ink-2" data-testid="explore-result-count">{props.isLoading ? "Loading…" : `${list.length} properties found`}</p>
        <div className="mt-4 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {props.isLoading && [0, 1, 2].map((i) => <div key={i} className="card-soft h-80 animate-pulse" />)}
          {!props.isLoading && list.length === 0 && <div className="sm:col-span-2 lg:col-span-3"><Empty title="No matching hostels" hint="Try a different city or name." /></div>}
          {list.map((p) => <PropertyCardView key={p.id} p={p} wished={wished.has(p.id)} onWish={onWish} />)}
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
                <h2 className="font-bold text-ink">Rooms</h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2" data-testid="property-rooms-list">
                  {p.rooms.map((r) => {
                    const left = r.beds_left ?? 0;
                    return (
                      <button key={r.id} disabled={left === 0} onClick={() => setRoomId(r.id === roomId ? null : r.id)} data-testid={`room-option-${r.room_number}`}
                        className={cn("flex items-center justify-between rounded-xl border p-3 text-left transition-colors", roomId === r.id ? "border-violet-brand bg-lav-3" : "border-line bg-white hover:border-violet-brand/50", left === 0 && "opacity-50")}>
                        <div><p className="flex items-center gap-1.5 text-sm font-bold text-ink"><BedDouble className="h-4 w-4 text-violet-brand" />Room {r.room_number} · {roomTypeLabel(r.room_type)}</p><p className="text-xs text-ink-2">Floor {r.floor} · {left} bed{left !== 1 ? "s" : ""} left</p></div>
                        <p className="text-sm font-extrabold text-violet-brand">{inr(r.rent_amount)}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <div className="card-soft p-5 sm:p-6" data-testid="booking-panel">
                <p className="text-sm text-ink-2">Starting from</p>
                <p className="text-3xl font-extrabold text-violet-brand">{inr(p.price_from)}<span className="text-sm font-medium text-ink-2"> / month</span></p>
                <p className="mt-3 text-sm text-ink-2">{roomId ? <>Selected: <b className="text-ink">Room {p.rooms.find((r) => r.id === roomId)?.room_number}</b></> : "Pick a room, or let the owner assign the best bed."}</p>
                <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={3} placeholder="Introduce yourself — college, move-in date…" className="mt-3 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-violet-brand" data-testid="booking-message-input" />
                {meLoading ? <div className="mt-3 h-11 animate-pulse rounded-full bg-lav-2" />
                  : !me ? <Link to={`/login?redirect=${encodeURIComponent(`/property/${id}`)}`} className="btn-pill mt-3 w-full" data-testid="booking-login-button">Sign in to book</Link>
                  : me.profile.role !== "student" ? <p className="mt-3 rounded-xl bg-lav-3 p-3 text-xs text-ink-2" data-testid="booking-role-note">Booking requests are made from a student account.</p>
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
        <div className="card-soft mt-8 p-5"><p className="flex items-center gap-2 font-bold text-ink"><Headphones className="h-5 w-5 text-violet-brand" />Help & Contact</p><p className="mt-1 text-sm text-ink-2">Questions or want to list as a home cook? Sign in and message the Support Team from Messages.</p></div>
      </div>
      <PublicFooter />
    </div>
  );
}

export function Pills() { return <Pill tone="violet">x</Pill>; }
