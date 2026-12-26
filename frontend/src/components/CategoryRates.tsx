import { BedDouble } from "lucide-react";
import type { Room } from "@/lib/types";
import { inr } from "@/lib/format";
import { category } from "./PropertyPanels";

export function groupsOf(rooms: Room[]) {
  const groups = new Map<string, Room[]>();
  for (const room of rooms) {
    const key = category(room);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(room);
  }
  return Array.from(groups, ([name, items]) => ({
    name,
    items,
    original: Object.fromEntries(items.map((r) => [r.id, [r.rent_amount, r.beds_total]])),
    prices: [...new Set(items.map((r) => r.rent_amount))].sort((a, b) => a - b),
    capacities: [...new Set(items.map((r) => r.beds_total))],
  }));
}

export type RateDraft = Map<string, { price?: string; beds?: string }>;
export function CategoryRates({
  groups,
  draft,
  change,
  preview = false,
}: {
  groups: ReturnType<typeof groupsOf>;
  draft: RateDraft;
  change: (v: RateDraft) => void;
  preview?: boolean;
}) {
  return (
    <section className="my-3 space-y-2 text-sm">
      {!preview && (
        <p className="rounded-lg bg-blue-50 p-3 text-xs leading-5 text-blue-900">
          A new rate applies to every room of that type for future bookings. Existing stays and quotes keep
          their price. Change custom capacity only when rooms are empty. Use Rooms to remove individual rooms.
        </p>
      )}
      {groups.map(({ name, items, prices, capacities }) => {
        const item = draft.get(name) ?? {};
        const rate = inr(prices[0]) + (prices.length > 1 ? " – " + inr(prices[prices.length - 1]) : "");
        return (
          <div
            key={name}
            className="grid items-center gap-3 rounded-lg border border-line bg-white p-3 sm:grid-cols-[1.6fr_1fr_1fr]"
          >
            <div className="flex items-center gap-3">
              <BedDouble className="shrink-0 text-violet-brand" size={20} />
              <div>
                <strong className="font-semibold capitalize">
                  {name}
                  {items[0].room_type !== "custom" && " sharing"}
                </strong>
                <p className="text-xs text-ink-2">
                  {items.length} rooms · {items.reduce((n, r) => n + r.beds_total, 0)} beds
                </p>
                <p className="text-xs text-ink-2">{rate} / bed per month</p>
              </div>
            </div>
            {items[0].room_type === "custom" && !preview ? (
              <label className="text-xs">
                Beds per room
                <input
                  type="number"
                  className="rn-field mt-1"
                  min={1}
                  max={8}
                  placeholder={capacities.join(", ")}
                  value={item.beds ?? ""}
                  onChange={(e) => change(new Map(draft).set(name, { ...item, beds: e.target.value }))}
                />
              </label>
            ) : (
              <p>{item.beds || capacities.join(", ")} beds / room</p>
            )}
            {preview ? (
              <b className="text-blue-700">{item.price ? inr(+item.price) + " / bed" : "Rate unchanged"}</b>
            ) : (
              <label className="text-xs">
                New rent per bed (₹)
                <input
                  type="number"
                  min={0.01}
                  step="0.01"
                  className="rn-field mt-1"
                  max={10000000}
                  placeholder="Keep current rate"
                  value={item.price ?? ""}
                  onChange={(e) => change(new Map(draft).set(name, { ...item, price: e.target.value }))}
                />
              </label>
            )}
          </div>
        );
      })}
    </section>
  );
}
