import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Loading, LoadingPage } from "./Loading";

describe("Loading states", () => {
  it("reserves the spinning brand mark for full screen loading", () => {
    const html = renderToStaticMarkup(<LoadingPage label="Opening your account" />);
    expect(html).toContain("Residential");
    expect(html).toContain("Nexus");
    expect(html).toContain("Opening your account…");
    expect(html.match(/rn-spinner/g)).toHaveLength(1);
    expect(html.match(/role="status"/g)).toHaveLength(1);
  });

  for (const layout of [
    "dashboard",
    "payments",
    "properties",
    "inbox",
    "thread",
    "profile",
    "receipt",
    "button",
    "portfolio",
    "categories",
    "cooks",
    "menu",
    "stay",
    "wallet",
    "activity",
    "map",
    "ledger",
    "matches",
    "quiz",
    "metrics",
    "explore",
    "property",
    "fields",
    "rows",
    "row",
    "messages",
    "document",
  ] as const) {
    it(`announces ${layout} once while the page uses non-interactive placeholders`, () => {
      const html = renderToStaticMarkup(<Loading label="Loading content" layout={layout} />);
      expect(html.match(/role="status"/g)).toHaveLength(1);
      expect(html).toContain('class="sr-only">Loading content…');
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain("rn-placeholder");
      expect(html).not.toMatch(/rn-spinner|<button|<input|<a |tabindex/i);
    });
  }
});
