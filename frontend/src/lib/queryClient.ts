import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";

// The session boundary clears this cache. Briefly reuse data when switching tabs.
// Writes still invalidate affected records immediately, regardless of staleTime.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: (count, error) => count < 1 && (!(error instanceof ApiError) || error.status >= 500),
      retryDelay: 500,
    },
  },
});

const ledgerKeys = new Set([
  "owner-payments",
  "owner-dash",
  "owner-tenants",
  "owner-props",
  "owner-prop",
  "student-dash",
  "student-payments",
  "dashboard-activity",
  "tenant-profile",
  "notifications",
  "wallet",
  "options",
  "finance-document",
  "owner-bookings",
  "my-bookings",
  "convs",
  "msgs",
  "receipt-check",
  "admin-payments",
  "admin-records",
  "admin-stats",
]);

export function refreshPayments() {
  void queryClient.invalidateQueries({ predicate: (query) => ledgerKeys.has(String(query.queryKey[0])) });
}

export function refreshRecords(...keys: string[]) {
  void queryClient.invalidateQueries({ predicate: (query) => keys.includes(String(query.queryKey[0])) });
}
