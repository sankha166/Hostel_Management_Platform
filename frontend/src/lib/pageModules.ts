// Reuse Vite's module promises on direct visits, navigation intent and render.
// These loaders only fetch code. Private data waits for the session and role.
export const pageModules = {
  student: () => import("@/pages/Student"),
  matches: () => import("@/pages/Roommates"),
  plan: () => import("@/pages/Subscription"),
  properties: () => import("@/pages/OwnerProperties"),
  owner: () => import("@/pages/OwnerPro"),
  management: () => import("@/pages/Owner"),
  verification: () => import("@/pages/OwnerProfilePage"),
  inbox: () => import("@/components/Inbox"),
  admin: () => import("@/pages/Admin"),
  shared: () => import("@/pages/Shared"),
};

function moduleFor(path: string) {
  if (path === "/student/roommates") return pageModules.matches;
  if (path === "/student/nexus-plus" || path === "/owner/billing") return pageModules.plan;
  if (path === "/student" || path.startsWith("/student/")) return pageModules.student;
  if (path === "/owner/properties") return pageModules.properties;
  if (path === "/owner/profile") return pageModules.verification;
  if (path === "/owner" || path === "/owner/properties/new" || path.endsWith("/edit")) return pageModules.owner;
  if (path.startsWith("/owner/")) return pageModules.management;
  if (path === "/messages") return pageModules.inbox;
  if (path === "/admin") return pageModules.admin;
  if (["/settings", "/profile"].includes(path)) return pageModules.shared;
}

export function preloadPage(path: string) {
  const load = moduleFor(path.replace(/\/$/, ""));
  if (load) void load().catch(() => { /* Navigation can retry the import. */ });
}
