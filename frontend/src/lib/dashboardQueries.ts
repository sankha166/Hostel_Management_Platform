import { queryOptions } from "@tanstack/react-query";
import { apiGet } from "./api";
import { queryClient } from "./queryClient";
import type { AdminStats, OwnerDashboard, OwnerProperty, Payment, StudentDashboard } from "./types";

function listQuery<T>(key: string, url: string) {
  return queryOptions({ queryKey: [key], queryFn: () => apiGet<T>(url) });
}

export const ownerPropertiesQuery = listQuery<OwnerProperty[]>("owner-props", "/owner/properties");
export const ownerDashboardQuery = listQuery<OwnerDashboard>("owner-dash", "/owner/dashboard");
export const ownerPaymentsQuery = listQuery<Payment[]>("owner-payments", "/owner/payments");
export const studentDashboardQuery = listQuery<StudentDashboard>("student-dash", "/student/dashboard");
export const adminStatsQuery = listQuery<AdminStats>("admin-stats", "/admin/stats");

// Start the visible page's main request after the role check. The component
// subscribes to the same in-flight query when its JS has finished loading.
export function startPageData(path: string) {
  switch (path) {
    case "/owner": return queryClient.prefetchQuery(ownerDashboardQuery);
    case "/owner/properties": return queryClient.prefetchQuery(ownerPropertiesQuery);
    case "/owner/payments": return queryClient.prefetchQuery(ownerPaymentsQuery);
    case "/student":
    case "/student/stay": return queryClient.prefetchQuery(studentDashboardQuery);
    case "/admin": return queryClient.prefetchQuery(adminStatsQuery);
  }
}
