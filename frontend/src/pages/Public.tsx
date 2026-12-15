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
      {/* Reference-inspired hero: blue gradient copy panel, full-height property image */}
      <section className="relative isolate overflow-hidden bg-[#EAF3FF] lg:h-[292px]">
        <div className="absolute inset-y-0 right-0 hidden w-[67%] lg:block">
          <img src={IMAGES.heroBuilding} alt="Modern student accommodation building" className="h-full w-full object-cover object-center" />
        </div>
        <div className="pointer-events-none absolute inset-0 hidden bg-[linear-gradient(90deg,#EAF3FF_0%,#EAF3FF_34%,rgba(234,243,255,.97)_43%,rgba(234,243,255,.82)_52%,rgba(234,243,255,.28)_67%,rgba(234,243,255,0)_79%)] lg:block" />
        <div className="pointer-events-none absolute inset-y-0 left-0 hidden w-[56%] bg-[radial-gradient(ellipse_at_8%_45%,rgba(49,130,206,.20),transparent_68%)] lg:block" />
        <div className="relative mx-auto flex min-h-[310px] max-w-7xl items-center px-4 py-7 sm:px-6 lg:h-full lg:min-h-0 lg:px-8 lg:py-5">
          <div className="relative z-10 w-full max-w-[570px]">
            <h1 className="max-w-[540px] text-[38px] font-bold leading-[1.08] tracking-[-0.04em] text-[#102F57] sm:text-[46px] lg:text-[48px]" data-testid="hero-title">
              Find a place that<br />feels like <span className="text-[#E87924]">home.</span>
            </h1>
            <p className="mt-2.5 max-w-[440px] text-[13px] leading-[1.55] text-[#435B78] sm:text-sm">
              Discover student-friendly hostels with AI,<br className="hidden sm:block" /> direct owner connections. <span className="font-semibold text-[#173B67]">No brokerage!</span>
            </p>
            <form className="mt-4 flex max-w-[620px] flex-col gap-1.5 rounded-xl border border-[#D8E5F3] bg-white p-1.5 shadow-[0_7px_22px_rgba(25,68,116,.12)] sm:flex-row sm:items-center sm:rounded-full"
              data-testid="hero-search-form"
              onSubmit={(e) => { e.preventDefault(); navigate(`/explore?city=${encodeURIComponent(q.city)}&q=${encodeURIComponent(q.text)}`); }}>
              <label className="flex min-w-0 flex-1 items-center gap-2 px-2.5"><MapPin className="h-4 w-4 shrink-0 text-[#1765C0]" />
                <input value={q.city} onChange={(e) => setQ({ ...q, city: e.target.value })} placeholder="Kolkata, West Bengal" className="w-full min-w-0 bg-transparent py-2 text-xs text-[#203B5B] outline-none placeholder:text-[#8798AA]" data-testid="hero-city-input" /></label>
              <span className="hidden h-6 w-px bg-[#E4EAF1] sm:block" />
              <label className="flex min-w-0 flex-[1.2] items-center gap-2 px-2.5"><Search className="h-4 w-4 shrink-0 text-[#6C8098]" />
                <input value={q.text} onChange={(e) => setQ({ ...q, text: e.target.value })} placeholder="Search for hostels, e.g. near college..." className="w-full min-w-0 bg-transparent py-2 text-xs text-[#203B5B] outline-none placeholder:text-[#8798AA]" data-testid="hero-search-input" /></label>
              <button className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#E87924] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#D96816]" data-testid="hero-search-button">Search Hostels <ArrowRight className="h-3.5 w-3.5" /></button>
            </form>
            <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link to="/register?role=owner" className="inline-flex items-center gap-2 rounded-full border border-[#B9CDE4] bg-white/90 px-3.5 py-2 text-xs font-semibold text-[#173B67] shadow-sm hover:border-[#1765C0]" data-testid="hero-list-property-button"><Building className="h-3.5 w-3.5 text-[#1765C0]" />List Your Property</Link>
              <span className="hidden text-[11px] text-[#58708D] sm:inline">Direct owner connections · No brokerage</span>
            </div>
          </div>
          <div className="absolute right-5 top-5 z-10 hidden rounded-2xl border border-white/90 bg-white/95 px-4 py-3 shadow-[0_10px_30px_rgba(16,46,85,.18)] lg:block" data-testid="hero-match-badge">
            <div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EAF3FF] text-[#1765C0]"><GraduationCap className="h-4 w-4" /></span><div><p className="text-sm font-bold text-[#12345D]">95% Match</p><p className="text-[11px] text-[#687D95]">₹5,000 / month</p></div></div>
            <p className="mt-1.5 flex items-center gap-1 text-[10px] text-[#687D95]"><MapPin className="h-3 w-3" />Kolkata</p>
          </div>
        </div>
        <div className="relative mx-auto max-w-7xl px-4 pb-3 sm:px-6 lg:hidden">
          <img src={IMAGES.heroBuilding} alt="Modern student accommodation building" className="h-[190px] w-full rounded-xl object-cover object-center shadow-md" />
        </div>
      </section>

      {/* Trust strip directly below the hero, as in the supplied reference */}
      <section className="border-b border-[#E5EDF6] bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 divide-x divide-[#DCE5EF] px-4 py-3 sm:px-6 md:grid-cols-4 lg:px-8">
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-semibold text-[#27496F]"><Users className="h-4 w-4 text-[#1765C0]" />10K+ Students</div>
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-semibold text-[#27496F]"><Building className="h-4 w-4 text-[#1765C0]" />500+ Verified Hostels</div>
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-semibold text-[#27496F]"><ShieldCheck className="h-4 w-4 text-[#1765C0]" />Secure & Trusted</div>
          <div className="flex items-center justify-center gap-2 py-1 text-[11px] font-semibold text-[#27496F]"><Zap className="h-4 w-4 text-[#1765C0]" />Instant Booking</div>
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
        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="accommodations-grid">
          {props.isLoading && [0, 1, 2].map((i) => <div key={i} className="card-soft h-80 animate-pulse" />)}
          {props.isError && <div className="sm:col-span-2 lg:col-span-3"><Empty title="Listings are unavailable right now" hint="Please refresh in a moment." /></div>}
          {props.data?.length === 0 && <div className="sm:col-span-2 lg:col-span-3"><Empty title={`No hostels in ${city} yet`} hint="Try another city." /></div>}
          {!props.isError && props.data?.slice(0, 3).map((p) => <PropertyCardView key={p.id} p={p} wished={wished.has(p.id)} onWish={onWish} />)}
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
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8" data-testid="for-owners-section">
        <div className="grid overflow-hidden rounded-[28px] border border-[#DCE8F5] bg-white shadow-[0_18px_50px_-32px_rgba(16,46,85,.28)] lg:grid-cols-[1fr_1fr]">
          <div className="relative min-h-[290px] overflow-hidden bg-[#EAF3FF] sm:min-h-[360px]">
            <img
              src="https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1400&q=85"
              alt="Well-maintained residential property ready for guests"
              className="absolute inset-0 h-full w-full object-cover"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#102B55]/55 via-transparent to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-3 sm:bottom-7 sm:left-7 sm:right-7">
              <div className="rounded-2xl border border-white/60 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
                <p className="text-[11px] font-medium text-[#647B96]">Your property, organised</p>
                <p className="mt-0.5 text-sm font-bold text-[#17375F]">One dashboard. Less daily hassle.</p>
              </div>
              <span className="mb-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white text-[#1765C0] shadow-lg"><Building className="h-5 w-5" /></span>
            </div>
          </div>
          <div className="flex flex-col justify-center bg-[linear-gradient(135deg,#F3F8FF_0%,#FFFFFF_72%)] p-6 sm:p-9 lg:p-10">
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[#C9DDF3] bg-white px-3 py-1.5 text-[11px] font-semibold tracking-wide text-[#1765C0]">
              <Building className="h-3.5 w-3.5" /> FOR PROPERTY OWNERS
            </span>
            <h2 className="mt-4 max-w-xl text-2xl font-bold leading-tight tracking-tight text-[#17375F] sm:text-3xl">
              Your property deserves a <span className="text-[#1765C0]">smarter way to manage.</span>
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[#61758D]">
              Bring your hostel or PG online, connect with students looking for a place to stay, and keep everyday operations organised from one owner dashboard.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="flex items-start gap-3 rounded-xl border border-[#E2EBF5] bg-white/85 p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAF3FF] text-[#1765C0]"><BedDouble className="h-4 w-4" /></span>
                <div><p className="text-sm font-semibold text-[#203B5B]">List rooms & beds</p><p className="mt-0.5 text-xs leading-5 text-[#71839A]">Show room types, availability and rent.</p></div>
              </div>
              <div className="flex items-start gap-3 rounded-xl border border-[#E2EBF5] bg-white/85 p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAF3FF] text-[#1765C0]"><Users className="h-4 w-4" /></span>
                <div><p className="text-sm font-semibold text-[#203B5B]">Manage tenants</p><p className="mt-0.5 text-xs leading-5 text-[#71839A]">Keep resident details and requests together.</p></div>
              </div>
              <div className="flex items-start gap-3 rounded-xl border border-[#E2EBF5] bg-white/85 p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAF3FF] text-[#1765C0]"><CalendarDays className="h-4 w-4" /></span>
                <div><p className="text-sm font-semibold text-[#203B5B]">Handle enquiries</p><p className="mt-0.5 text-xs leading-5 text-[#71839A]">Review booking requests and chat with students.</p></div>
              </div>
              <div className="flex items-start gap-3 rounded-xl border border-[#E2EBF5] bg-white/85 p-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EAF3FF] text-[#1765C0]"><ShieldCheck className="h-4 w-4" /></span>
                <div><p className="text-sm font-semibold text-[#203B5B]">Track operations</p><p className="mt-0.5 text-xs leading-5 text-[#71839A]">Stay on top of rent, bills and reports.</p></div>
              </div>
            </div>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link to="/register?role=owner" className="inline-flex items-center justify-center gap-2 rounded-full bg-[#E87924] px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#D96816]" data-testid="owners-list-property-button">
                List Your Property <ArrowRight className="h-4 w-4" />
              </Link>
              <span className="text-xs text-[#71839A]">Get started with your owner account</span>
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
          <input value={draft.city} onChange={(e) => setDraft({ ...draft, city: e.target.value })} placeholder="City" className="rounded-xl border border-line bg-white px-4 py-2.5 text-sm outline-none focus:border-[#1765C0]" data-testid="explore-city-input" />
          <input value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} placeholder="Hostel name or area" className="flex-1 rounded-xl border border-line bg-white px-4 py-2.5 text-sm outline-none focus:border-[#1765C0]" data-testid="explore-text-input" />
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
