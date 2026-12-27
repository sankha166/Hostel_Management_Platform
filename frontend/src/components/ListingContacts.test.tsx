import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ListingContacts } from "./ListingContacts";

describe("Public hostel contacts", () => {
  it("uses separate numbers and normalizes Indian mobile links", () => {
    const html = renderToStaticMarkup(<ListingContacts property={{
      name: "Oak House", contact_phone: "90000-22222", contact_whatsapp: "+91 90000 11111",
    }} />);
    expect(html).toContain('href="tel:+919000022222"');
    expect(html).toContain('href="https://wa.me/919000011111"');
    expect(html).toContain("WhatsApp Oak House");
  });

  it("keeps WhatsApp hidden unless explicitly supplied", () => {
    const html = renderToStaticMarkup(<ListingContacts property={{
      name: "Oak House", contact_phone: "9000022222",
    }} />);
    expect(html).toContain("tel:");
    expect(html).not.toContain("wa.me");
  });

  it("omits missing and invalid contacts", () => {
    const html = renderToStaticMarkup(<ListingContacts property={{
      name: "Oak House", contact_whatsapp: "invalid",
    }} />);
    expect(html).toBe("");
  });
});
