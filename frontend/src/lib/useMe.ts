import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/lib/api";
import type { MeResponse } from "@/lib/types";

/** The current authenticated account profile. */
export function useMe() {
  const q = useQuery({
    queryKey: ["me"],
    queryFn: () => apiGet<MeResponse>("/me"),
    staleTime: 30_000,
    retry: false,
  });
  return { ...q, isSignedIn: !!q.data };
}

export const homeFor = (role: string | undefined) =>
  role === "admin" ? "/admin" : role === "owner" ? "/owner" : "/student";
