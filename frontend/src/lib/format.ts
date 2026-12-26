export const inr = (n: number | null | undefined, decimals = Number.isInteger(n ?? 0) ? 0 : 2) =>
  "₹" +
  Number(n ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2025-12-25" → "25 Dec 2025" (date-only strings parsed without TZ shift). */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.endsWith("Z") || iso.includes("+") ? iso : iso + "Z");
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return `${fmtDate(iso)} · ${fmtTime(iso)}`;
}

export function initials(name: string): string {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase())
      .join("") || "RN"
  );
}

export const roomTypeLabel = (t: string) =>
  ({ single: "Single", double: "2 Sharing", triple: "3 Sharing" })[t] ?? t;

export const FALLBACK_IMG =
  "https://images.unsplash.com/photo-1580216643062-cf460548a66a?auto=format&fit=crop&w=1200&q=80";

export const IMAGES = {
  heroBuilding:
    "https://images.unsplash.com/photo-1580216643062-cf460548a66a?auto=format&fit=crop&w=1400&q=85",
  authBuilding: "https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1000&q=80",
  chef: "https://images.unsplash.com/photo-1625631980777-823fc2938950?auto=format&fit=crop&w=900&q=80",
  thali: "https://images.unsplash.com/photo-1589778655375-3e622a9fc91c?auto=format&fit=crop&w=900&q=80",
  t1: "https://images.unsplash.com/photo-1725033489648-a819750348eb?auto=format&fit=crop&w=200&q=80",
  t2: "https://images.unsplash.com/photo-1757744705465-ea08b0ddc38a?auto=format&fit=crop&w=200&q=80",
  t3: "https://images.unsplash.com/photo-1463335361701-e90f4c5045d0?auto=format&fit=crop&w=200&q=80",
};

/** Move-in anniversaries clamp to the last valid day of a short month. */
export function stayLength(
  stay: {
    check_in: string | null;
    status: string;
    expected_check_out?: string | null;
    business_date?: string;
  },
  today = stay.business_date ?? new Date().toISOString().slice(0, 10),
) {
  const start = stay.check_in?.slice(0, 10),
    end = stay.status === "checked_out" ? stay.expected_check_out?.slice(0, 10) : today;
  if (!start || !end || !Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end))) return "—";
  if (end < start) return "Upcoming";
  const [y, m, d] = start.split("-").map(Number);
  const [ey, em] = end.split("-").map(Number);
  const anchor = (n: number) =>
    Date.UTC(y, m - 1 + n, Math.min(d, new Date(Date.UTC(y, m + n, 0)).getUTCDate()));
  let months = (ey - y) * 12 + em - m;
  if (anchor(months) > Date.parse(end)) months--;
  const days = (Date.parse(end) - anchor(months)) / 86400000;
  const unit = (n: number, label: string) => n + " " + label + (n === 1 ? "" : "s");
  return [
    months >= 12 && unit(Math.floor(months / 12), "year"),
    months % 12 > 0 && unit(months % 12, "month"),
    (days > 0 || !months) && unit(days, "day"),
  ]
    .filter(Boolean)
    .join(" ");
}
