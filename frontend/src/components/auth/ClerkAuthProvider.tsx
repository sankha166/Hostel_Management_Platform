import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ClerkProvider, useAuth } from "@clerk/react";
import { setTokenGetter } from "@/lib/api";
import { queryClient } from "@/lib/queryClient";

// ---------------------------------------------------------------------------
// Appearance
// ---------------------------------------------------------------------------
const appearance = {
  variables: {
    colorPrimary: "#7C3AED",
    colorPrimaryForeground: "#FFFFFF",
    colorForeground: "#1E1235",
    colorBackground: "#FFFFFF",
    colorInput: "#FFFFFF",
    colorInputForeground: "#1E1235",
    colorBorder: "#E9E3F5",
    fontFamily: "'Plus Jakarta Sans Variable', sans-serif",
    borderRadius: "0.75rem",
  },
};

// ---------------------------------------------------------------------------
// TokenBridge – wires Clerk's getToken into the fetch layer and clears the
// react-query cache on sign-out so one account's data never leaks to the next.
// ---------------------------------------------------------------------------
function TokenBridge() {
  const { getToken, isSignedIn } = useAuth();
  useEffect(() => {
    setTokenGetter(isSignedIn ? () => getToken() : null);
    if (!isSignedIn) queryClient.clear();
    else queryClient.invalidateQueries();
  }, [getToken, isSignedIn]);
  return null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
type ClerkCfg = { enabled: boolean; publishable_key: string; proxy_url: string };

/** The env var, if the user set a real key in .env.local */
const ENV_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
const IS_REAL_KEY = !!ENV_KEY && ENV_KEY.startsWith("pk_") && ENV_KEY !== "pk_test_placeholder";

// ---------------------------------------------------------------------------
// When running in stub mode (Vite aliased @clerk/react → clerk-stub.tsx),
// ClerkProvider, useAuth etc. are already the stubs — this file just wraps
// children with zero overhead.
// When a real Clerk key is present (env var or backend config), initialise the
// real ClerkProvider.
// ---------------------------------------------------------------------------
export default function ClerkAuthProvider({ children }: { children: ReactNode }) {
  // If Vite resolved @clerk/react as the stub, ClerkProvider is a no-op wrapper
  // and useAuth returns { isSignedIn: false, isLoaded: true }. We just render.
  if (!IS_REAL_KEY) {
    // Stub mode — no backend fetch needed, ClerkProvider (stub) wraps children.
    return (
      <>
        <StubBanner />
        <ClerkProvider publishableKey="pk_stub">
          {children}
        </ClerkProvider>
      </>
    );
  }

  // Real key from env — no backend fetch needed.
  return <RealProvider publishableKey={ENV_KEY!}>{children}</RealProvider>;
}

// ---------------------------------------------------------------------------
// Stub banner
// ---------------------------------------------------------------------------
function StubBanner() {
  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 9999,
        background: "#7C3AED",
        color: "#fff",
        fontSize: 13,
        padding: "7px 16px",
        textAlign: "center",
      }}
    >
      ⚠️ <strong>Stub mode</strong> — no backend / no Clerk key. Auth is bypassed.
      Set <code>VITE_CLERK_PUBLISHABLE_KEY</code> in <code>.env.local</code> to a real{" "}
      <code>pk_test_…</code> key to enable login.
    </div>
  );
}

// ---------------------------------------------------------------------------
// Real provider — wraps ClerkProvider with routing + TokenBridge
// ---------------------------------------------------------------------------
function RealProvider({ publishableKey, proxyUrl, children }: { publishableKey: string; proxyUrl?: string; children: ReactNode }) {
  const navigate = useNavigate();
  return (
    <ClerkProvider
      publishableKey={publishableKey}
      proxyUrl={proxyUrl || undefined}
      appearance={appearance}
      routerPush={(to: string) => navigate(to)}
      routerReplace={(to: string) => navigate(to, { replace: true })}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/app"
      signUpFallbackRedirectUrl="/app"
      afterSignOutUrl="/"
    >
      <TokenBridge />
      {children}
    </ClerkProvider>
  );
}

// ---------------------------------------------------------------------------
// Legacy backend-config loader (kept for environments that set
// VITE_CLERK_PUBLISHABLE_KEY="" and rely on /api/clerk/config instead).
// Not used in local dev with the default .env.local.
// ---------------------------------------------------------------------------
export function BackendConfigProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [config, setConfig] = useState<ClerkCfg | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async (attempt = 0): Promise<void> => {
      try {
        const cfg = (await (await fetch(`/api/clerk/config`)).json()) as ClerkCfg;
        if (cfg.enabled) {
          if (!cancelled) setConfig(cfg);
          return;
        }
      } catch {
        /* retry */
      }
      if (cancelled) return;
      if (attempt >= 20) { setUnavailable(true); return; }
      setTimeout(() => void load(attempt + 1), 1500);
    };
    void load();
    return () => { cancelled = true; };
  }, []);

  if (unavailable)
    return <p style={{ padding: 24 }}>Sign-in is unavailable right now. Refresh to retry.</p>;
  if (!config)
    return (
      <div className="flex min-h-screen items-center justify-center bg-lav" data-testid="app-loading">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-lav-2 border-t-violet-brand" />
      </div>
    );

  return (
    <ClerkProvider
      publishableKey={config.publishable_key}
      proxyUrl={config.proxy_url || undefined}
      appearance={appearance}
      routerPush={(to: string) => navigate(to)}
      routerReplace={(to: string) => navigate(to, { replace: true })}
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/app"
      signUpFallbackRedirectUrl="/app"
      afterSignOutUrl="/"
    >
      <TokenBridge />
      {children}
    </ClerkProvider>
  );
}
