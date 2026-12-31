import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound, Mail, MailCheck } from "lucide-react";
import { PublicHeader } from "@/components/public";
import { ApiError, apiPost, errMsg } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";

const field = "mt-1.5 w-full rounded-lg border border-border bg-background px-3 py-2.5 text-base font-normal text-foreground outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 sm:text-sm";
const action = "inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#1765cf] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60";
const secondary = "text-sm font-semibold text-blue-700 hover:underline disabled:text-muted-foreground disabled:no-underline dark:text-blue-300";

function recoveryError(reason: unknown, fallback: string) {
  return reason instanceof ApiError && reason.status === 404
    ? "Password recovery isn’t enabled on this site yet. Please use the current app or contact support."
    : errMsg(reason, fallback);
}

export default function PasswordRecovery() {
  const location = useLocation();
  const [params] = useSearchParams();
  const [step, setStep] = useState<"request" | "code" | "done">(params.get("step") === "code" ? "code" : "request");
  const [email, setEmail] = useState<string>(location.state?.recoveryEmail ?? "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [wait, setWait] = useState(0);
  const [requestedEmail, setRequestedEmail] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const address = email.trim().toLowerCase();
  const waiting = address === requestedEmail && wait > 0;
  const Icon = step === "request" ? KeyRound : step === "code" ? MailCheck : CheckCircle2;

  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  async function requestCode() {
    if (busy || waiting) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await apiPost("/auth/forgot-password", { email: address });
      setRequestedEmail(address);
      setWait(60);
      setCode("");
      setStep("code");
      setNotice("If this address is registered, check your inbox or spam folder.");
    } catch (reason) {
      setError(recoveryError(reason, "Could not request a code. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step === "request") return requestCode();
    setError("");
    setNotice("");
    if (code.replace(/[\s-]/g, "").length !== 12) return setError("Enter the 12-character code from your email.");
    if (Array.from(password).length < 12 || new TextEncoder().encode(password).length > 72)
      return setError("Use at least 12 characters and at most 72 UTF-8 bytes.");
    if (password !== confirm) return setError("Passwords don’t match. Re-enter the new password.");
    setBusy(true);
    try {
      await apiPost("/auth/reset-password", { email: address, code, password });
      setPassword("");
      setConfirm("");
      setCode("");
      setStep("done");
      queryClient.clear();
    } catch (reason) {
      setError(recoveryError(reason, "Could not reset your password. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-gradient-to-b from-blue-50 via-background to-background text-foreground dark:from-blue-950/40">
      <PublicHeader />
      <main className="flex flex-1 items-center justify-center px-4 py-4 sm:py-7">
        <section aria-labelledby="recovery-heading" className="w-full max-w-md rounded-lg border border-border bg-card p-5 shadow-xl shadow-blue-950/5 sm:p-8">
          <div className="mb-3 flex sm:mb-5 items-center justify-between">
            <div className={step === "done" ? "rounded-lg bg-emerald-100 p-3 text-emerald-700" : "rounded-lg bg-blue-100 p-3 text-blue-700 dark:bg-blue-950 dark:text-blue-300"}>
              <Icon className="size-6" aria-hidden />
            </div>
            {step !== "done" && <span className="text-xs font-medium text-muted-foreground">Step {step === "request" ? 1 : 2} of 2</span>}
          </div>
          <h1 ref={heading} tabIndex={-1} id="recovery-heading" className="text-2xl font-bold tracking-tight outline-none">
            {step === "request" ? "Forgot your password?" : step === "code" ? "Reset your password" : "Password updated"}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {step === "request" ? "Enter the email you use for Residential Nexus to request a one-time code."
              : step === "code" ? "Use your latest code within 10 minutes."
              : "You’ve been signed out on all devices. Sign in again with your new password."}
          </p>
          {step === "done" ? (
            <Link replace to="/login" state={{ recoveryEmail: address }} className={action + " mt-6"}>Sign in <ArrowRight className="size-4" /></Link>
          ) : (
            <form onSubmit={submit} className="mt-4 space-y-3 sm:space-y-4" aria-busy={busy}>
              <label className="block text-sm font-medium">
                Email address
                <span className="relative block">
                  <Mail className="pointer-events-none absolute left-3 top-5 size-4 text-muted-foreground" />
                  <input type="email" autoComplete="email" required disabled={busy} maxLength={320}
                    value={email} onChange={e => { setEmail(e.target.value); setNotice(""); setError(""); }}
                    className={field + " pl-10"} placeholder="you@example.com" />
                </span>
              </label>
              {notice && <p role="status" className="rounded-lg bg-blue-50 p-3 text-xs leading-relaxed text-blue-900 dark:bg-blue-950 dark:text-blue-100">{notice}</p>}
              {step === "code" && <>
                <label className="block text-sm font-medium">
                  Reset code
                  <input type="text" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false}
                    required maxLength={20} value={code} onChange={e => setCode(e.target.value.replace(/[\s-]/g, "").toUpperCase())}
                    className={field + " font-mono tracking-wider"} placeholder="12-character code" />
                </label>
                <div className="flex justify-end">
                  <button type="button" className={secondary} disabled={busy || waiting || !address} onClick={requestCode}>
                    {waiting ? `Resend code in ${wait}s` : "Resend code"}
                  </button>
                </div>
                <div>
                  <label htmlFor="new-password" className="text-sm font-medium">New password</label>
                  <div className="relative">
                    <input id="new-password" className={field + " pr-12"} type={visible ? "text" : "password"} autoComplete="new-password"
                      required minLength={12} value={password} onChange={e => setPassword(e.target.value)} aria-describedby="password-rule" />
                    <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide passwords" : "Show passwords"}
                      className="absolute right-1 top-2 p-2 text-muted-foreground">{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
                  </div>
                  <p id="password-rule" className="mt-1.5 text-xs text-muted-foreground">Use at least 12 characters.</p>
                </div>
                <label className="block text-sm font-medium">
                  Confirm new password
                  <input className={field} type={visible ? "text" : "password"} autoComplete="new-password" required
                    value={confirm} onChange={e => setConfirm(e.target.value)} />
                </label>
              </>}
              {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{error}</p>}
              <button type="submit" className={action} disabled={busy || (step === "request" && waiting)}>
                {busy ? "Please wait…" : step === "request" ? "Send reset code" : "Reset password"} <ArrowRight className="size-4" />
              </button>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Link to="/login" state={{ recoveryEmail: address }} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
                  <ArrowLeft className="size-4" /> Back to sign in
                </Link>
                {step === "request" && <button type="button" disabled={busy} className={secondary}
                  onClick={() => { setStep("code"); setError(""); }}>I have a code</button>}
              </div>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
