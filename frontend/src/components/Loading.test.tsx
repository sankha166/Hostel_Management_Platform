import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Loading, LoadingPage, Spinner } from "./Loading";

describe("Loading indicators", () => {
  it("keeps an accessible status when the compact label is hidden visually", () => {
    const html = renderToStaticMarkup(<Loading label="Checking account" compact />);
    expect(html).toContain('role="status"');
    expect(html).toContain('class="sr-only">Checking account…');
    expect(html).toContain('aria-hidden="true"');
  });

  it("identifies the platform and the current task on a full screen", () => {
    const html = renderToStaticMarkup(<LoadingPage label="Opening your account" />);
    expect(html).toContain("Residential");
    expect(html).toContain("Nexus");
    expect(html).toContain("Opening your account…");
    expect(html.match(/role="status"/g)).toHaveLength(1);
  });

  it("lets the surrounding button provide the label for an inline spinner", () => {
    const html = renderToStaticMarkup(<button><Spinner inverse />Saving</button>);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('role="status"');
    expect(html).toContain("Saving");
  });
});
