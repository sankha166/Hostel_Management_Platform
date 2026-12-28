import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { stayDestination, stayCounts, UnreadBadge } from "./NotificationBell";
import { ProfilePhoto } from "./ProfilePhoto";

describe("My Stay notifications", () => {
  it("matches only exact stay routes and supported tab names", () => {
    expect(stayDestination("/student/stay?payment=a&tab=rent")).toBe("rent");
    expect(stayDestination("/student/stay?tab=agreement#pdf")).toBe("agreement");
    expect(stayDestination("/student/stay")).toBe("overview");
    expect(stayDestination("/student/stay?tab=invalid")).toBe("overview");
    expect(stayDestination("/student/stays?tab=rent")).toBeUndefined();
    expect(stayDestination("/owner/properties/x?tab=bills")).toBeUndefined();
  });
  it("ignores unrelated and read alerts and uses counts beyond the bell page", () => {
    const entries = ["rent", "rent", "bills", "report", "rent"];
    const items = entries.map((tab, i) => ({
      id: String(i),
      read: i === 4,
      title: "",
      body: "",
      user_id: "student",
      link: "/student/stay?tab=" + tab,
      tone: "info" as const,
      created_at: null,
    }));
    expect(stayCounts({ items, unread: 4 })).toEqual({ rent: 2, bills: 1, report: 1 });
    expect(stayCounts({ items, unread: 42, stay_counts: { rent: 40, bills: 2 } })).toEqual({ rent: 40, bills: 2 });
  });
  it("keeps exact counts accessible and hides zero", () => {
    expect(renderToStaticMarkup(<UnreadBadge count={0} />)).toBe("");
    const markup = renderToStaticMarkup(<UnreadBadge count={104} label="Rent" />);
    expect(markup).toContain("99+");
    expect(markup).toContain("104 unread");
  });
});

it("uses a cropped photo or a neutral person icon", () => {
  const html = renderToStaticMarkup(<ProfilePhoto src="/api/avatars/test" />);
  expect(html).toContain("object-cover");
  expect(html).toContain("/api/avatars/test");
  expect(renderToStaticMarkup(<ProfilePhoto />)).toContain("<svg");
});
