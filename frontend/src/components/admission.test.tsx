import { describe, it, expect } from "vitest";
import { stayLength } from "@/lib/format";
import { groupsOf } from "./CategoryRates";
import type { Room } from "@/lib/types";

describe("Stay length", () => {
  const duration = (check_in: string, end: string) => stayLength({ check_in, status: "active" }, end);
  it("uses calendar anniversaries and handles leap days", () => {
    expect(duration("2024-02-29", "2025-02-28")).toBe("1 year");
    expect(duration("2024-01-31", "2024-03-02")).toBe("1 month 2 days");
    expect(duration("2025-01-01", "2026-03-02")).toBe("1 year 2 months 1 day");
  });
  it("stops at checkout and labels upcoming stays", () => {
    expect(duration("2026-01-02", "2026-01-01")).toBe("Upcoming");
    expect(duration("2025-12-15", "2025-12-15")).toBe("0 days");
    expect(
      stayLength(
        { check_in: "2024-05-01", status: "checked_out", expected_check_out: "2024-05-11" },
        "2026-12-01",
      ),
    ).toBe("10 days");
  });
});
it("groups price variants without combining custom room types", () => {
  const rooms = ["Suite", "Suite", "Dorm"].map(
    (label, i) =>
      ({ label, id: String(i), room_type: "custom", beds_total: 4, rent_amount: 3000 + i }) as Room,
  );
  const result = groupsOf(rooms);
  expect(result).toHaveLength(2);
  expect(result[0].original).toEqual({ "0": [3000, 4], "1": [3001, 4] });
});
