import {
  Building2,
  CalendarCheck2,
  ChartNoAxesCombined,
  CreditCard,
  LayoutGrid,
  MessagesSquare,
  Palette,
  ShieldCheck,
  Users,
} from "lucide-react";

export const sections = {
  overview: { name: "Overview", icon: LayoutGrid },
  analytics: { name: "Analytics", icon: ChartNoAxesCombined },
  verifications: { name: "Owner verification", icon: ShieldCheck },
  properties: { name: "Properties", icon: Building2 },
  users: { name: "Users & roles", icon: Users },
  bookings: { name: "Bookings", icon: CalendarCheck2 },
  payments: { name: "Payments", icon: CreditCard },
  complaints: { name: "Complaints", icon: MessagesSquare },
  theme: { name: "Appearance", icon: Palette },
};
export type Section = keyof typeof sections;
export type Queue = Exclude<Section, "theme" | "overview" | "analytics">;
export function activeSection(tab: string | null): Section {
  return tab && Object.hasOwn(sections, tab) ? (tab as Section) : "overview";
}
export function adminLink(tab: Section, status?: string) {
  return "/admin?" + new URLSearchParams({ tab, ...(status ? { status } : {}) });
}
export function label(value?: string | null) {
  if (!value) return "—";
  return (
    (
      { pending_review: "In review", in_progress: "In progress", upi: "UPI", qr: "QR" } as Record<
        string,
        string
      >
    )[value] || value.charAt(0).toUpperCase() + value.slice(1).replaceAll("_", " ")
  );
}
export function exportCsv(name: string, rows: (string | number)[][]) {
  const csv = rows
    .map((row) => row.map((item) => '"' + String(item).replaceAll('"', '""') + '"').join(","))
    .join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "residential-nexus-" + name + ".csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
