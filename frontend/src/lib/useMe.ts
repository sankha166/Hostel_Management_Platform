import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@clerk/react";
import { apiGet } from "@/lib/api";
import type { MeResponse } from "@/lib/types";

/** The signed-in app profile (role + details). Disabled while signed out. */
export function useMe() {
  const { isSignedIn, isLoaded } = useAuth();
  const q = useQuery({
    queryKey: ["me"],
    queryFn: () => apiGet<MeResponse>("/me"),
    enabled: !!isSignedIn,
    staleTime: 30_000,
    retry: 1,
  });
  return { ...q, isSignedIn: !!isSignedIn, clerkLoaded: isLoaded };
}

export const homeFor = (role: string | undefined) =>
  role === "admin" ? "/admin" : role === "owner" ? "/owner" : "/student";
