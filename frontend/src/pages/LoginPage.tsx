import { Spinner } from "@/components/Loading";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Building2,
  Eye,
  EyeOff,
  GraduationCap,
  Home,
  Lock,
  Mail,
  User,
  ArrowRight,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { apiPost, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { homeFor } from "@/lib/useMe";
import type { MeResponse } from "@/lib/types";
import { PublicFooter, PublicHeader } from "@/components/public";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

type AuthMode = "login" | "register";
type Presentation = "page" | "modal";

function AuthForm({ mode, presentation }: { mode: AuthMode; presentation: Presentation }) {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [acceptTerms, setAcceptTerms] = useState(true);
  const [role, setRole] = useState<"student" | "owner">(
    searchParams.get("role") === "owner" ? "owner" : "student",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const isRegister = mode === "register";
  const isModal = presentation === "modal";

  const title = isRegister ? "Create Your Account" : "Welcome Back";
  const description = isRegister
    ? "Join thousands of students and owners"
    : "Sign in to manage your stay & bookings";

  const authIllustrationSrc = isRegister
    ? role === "owner"
      ? "/auth-signup-owner.png"
      : "/auth-signup-student.png"
    : role === "owner"
      ? "/auth-login-owner.png"
      : "/auth-login-student.png";

  const authIllustrationAlt = isRegister
    ? role === "owner"
      ? "Property owner sign up illustration"
      : "Student sign up illustration"
    : role === "owner"
      ? "Property owner login illustration"
      : "Student login illustration";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (isRegister && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (isRegister && !acceptTerms) {
      setError("Please agree to the Terms of Service and Privacy Policy.");
      return;
    }

    setBusy(true);
    try {
      const body = isRegister
        ? { full_name: fullName.trim(), email: email.trim(), password, role }
        : { email: email.trim(), password };
      const account = await apiPost<MeResponse>(`/auth/${mode}`, body);
      queryClient.setQueryData(["me"], account);
      // Only the signed-in account endpoint resolves the private owner portrait.
      if (account.profile.role === "owner" && !account.profile.avatar_url && account.profile.kyc_status !== "none") {
        void queryClient.invalidateQueries({ queryKey: ["me"] });
      }

      const redirect = searchParams.get("redirect");
      const next =
        redirect?.startsWith("/") && !redirect.startsWith("//")
          ? redirect
          : account.bootstrapped
            ? homeFor(account.profile.role)
            : "/app";
      navigate(next, { replace: true });
    } catch (reason) {
      setError(errMsg(reason, "Unable to sign in. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const inputClass =
    "w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-9 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-blue-600 focus:bg-white dark:focus:bg-card focus:ring-2 focus:ring-blue-600/15";

  const leftPanel = (
    <div className="relative hidden flex-col items-center justify-between overflow-hidden bg-gradient-to-br from-[#EEF4FF] via-[#E6EEFE] to-[#DCE8FD] dark:from-[#19385b] dark:via-[#172e4c] dark:to-[#112238] p-6 text-center md:flex">
      <div className="pointer-events-none absolute -left-10 -top-10 h-32 w-32 rounded-full bg-blue-400/20 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-10 -right-10 h-32 w-32 rounded-full bg-indigo-400/20 blur-2xl" />

      <div className="relative z-10 flex w-full items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
            <Home className="h-3.5 w-3.5" />
          </div>
          <span className="text-xs font-extrabold tracking-tight text-slate-900">
            Residential Nexus
          </span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-white/80 dark:bg-blue-400/15 px-2 py-0.5 text-[10px] font-semibold text-blue-700 shadow-sm backdrop-blur-sm">
          <Sparkles className="h-2.5 w-2.5" />
        </span>
      </div>

      <div className="relative z-10 my-4 flex flex-col items-center">
        <img
          src={authIllustrationSrc}
          alt={authIllustrationAlt}
          className="h-80 w-auto object-contain mix-blend-multiply drop-shadow-sm dark:mix-blend-normal"
        />
        <h1 className="mt-3 text-base font-extrabold leading-snug text-slate-900">
          {isRegister
            ? role === "owner"
              ? "List Your Property"
              : "Find Your Next Home"
            : role === "owner"
              ? "Owner Portal"
              : "Smart Student Living"}
        </h1>
        <p className="mt-1 max-w-[220px] text-[11px] leading-relaxed text-slate-600">
          {isRegister
            ? role === "owner"
              ? "Publish verified rooms, manage inquiries, and track occupancy."
              : "Connect directly with verified hostels and zero brokerage."
            : role === "owner"
              ? "Manage listings, tenant bookings, and rent updates in one place."
              : "Manage bookings, rent, meals, and messages in one hub."}
        </p>
      </div>

      <div className="relative z-10 flex items-center gap-1.5 rounded-full border border-blue-200/70 bg-white/75 dark:bg-card/80 px-3 py-1 text-[10px] font-medium text-slate-600 backdrop-blur-sm">
        <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
        Student &amp; Owner Portal
      </div>
    </div>
  );

  const formContent = (
    <div className="flex flex-col justify-center bg-white px-6 py-5 sm:px-7">
      <div className="mb-3 flex items-center gap-2 md:hidden">
        <div className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white">
          <Home className="h-3.5 w-3.5" />
        </div>
        <span className="text-xs font-bold text-slate-900">Residential Nexus</span>
      </div>

      {isModal ? (
        <>
          <DialogTitle id="auth-title" className="text-lg font-extrabold text-slate-900">
            {title}
          </DialogTitle>
          <DialogDescription className="mt-0.5 text-xs text-slate-500">
            {description}
          </DialogDescription>
        </>
      ) : (
        <>
          <h2 id="auth-title" className="text-lg font-extrabold text-slate-900">
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">{description}</p>
        </>
      )}

      <div
        className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-slate-200/80 bg-slate-100/80 p-1"
        role="group"
        aria-label="Account type"
      >
        <button
          type="button"
          onClick={() => setRole("student")}
          data-testid="auth-role-student"
          className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold transition ${
            role === "student"
              ? "bg-white text-blue-600 shadow-sm ring-1 ring-slate-200/70"
              : "text-slate-600 hover:text-slate-800"
          }`}
        >
          <GraduationCap className="h-3.5 w-3.5" />
          Student
        </button>
        <button
          type="button"
          onClick={() => setRole("owner")}
          data-testid="auth-role-owner"
          className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[11px] font-semibold transition ${
            role === "owner"
              ? "bg-white text-blue-600 shadow-sm ring-1 ring-slate-200/70"
              : "text-slate-600 hover:text-slate-800"
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          Property Owner
        </button>
      </div>

      <form onSubmit={submit} className={isRegister ? "mt-3 space-y-2.5" : "mt-3.5 space-y-3"}>
        {isRegister && (
          <div>
            <label htmlFor="auth-name" className="block text-[11px] font-semibold text-slate-700">
              Full Name
            </label>
            <div className="relative mt-1">
              <User className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                id="auth-name"
                autoComplete="name"
                required
                maxLength={120}
                placeholder="Sankhadip Santra"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
                data-testid="auth-name-input"
              />
            </div>
          </div>
        )}

        <div>
          <label htmlFor="auth-email" className="block text-[11px] font-semibold text-slate-700">
            Email Address
          </label>
          <div className="relative mt-1">
            <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
              data-testid="auth-email-input"
            />
          </div>
        </div>

        <div>
          <label htmlFor="auth-password" className="block text-[11px] font-semibold text-slate-700">
            Password
          </label>
          <div className="relative mt-1">
            <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              autoComplete={isRegister ? "new-password" : "current-password"}
              required
              minLength={isRegister ? 12 : 1}
              maxLength={72}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
              data-testid="auth-password-input"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>

          {!isRegister && (
            <div className="mt-1.5 flex items-center justify-between">
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="h-3 w-3 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
                Remember me
              </label>
              <Link
                to="/forgot-password"
                className="text-[11px] font-semibold text-blue-600 hover:underline"
              >
                Forgot Password?
              </Link>
            </div>
          )}
        </div>

        {isRegister && (
          <div>
            <label
              htmlFor="auth-confirm-password"
              className="block text-[11px] font-semibold text-slate-700"
            >
              Confirm Password (min 12 chars)
            </label>
            <div className="relative mt-1">
              <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                id="auth-confirm-password"
                type={showConfirmPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={72}
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={inputClass}
                data-testid="auth-confirm-password-input"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                {showConfirmPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        )}

        {isRegister && (
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
            <input
              type="checkbox"
              checked={acceptTerms}
              onChange={(e) => setAcceptTerms(e.target.checked)}
              className="h-3 w-3 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            <span>
              I agree to{" "}
              <Link to="/terms" className="font-semibold text-blue-600 hover:underline">
                Terms
              </Link>{" "}
              &amp;{" "}
              <Link to="/privacy" className="font-semibold text-blue-600 hover:underline">
                Privacy
              </Link>
            </span>
          </label>
        )}

        {error && (
          <p
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-medium text-red-700"
            data-testid="auth-error"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy}
          data-testid="auth-submit-button"
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 py-2.5 text-xs font-semibold text-white shadow-md shadow-blue-600/20 transition hover:from-blue-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy && <Spinner inverse className="text-sm" />}
          {busy ? "Please wait…" : isRegister ? "Create Account" : "Sign In"}
          {!busy && <ArrowRight className="h-3.5 w-3.5" />}
        </button>
      </form>

      <div className="my-3 flex items-center gap-2.5">
        <div className="h-px flex-1 bg-slate-200" />
        <span className="text-[10px] font-medium text-slate-500">or continue with</span>
        <div className="h-px flex-1 bg-slate-200" />
      </div>

      <button
        type="button"
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:hover:bg-accent"
      >
        
        {isRegister ? "Sign up with Google" : "Continue with Google"}
      </button>

      <p className="mt-3 text-center text-[11px] text-slate-500">
        {isRegister ? "Already have an account? " : "Don't have an account? "}
        <Link
          to={isRegister ? "/login" : "/register"}
          state={location.state}
          className="font-bold text-blue-600 hover:underline"
          data-testid="auth-switch-link"
        >
          {isRegister ? "Login" : "Sign Up"}
        </Link>
      </p>
    </div>
  );

  if (isModal) {
    return (
      <div className="grid w-full overflow-hidden md:grid-cols-[0.95fr_1.05fr]">
        {leftPanel}
        {formContent}
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-[#F4F7FC] dark:bg-background">
      <PublicHeader />
      <main className="flex flex-1 items-center justify-center px-4 py-4 sm:px-6">
        <div className="grid w-full max-w-[740px] overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xl shadow-blue-900/5 md:grid-cols-[0.95fr_1.05fr]">
          {leftPanel}
          {formContent}
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

export function LoginPage() {
  return <AuthForm mode="login" presentation="page" />;
}

export function RegisterPage() {
  return <AuthForm mode="register" presentation="page" />;
}

export function AuthDialog({ mode, onClose }: { mode: AuthMode; onClose: () => void }) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl border border-slate-200/80 p-0 shadow-2xl shadow-blue-900/15 sm:max-w-[740px]"
        data-testid="auth-dialog"
      >
        <AuthForm mode={mode} presentation="modal" />
      </DialogContent>
    </Dialog>
  );
}