import { useEffect, useRef } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { apiGet, ApiError } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";
import { homeFor, useMe } from "@/lib/useMe";
import type { PaymentStatus } from "@/lib/types";
import { AuthModalLink } from "@/components/AuthModalLink";

export function AppGate() {
  const { data, isLoading, error } = useMe();
  const location = useLocation();
  if (isLoading) return <div className="app-page-background flex min-h-screen items-center justify-center bg-lav"><div className="h-10 w-10 animate-spin rounded-full border-4 border-lav-2 border-t-violet-brand" /></div>;
  if (error && (!(error instanceof ApiError) || error.status !== 401)) {
    return <div className="app-page-background flex min-h-screen flex-col items-center justify-center gap-3 bg-lav p-6 text-center"><p className="font-bold text-ink">We couldn't reach your account.</p><button className="btn-pill" onClick={() => window.location.reload()}>Try again</button></div>;
  }
  if (!data) {
    const redirect = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirect)}`} state={{ backgroundLocation: { pathname: "/", search: "", hash: "" } }} replace />;
  }
  return <Navigate to={homeFor(data.profile.role)} replace />;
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
      ["paid","review"].includes(query.state.data?.payment_status||"") || tries.current > 12 ? false : 2000
    ),
  });
  const review=status.data?.payment_status==="review";
  const paid = status.data?.payment_status === "paid";
  useEffect(() => {
    if (paid||review) void queryClient.invalidateQueries();
  }, [paid,review]);

  return (
    <div className="app-page-background flex min-h-screen items-center justify-center bg-lav px-4">
      <div className="card-soft w-full max-w-md p-8 text-center" data-testid="payment-result-card">
        {review?<p className="text-amber-700">Pending review</p>:paid
          ? <CheckCircle2 className="mx-auto h-14 w-14 text-[#16A34A]" />
          : <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-lav-2 border-t-violet-brand" />}
        <h1 className="mt-4 text-2xl font-extrabold text-ink" data-testid="payment-result-title">
          {review?"Awaiting owner verification":paid ? "Payment successful" : tries.current > 12 ? "Still confirming…" : "Confirming payment…"}
        </h1>
        <p className="mt-2 text-sm text-ink-2">
          {review?"Your payment was received. You do not need to pay again.":paid ? "Your ledger has been updated. Check your dashboard for receipt availability." : "This usually takes a few seconds."}
        </p>
        {me
          ? <Link to={homeFor(me.profile.role)} className="btn-pill mt-6" data-testid="payment-back-button">Back to dashboard</Link>
          : <AuthModalLink to="/login" className="btn-pill mt-6" data-testid="payment-back-button">Back to dashboard</AuthModalLink>}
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
        <AuthModalLink to="/login" className="btn-pill mt-6" data-testid="payment-cancel-back-button">
          Sign in to your account
        </AuthModalLink>
      </div>
    </div>
  );
}
