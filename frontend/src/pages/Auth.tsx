import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Show, useUser } from "@clerk/react";
import { useSignIn, useSignUp } from "@clerk/react/legacy";
import { toast } from "sonner";
import {
  Building2, CheckCircle2, Eye, EyeOff, GraduationCap,
  Lock, Mail, Phone, User, XCircle, Loader2,
} from "lucide-react";
import { apiGet, apiPost, errMsg } from "@/lib/api";
import type { MeResponse, PaymentStatus } from "@/lib/types";
import { Logo } from "@/components/shell";
import { IMAGES } from "@/lib/format";
import { cn } from "@/lib/utils";
import { homeFor, useMe } from "@/lib/useMe";
import { queryClient } from "@/lib/queryClient";

// ─── Shared branded left panel ───────────────────────────────────────────────
function AuthLeft({ heading, sub }: { heading: React.ReactNode; sub: string }) {
  return (
    <div
      className="relative hidden flex-col overflow-hidden lg:flex lg:w-[42%] xl:w-[44%]"
      style={{ background: "linear-gradient(160deg, #7C3AED 0%, #4C1D95 100%)" }}
    >
      {/* floating dots */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {[
          { size: 8,  top: "8%",  left: "6%" },
          { size: 12, top: "20%", left: "18%" },
          { size: 6,  top: "35%", left: "8%" },
          { size: 10, top: "52%", left: "24%" },
          { size: 14, top: "68%", left: "10%" },
          { size: 8,  top: "80%", left: "30%" },
        ].map((d, i) => (
          <div key={i} className="absolute rounded-full bg-white/15"
            style={{ width: d.size, height: d.size, top: d.top, left: d.left }} />
        ))}
      </div>

      {/* logo */}
      <div className="relative z-10 p-8 pb-0">
        <Logo light />
      </div>

      {/* headline — pushed above the building photo */}
      <div className="relative z-10 mt-auto px-8 pb-6">
        <h1 className="text-[2.4rem] font-extrabold leading-[1.1] text-white">{heading}</h1>
        <p className="mt-3 max-w-[280px] text-sm leading-relaxed text-white/70">{sub}</p>
      </div>

      {/* building photo fading in from bottom */}
      <div className="relative h-[44%] overflow-hidden">
        <img
          src={IMAGES.authBuilding}
          alt="Student hostel"
          className="h-full w-full object-cover"
          style={{ WebkitMaskImage: "linear-gradient(to top, black 55%, transparent)", maskImage: "linear-gradient(to top, black 55%, transparent)" }}
        />
      </div>
    </div>
  );
}

// ─── Shared input field ───────────────────────────────────────────────────────
function Field({
  label, icon, type = "text", placeholder, value, onChange, end, required, autoComplete,
}: {
  label: string; icon: React.ReactNode; type?: string;
  placeholder: string; value: string; onChange: (v: string) => void;
  end?: React.ReactNode; required?: boolean; autoComplete?: string;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-ink">{label}</span>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2.5 transition-colors focus-within:border-violet-brand focus-within:ring-1 focus-within:ring-violet-brand/20">
        <span className="shrink-0 text-ink-2">{icon}</span>
        <input
          type={type} value={value} required={required}
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-2/50"
        />
        {end}
      </div>
    </label>
  );
}

// ─── Google sign-in button ────────────────────────────────────────────────────
function GoogleBtn({ onPress }: { onPress: () => void }) {
  return (
    <button type="button" onClick={onPress}
      className="flex w-full items-center justify-center gap-3 rounded-xl border border-line bg-white py-2.5 text-sm font-semibold text-ink shadow-sm transition-colors hover:bg-lav-3 active:scale-[0.98]"
    >
      <svg width="18" height="18" viewBox="0 0 48 48">
        <path fill="#4285F4" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.6 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 7.9 3l5.7-5.7C34.1 6.5 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.4-.4-3.5z"/>
        <path fill="#34A853" d="M6.3 14.7l6.6 4.8C14.6 15.5 19 12 24 12c3.1 0 5.8 1.1 7.9 3l5.7-5.7C34.1 6.5 29.3 4 24 4c-7.5 0-14 4.3-17.7 10.7z"/>
        <path fill="#FBBC05" d="M24 44c5.2 0 9.9-1.9 13.5-5l-6.2-5.2C29.4 35.5 26.9 36 24 36c-5.3 0-9.7-3.4-11.3-8H6.1C9.7 39.6 16.3 44 24 44z"/>
        <path fill="#EA4335" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.3 4.1-4.3 5.5l6.2 5.2C40.9 35.4 44 30.1 44 24c0-1.2-.1-2.4-.4-3.5z"/>
      </svg>
      Continue with Google
    </button>
  );
}

// ─── Divider ──────────────────────────────────────────────────────────────────
function Divider() {
  return (
    <div className="flex items-center gap-3 text-xs text-ink-2">
      <span className="flex-1 border-t border-line" />
      or continue with
      <span className="flex-1 border-t border-line" />
    </div>
  );
}

// ─── LOGIN PAGE ───────────────────────────────────────────────────────────────
export function SignInPage() {
  return (
    <div className="flex min-h-screen bg-lav">
      <AuthLeft
        heading={<>Welcome Back <span role="img" aria-label="wave">👋</span></>}
        sub="Log in to continue your student housing journey."
      />

      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-10">
        <div className="w-full max-w-[420px]">
          {/* Mobile logo */}
          <div className="mb-6 lg:hidden"><Logo /></div>

          {/* Login / Sign Up switcher */}
          <div className="mb-7 flex rounded-full bg-white p-1 shadow-sm">
            <button className="flex-1 rounded-full bg-violet-brand py-2 text-sm font-semibold text-white shadow">
              Login
            </button>
            <Link to="/sign-up"
              className="flex flex-1 items-center justify-center rounded-full py-2 text-sm font-semibold text-ink-2 transition-colors hover:text-ink">
              Sign Up
            </Link>
          </div>

          <LoginForm />
        </div>
      </div>
    </div>
  );
}

function LoginForm() {
  const navigate = useNavigate();
  const { signIn, isLoaded } = useSignIn();
  const [email, setEmail] = useState("");
  const [pass, setPass]   = useState("");
  const [show, setShow]   = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isLoaded || !signIn) return;
    setLoading(true);
    try {
      const result = await signIn.create({ identifier: email, password: pass });
      if (result.status === "complete") {
        navigate("/app");
      } else {
        // Needs further verification (e.g. 2FA)
        toast.info("Additional verification required — check your email.");
      }
    } catch (err: unknown) {
      const msg = (err as { errors?: { message: string }[] })?.errors?.[0]?.message
        ?? "Sign-in failed — check your credentials.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    if (!isLoaded || !signIn) return;
    try {
      await signIn.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: "/sso-callback",
        redirectUrlComplete: "/app",
      });
    } catch {
      toast.error("Google sign-in failed.");
    }
  }

  return (
    <div>
      <h2 className="text-2xl font-extrabold text-ink">Log In to Your Account</h2>
      <p className="mt-1 text-sm text-ink-2">Welcome back! Please enter your details.</p>

      <form className="mt-6 space-y-4" onSubmit={(e) => void handleSubmit(e)}>
        <Field
          label="Email or Phone" icon={<Mail className="h-4 w-4" />}
          type="email" placeholder="you@example.com"
          value={email} onChange={setEmail}
          autoComplete="email" required
        />

        <Field
          label="Password" icon={<Lock className="h-4 w-4" />}
          type={show ? "text" : "password"} placeholder="••••••••"
          value={pass} onChange={setPass}
          autoComplete="current-password" required
          end={
            <button type="button" onClick={() => setShow(!show)}
              className="shrink-0 text-ink-2 hover:text-ink">
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
        />

        <div className="flex justify-end">
          <Link to="/sign-in/forgot-password"
            className="text-xs font-semibold text-violet-brand hover:underline">
            Forgot Password?
          </Link>
        </div>

        <button type="submit" disabled={loading}
          className="btn-pill w-full disabled:opacity-70">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Login →"}
        </button>

        <Divider />
        <GoogleBtn onPress={() => void handleGoogle()} />
      </form>

      <p className="mt-5 text-center text-sm text-ink-2">
        Don't have an account?{" "}
        <Link to="/sign-up" className="font-semibold text-violet-brand hover:underline">
          Sign Up
        </Link>
      </p>
    </div>
  );
}

// ─── SIGN UP PAGE ─────────────────────────────────────────────────────────────
export function SignUpPage() {
  const [sp] = useSearchParams();
  const [as, setAs] = useState<"student" | "owner">(
    sp.get("as") === "owner"
      ? "owner"
      : ((localStorage.getItem("rn_signup_role") as "student" | "owner") || "student")
  );
  useEffect(() => { localStorage.setItem("rn_signup_role", as); }, [as]);

  return (
    <div className="flex min-h-screen bg-lav">
      <AuthLeft
        heading={<>Create Your<br />Account</>}
        sub="Join Residential Nexus and find your perfect hostel."
      />

      <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-10">
        <div className="w-full max-w-[420px]">
          <div className="mb-6 lg:hidden"><Logo /></div>

          {/* Login / Sign Up switcher */}
          <div className="mb-6 flex rounded-full bg-white p-1 shadow-sm">
            <Link to="/sign-in"
              className="flex flex-1 items-center justify-center rounded-full py-2 text-sm font-semibold text-ink-2 transition-colors hover:text-ink">
              Login
            </Link>
            <button className="flex-1 rounded-full bg-violet-brand py-2 text-sm font-semibold text-white shadow">
              Sign Up
            </button>
          </div>

          <SignUpForm role={as} onRoleChange={setAs} />
        </div>
      </div>
    </div>
  );
}

function SignUpForm({
  role, onRoleChange,
}: {
  role: "student" | "owner";
  onRoleChange: (r: "student" | "owner") => void;
}) {
  const navigate = useNavigate();
  const { signUp, isLoaded } = useSignUp();

  const [name,    setName]    = useState("");
  const [email,   setEmail]   = useState("");
  const [phone,   setPhone]   = useState("");
  const [pass,    setPass]    = useState("");
  const [confirm, setConfirm] = useState("");
  const [agreed,  setAgreed]  = useState(false);
  const [showPass,    setShowPass]    = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);

  // Pending email verification step
  const [pendingVerification, setPendingVerification] = useState(false);
  const [code, setCode] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isLoaded || !signUp) return;
    if (pass !== confirm) { toast.error("Passwords don't match"); return; }
    if (!agreed) { toast.error("Please accept the Terms of Service"); return; }

    setLoading(true);
    try {
      await signUp.create({
        firstName: name.split(" ")[0] ?? name,
        lastName:  name.split(" ").slice(1).join(" ") || undefined,
        emailAddress: email,
        password: pass,
        // Store the chosen role + phone as unsafe metadata so the backend bootstrap can read it
        unsafeMetadata: { role, phone },
      });
      // Send email verification
      await signUp.prepareEmailAddressVerification({ strategy: "email_code" });
      setPendingVerification(true);
      toast.success("Check your email — we sent you a verification code.");
    } catch (err: unknown) {
      const msg = (err as { errors?: { message: string }[] })?.errors?.[0]?.message
        ?? "Sign-up failed. Please try again.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!isLoaded || !signUp) return;
    setLoading(true);
    try {
      const result = await signUp.attemptEmailAddressVerification({ code });
      if (result.status === "complete") {
        navigate("/app");
      } else {
        toast.error("Verification incomplete — please try again.");
      }
    } catch (err: unknown) {
      const msg = (err as { errors?: { message: string }[] })?.errors?.[0]?.message
        ?? "Invalid verification code.";
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    if (!isLoaded || !signUp) return;
    try {
      await signUp.authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: "/sso-callback",
        redirectUrlComplete: "/app",
      });
    } catch {
      toast.error("Google sign-up failed.");
    }
  }

  // ── Email verification screen ─────────────────────────────────────────────
  if (pendingVerification) {
    return (
      <div>
        <h2 className="text-2xl font-extrabold text-ink">Verify your email</h2>
        <p className="mt-1 text-sm text-ink-2">
          Enter the 6-digit code we sent to <b>{email}</b>.
        </p>
        <form className="mt-6 space-y-4" onSubmit={(e) => void handleVerify(e)}>
          <Field
            label="Verification Code" icon={<Mail className="h-4 w-4" />}
            type="text" placeholder="123456"
            value={code} onChange={setCode}
            autoComplete="one-time-code" required
          />
          <button type="submit" disabled={loading} className="btn-pill w-full disabled:opacity-70">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify & Continue →"}
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-ink-2">
          Wrong email?{" "}
          <button onClick={() => setPendingVerification(false)}
            className="font-semibold text-violet-brand hover:underline">
            Go back
          </button>
        </p>
      </div>
    );
  }

  // ── Main sign-up form ─────────────────────────────────────────────────────
  return (
    <div>
      {/* Role selector */}
      <p className="mb-2 text-xs font-semibold text-ink-2">I am a</p>
      <div className="mb-4 flex gap-2" data-testid="signup-role-toggle">
        <button type="button" onClick={() => onRoleChange("student")} data-testid="signup-role-student"
          className={cn(
            "flex flex-1 items-center justify-center gap-2 rounded-xl border-2 py-2.5 text-sm font-semibold transition-colors",
            role === "student"
              ? "border-violet-brand bg-lav-2 text-violet-brand"
              : "border-line text-ink-2 hover:border-violet-brand/50 hover:text-violet-brand",
          )}>
          <GraduationCap className="h-4 w-4" /> Student
        </button>
        <button type="button" onClick={() => onRoleChange("owner")} data-testid="signup-role-owner"
          className={cn(
            "flex flex-1 items-center justify-center gap-2 rounded-xl border-2 py-2.5 text-sm font-semibold transition-colors",
            role === "owner"
              ? "border-violet-brand bg-lav-2 text-violet-brand"
              : "border-line text-ink-2 hover:border-violet-brand/50 hover:text-violet-brand",
          )}>
          <Building2 className="h-4 w-4" /> Property Owner
        </button>
      </div>

      <form className="space-y-3" onSubmit={(e) => void handleSubmit(e)}>
        <Field label="Full Name" icon={<User className="h-4 w-4" />}
          placeholder="Sankhadip Santra" value={name} onChange={setName}
          autoComplete="name" required />

        <Field label="Email" icon={<Mail className="h-4 w-4" />} type="email"
          placeholder="sankha@email.com" value={email} onChange={setEmail}
          autoComplete="email" required />

        <Field label="Phone Number" icon={<Phone className="h-4 w-4" />} type="tel"
          placeholder="+91 98765 43210" value={phone} onChange={setPhone}
          autoComplete="tel" />

        <Field label="Password" icon={<Lock className="h-4 w-4" />}
          type={showPass ? "text" : "password"} placeholder="••••••••"
          value={pass} onChange={setPass}
          autoComplete="new-password" required
          end={
            <button type="button" onClick={() => setShowPass(!showPass)}
              className="shrink-0 text-ink-2 hover:text-ink">
              {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
        />

        <Field label="Confirm Password" icon={<Lock className="h-4 w-4" />}
          type={showConfirm ? "text" : "password"} placeholder="••••••••"
          value={confirm} onChange={setConfirm}
          autoComplete="new-password" required
          end={
            <button type="button" onClick={() => setShowConfirm(!showConfirm)}
              className="shrink-0 text-ink-2 hover:text-ink">
              {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
        />

        <label className="flex items-start gap-2 pt-1 text-xs text-ink-2">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 h-3.5 w-3.5 accent-violet-brand" required />
          <span>
            I agree to the{" "}
            <Link to="/about" className="font-semibold text-violet-brand hover:underline">Terms of Service</Link>
            {" "}and{" "}
            <Link to="/about" className="font-semibold text-violet-brand hover:underline">Privacy Policy</Link>
          </span>
        </label>

        <button type="submit" disabled={loading}
          className="btn-pill !mt-4 w-full disabled:opacity-70">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create Account →"}
        </button>

        <Divider />
        <GoogleBtn onPress={() => void handleGoogle()} />
      </form>

      <p className="mt-4 text-center text-sm text-ink-2">
        Already have an account?{" "}
        <Link to="/sign-in" className="font-semibold text-violet-brand hover:underline">Login</Link>
      </p>
    </div>
  );
}

// ─── POST-AUTH GATE ───────────────────────────────────────────────────────────
export function AppGate() {
  return (
    <>
      <Show when="signed-out"><Navigate to="/sign-in" replace /></Show>
      <Show when="signed-in"><GateInner /></Show>
    </>
  );
}

function GateInner() {
  const { user } = useUser();
  const { data, isLoading, isError } = useMe();
  const navigate = useNavigate();
  const [role, setRole] = useState<"student" | "owner">(
    // Prefer unsafeMetadata set during sign-up, then localStorage
    (user?.unsafeMetadata?.role as "student" | "owner")
    ?? (localStorage.getItem("rn_signup_role") as "student" | "owner")
    ?? "student"
  );
  const [phone, setPhone] = useState(
    (user?.unsafeMetadata?.phone as string) ?? ""
  );

  const boot = useMutation({
    mutationFn: () =>
      apiPost<MeResponse>("/me/bootstrap", {
        role, phone,
        full_name: user?.fullName || user?.primaryEmailAddress?.emailAddress?.split("@")[0] || "",
        email: user?.primaryEmailAddress?.emailAddress || "",
        avatar_url: user?.imageUrl || "",
      }),
    onSuccess: (r) => {
      queryClient.setQueryData(["me"], r);
      localStorage.removeItem("rn_signup_role");
      toast.success(`Welcome to Residential Nexus, ${r.profile.full_name.split(" ")[0]}!`);
      navigate(homeFor(r.profile.role), { replace: true });
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  if (isLoading || !user)
    return (
      <div className="flex min-h-screen items-center justify-center bg-lav">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-lav-2 border-t-violet-brand" />
      </div>
    );
  if (isError)
    return (
      <div className="flex min-h-screen items-center justify-center bg-lav p-6">
        <p className="font-semibold text-ink">Couldn't load your account — refresh to retry.</p>
      </div>
    );
  if (data?.bootstrapped)
    return <Navigate to={homeFor(data.profile.role)} replace />;

  const isAdmin = data?.profile.role === "admin";
  return (
    <div className="flex min-h-screen items-center justify-center bg-lav px-4 py-10">
      <div className="card-soft w-full max-w-lg p-6 sm:p-8" data-testid="onboarding-card">
        <Logo />
        <h1 className="mt-6 text-2xl font-extrabold text-ink">
          Welcome, {user.firstName || "there"}!
        </h1>
        <p className="mt-1 text-sm text-ink-2">
          {isAdmin
            ? "Your email is registered as platform admin."
            : "Tell us how you'll use Residential Nexus."}
        </p>

        {!isAdmin && (
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {([
              ["student", "I'm a Student / Tenant", "Find a hostel, pay rent, order food", <GraduationCap key="g" className="h-6 w-6" />],
              ["owner",   "I'm a Property Owner",   "List hostels, manage rooms & tenants", <Building2 key="b" className="h-6 w-6" />],
            ] as const).map(([r, t, d, ic]) => (
              <button key={r} onClick={() => setRole(r)} data-testid={`onboarding-role-${r}`}
                className={cn(
                  "rounded-2xl border-2 p-4 text-left transition-colors",
                  role === r ? "border-violet-brand bg-lav-3" : "border-line hover:border-violet-brand/40",
                )}>
                <span className="text-violet-brand">{ic}</span>
                <p className="mt-2 font-bold text-ink">{t}</p>
                <p className="mt-1 text-xs text-ink-2">{d}</p>
              </button>
            ))}
          </div>
        )}

        <label className="mt-5 block text-sm font-semibold text-ink">
          Phone number <span className="font-normal text-ink-2">(optional)</span>
        </label>
        <input
          value={phone} onChange={(e) => setPhone(e.target.value)}
          placeholder="+91 98765 43210"
          className="mt-1.5 w-full rounded-xl border border-line px-4 py-2.5 text-sm outline-none focus:border-violet-brand"
          data-testid="onboarding-phone-input"
        />

        <button
          onClick={() => boot.mutate()} disabled={boot.isPending}
          className="btn-pill mt-6 w-full"
          data-testid="onboarding-continue-button"
        >
          {boot.isPending ? "Setting up…" : "Continue"}
        </button>
      </div>
    </div>
  );
}

// ─── PAYMENT RESULTS ──────────────────────────────────────────────────────────
export function PaymentSuccess() {
  const [sp] = useSearchParams();
  const sid = sp.get("session_id") || "";
  const tries = useRef(0);
  const { data: me } = useMe();
  const q = useQuery({
    queryKey: ["pay-status", sid],
    queryFn: () => { tries.current += 1; return apiGet<PaymentStatus>(`/payments/status/${sid}`); },
    enabled: !!sid,
    refetchInterval: (query) => (
      query.state.data?.payment_status === "paid" || tries.current > 12 ? false : 2000
    ),
  });
  const paid = q.data?.payment_status === "paid";
  useEffect(() => { if (paid) queryClient.invalidateQueries(); }, [paid]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-lav px-4">
      <div className="card-soft w-full max-w-md p-8 text-center" data-testid="payment-result-card">
        {paid
          ? <CheckCircle2 className="mx-auto h-14 w-14 text-[#16A34A]" />
          : <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-lav-2 border-t-violet-brand" />}
        <h1 className="mt-4 text-2xl font-extrabold text-ink" data-testid="payment-result-title">
          {paid ? "Payment successful" : tries.current > 12 ? "Still confirming…" : "Confirming payment…"}
        </h1>
        <p className="mt-2 text-sm text-ink-2">
          {paid
            ? "Your ledger has been updated and a receipt is ready to download."
            : "This usually takes a few seconds."}
        </p>
        <Link
          to={me ? homeFor(me.profile.role) : "/app"}
          className="btn-pill mt-6"
          data-testid="payment-back-button"
        >
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}

export function PaymentCancel() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-lav px-4">
      <div className="card-soft w-full max-w-md p-8 text-center" data-testid="payment-cancel-card">
        <XCircle className="mx-auto h-14 w-14 text-[#DC2626]" />
        <h1 className="mt-4 text-2xl font-extrabold text-ink">Payment cancelled</h1>
        <p className="mt-2 text-sm text-ink-2">No money was taken. You can try again any time.</p>
        <Link to="/app" className="btn-pill mt-6" data-testid="payment-cancel-back-button">
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
