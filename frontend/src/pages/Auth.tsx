import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { apiGet, apiPost, ApiError, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { homeFor, useMe } from "@/lib/useMe";
import type { MeResponse, PaymentStatus } from "@/lib/types";
import { PublicFooter, PublicHeader } from "@/components/public";

type AuthMode = "login" | "register";

function AuthForm({ mode }: { mode: AuthMode }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<"student" | "owner">(
    searchParams.get("role") === "owner" ? "owner" : "student",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isRegister = mode === "register";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (isRegister && password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const body = isRegister
        ? { full_name: fullName.trim(), email: email.trim(), password, role }
        : { email: email.trim(), password };
      const account = await apiPost<MeResponse>(`/auth/${mode}`, body);
      queryClient.setQueryData(["me"], account);

      const redirect = searchParams.get("redirect");
      const next = redirect?.startsWith("/") && !redirect.startsWith("//")
        ? redirect
        : account.bootstrapped ? homeFor(account.profile.role) : "/app";
      navigate(next, { replace: true });
    } catch (reason) {
      setError(errMsg(reason, "Unable to sign in. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const fieldClass = "mt-1.5 w-full rounded-xl border border-line bg-white px-4 py-3 text-sm text-ink outline-none transition focus:border-violet-brand focus:ring-2 focus:ring-violet-brand/10";
  return (
    <div className="app-page-background min-h-screen bg-lav">
      <PublicHeader />
      <main className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 lg:grid-cols-[1fr_0.85fr] lg:items-center lg:py-20">
        <section className="max-w-xl">
          <span className="chip">RESIDENTIAL NEXUS</span>
          <h1 className="mt-5 text-4xl font-extrabold leading-tight text-ink sm:text-5xl">
            {isRegister ? "Find your place. Build your next chapter." : "Welcome back to your next home."}
          </h1>
          <p className="mt-4 max-w-lg text-base leading-relaxed text-ink-2">
            {isRegister
              ? "Create an account to find a stay, manage your property, and keep everything in one place."
              : "Sign in to manage your stay, bookings, property, and messages."}
          </p>
        </section>

        <section className="card-soft mx-auto w-full max-w-lg p-6 sm:p-8" aria-labelledby="auth-title">
          <h2 id="auth-title" className="text-2xl font-extrabold text-ink">
            {isRegister ? "Create your account" : "Sign in"}
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            {isRegister ? "Use your email and a strong password." : "Enter your email and password to continue."}
          </p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {isRegister && (
              <>
                <label className="block text-sm font-semibold text-ink" htmlFor="auth-name">Full name
                  <input id="auth-name" autoComplete="name" required maxLength={120} value={fullName} onChange={(event) => setFullName(event.target.value)} className={fieldClass} data-testid="auth-name-input" />
                </label>
                <label className="block text-sm font-semibold text-ink" htmlFor="auth-role">Account type
                  <select id="auth-role" value={role} onChange={(event) => setRole(event.target.value as "student" | "owner")} className={fieldClass} data-testid="auth-role-select">
                    <option value="student">Student</option>
                    <option value="owner">Property owner</option>
                  </select>
                </label>
              </>
            )}
            <label className="block text-sm font-semibold text-ink" htmlFor="auth-email">Email address
              <input id="auth-email" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} className={fieldClass} data-testid="auth-email-input" />
            </label>
            <label className="block text-sm font-semibold text-ink" htmlFor="auth-password">Password
              <input id="auth-password" type="password" autoComplete={isRegister ? "new-password" : "current-password"} required minLength={isRegister ? 12 : 1} maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)} className={fieldClass} data-testid="auth-password-input" />
              {isRegister && <span className="mt-1 block text-xs font-normal text-ink-2">Use at least 12 characters.</span>}
            </label>
            {isRegister && (
              <label className="block text-sm font-semibold text-ink" htmlFor="auth-confirm-password">Confirm password
                <input id="auth-confirm-password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className={fieldClass} data-testid="auth-confirm-password-input" />
              </label>
            )}
            {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700" data-testid="auth-error">{error}</p>}
            <button type="submit" disabled={busy} className="btn-pill w-full disabled:cursor-not-allowed disabled:opacity-60" data-testid="auth-submit-button">
              {busy ? "Please wait…" : isRegister ? "Create account" : "Sign in"}
            </button>
          </form>
          <p className="mt-5 text-center text-sm text-ink-2">
            {isRegister ? "Already have an account? " : "New to Residential Nexus? "}
            <Link to={isRegister ? "/login" : "/register"} className="font-bold text-violet-brand hover:underline" data-testid="auth-switch-link">
              {isRegister ? "Sign in" : "Create an account"}
            </Link>
          </p>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}

export function LoginPage() {
  return <AuthForm mode="login" />;
}

export function RegisterPage() {
  return <AuthForm mode="register" />;
}

export function AppGate() {
  const { data, isLoading, error } = useMe();
  if (isLoading) return <div className="app-page-background flex min-h-screen items-center justify-center bg-lav"><div className="h-10 w-10 animate-spin rounded-full border-4 border-lav-2 border-t-violet-brand" /></div>;
  if (error && (!(error instanceof ApiError) || error.status !== 401)) {
    return <div className="app-page-background flex min-h-screen flex-col items-center justify-center gap-3 bg-lav p-6 text-center"><p className="font-bold text-ink">We couldn't reach your account.</p><button className="btn-pill" onClick={() => window.location.reload()}>Try again</button></div>;
  }
  return <Navigate to={data ? homeFor(data.profile.role) : "/login"} replace />;
}

export function PaymentSuccess() {
  const [searchParams] = useSearchParams();
  const sessionId = searchParams.get("session_id") || "";
  const tries = useRef(0);
  const { data: me } = useMe();
  const status = useQuery({
    queryKey: ["pay-status", sessionId],
    queryFn: () => {
      tries.current += 1;
      return apiGet<PaymentStatus>(`/payments/status/${sessionId}`);
    },
    enabled: !!sessionId,
    refetchInterval: (query) => (
      query.state.data?.payment_status === "paid" || tries.current > 12 ? false : 2000
    ),
  });
  const paid = status.data?.payment_status === "paid";
  useEffect(() => {
    if (paid) void queryClient.invalidateQueries();
  }, [paid]);

  return (
    <div className="app-page-background flex min-h-screen items-center justify-center bg-lav px-4">
      <div className="card-soft w-full max-w-md p-8 text-center" data-testid="payment-result-card">
        {paid
          ? <CheckCircle2 className="mx-auto h-14 w-14 text-[#16A34A]" />
          : <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-lav-2 border-t-violet-brand" />}
        <h1 className="mt-4 text-2xl font-extrabold text-ink" data-testid="payment-result-title">
          {paid ? "Payment successful" : tries.current > 12 ? "Still confirming…" : "Confirming payment…"}
        </h1>
        <p className="mt-2 text-sm text-ink-2">
          {paid ? "Your ledger has been updated and a receipt is ready to download." : "This usually takes a few seconds."}
        </p>
        <Link to={me ? homeFor(me.profile.role) : "/login"} className="btn-pill mt-6" data-testid="payment-back-button">
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}

export function PaymentCancel() {
  return (
    <div className="app-page-background flex min-h-screen items-center justify-center bg-lav px-4">
      <div className="card-soft w-full max-w-md p-8 text-center">
        <XCircle className="mx-auto h-14 w-14 text-[#DC2626]" />
        <h1 className="mt-4 text-2xl font-extrabold text-ink">Payment cancelled</h1>
        <p className="mt-2 text-sm text-ink-2">No money was taken. You can try again any time.</p>
        <Link to="/login" className="btn-pill mt-6" data-testid="payment-cancel-back-button">
          Sign in to your account
        </Link>
      </div>
    </div>
  );
}
