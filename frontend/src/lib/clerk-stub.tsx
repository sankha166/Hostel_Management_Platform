/**
 * Stub replacement for @clerk/react when running without a backend/Clerk key.
 * Vite aliases @clerk/react to this file when VITE_CLERK_PUBLISHABLE_KEY is
 * "pk_test_placeholder" (the default in .env.local).
 *
 * Every hook returns "signed out / not loaded" so the public pages render
 * normally and auth-gated routes redirect to /sign-in (which also renders fine).
 */
import { createContext, useContext, type ReactNode } from "react";

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------
type StubUser = {
  id: string;
  fullName: string | null;
  firstName: string | null;
  primaryEmailAddress: { emailAddress: string } | null;
  imageUrl: string;
};

type AuthState = {
  isSignedIn: boolean | undefined;
  isLoaded: boolean;
  userId: string | null;
  getToken: () => Promise<string | null>;
};

const AuthCtx = createContext<AuthState>({
  isSignedIn: false,
  isLoaded: true,
  userId: null,
  getToken: async () => null,
});

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------
export function ClerkProvider({ children }: { children: ReactNode; [key: string]: unknown }) {
  const value: AuthState = {
    isSignedIn: false,
    isLoaded: true,
    userId: null,
    getToken: async () => null,
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------
export function useAuth() {
  const { isSignedIn, isLoaded, userId, getToken } = useContext(AuthCtx);
  return { isSignedIn, isLoaded, userId, getToken, sessionId: null };
}

export function useUser() {
  return {
    isSignedIn: false,
    isLoaded: true,
    user: null as StubUser | null,
  };
}

export function useSignIn() {
  return { isLoaded: true, signIn: null };
}

export function useSignUp() {
  return { isLoaded: true, signUp: null };
}

export function useClerk() {
  return {
    signOut: async () => {},
    openUserProfile: () => {},
    openSignIn: () => {},
  };
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------
export function Show({ when, children }: { when: "signed-in" | "signed-out" | string; children: ReactNode }) {
  const { isSignedIn } = useContext(AuthCtx);
  if (when === "signed-in" && isSignedIn) return <>{children}</>;
  if (when === "signed-out" && !isSignedIn) return <>{children}</>;
  return null;
}

export function SignIn(_props: Record<string, unknown>) {
  return (
    <div style={{ padding: 32, maxWidth: 400, margin: "0 auto" }}>
      <div style={{ background: "#F3F0FF", borderRadius: 16, padding: 24, textAlign: "center" }}>
        <p style={{ fontWeight: 700, fontSize: 18, color: "#1E1235" }}>Sign In (stub mode)</p>
        <p style={{ color: "#6B5E82", marginTop: 8, fontSize: 14 }}>
          Auth is stubbed — set a real <code>VITE_CLERK_PUBLISHABLE_KEY</code> in <code>.env.local</code> to enable login.
        </p>
      </div>
    </div>
  );
}

export function SignUp(_props: Record<string, unknown>) {
  return (
    <div style={{ padding: 32, maxWidth: 400, margin: "0 auto" }}>
      <div style={{ background: "#F3F0FF", borderRadius: 16, padding: 24, textAlign: "center" }}>
        <p style={{ fontWeight: 700, fontSize: 18, color: "#1E1235" }}>Sign Up (stub mode)</p>
        <p style={{ color: "#6B5E82", marginTop: 8, fontSize: 14 }}>
          Auth is stubbed — set a real <code>VITE_CLERK_PUBLISHABLE_KEY</code> in <code>.env.local</code> to enable registration.
        </p>
      </div>
    </div>
  );
}

export function AuthenticateWithRedirectCallback() {
  return null;
}

export function UserButton(_props: Record<string, unknown>) {
  return null;
}
