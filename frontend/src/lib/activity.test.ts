import { describe, expect, it } from "vitest";
import { activityWindow, periodTotal, type DailyActivity } from "./activity";

const days: DailyActivity[] = Array.from({ length: 270 }, (_, i) => ({
  date: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
  rent: i * 100,
  deposits: 25,
  bills: 5,
  payments: 3,
  reports: 1,
  bookings: 2,
  checkins: 0,
}));

describe("Activity timeline", () => {
  it.each([7, 30, 90])("compares two complete %i day periods at the oldest date and live", (length) => {
    for (const end of [179, 269]) {
      const { current, previous, chart } = activityWindow(days, end, length, "collected");
      expect(previous).toEqual(days.slice(end - 2 * length + 1, end - length + 1));
      expect(current).toEqual(days.slice(end - length + 1, end + 1));
      expect(chart[0].daily).toBe((end - length + 1) * 100 + 30);
      expect(chart[length - 1]).toEqual({
        date: days[end].date,
        priorDate: days[end - length].date,
        daily: end * 100 + 30,
        current: periodTotal(current, "collected"),
        previous: periodTotal(previous, "collected"),
      });
    }
  });
  it("counts reports separately and excludes later events when rewound", () => {
    const rows = [...days.slice(0, -1), { ...days[269], reports: 8 }];
    expect(activityWindow(rows, 268, 7, "reports").chart.at(-1)?.current).toBe(7);
    expect(activityWindow(rows, 269, 7, "reports").chart.at(-1)?.current).toBe(14);
  });
});
