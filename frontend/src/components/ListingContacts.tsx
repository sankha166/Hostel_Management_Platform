import { Phone } from "lucide-react";
import type { PropertyCard } from "@/lib/types";
import { PHONE_RE } from "@/lib/india";

function contactNumber(raw?: string) {
  const value = raw?.trim();
  if (!value || !PHONE_RE.test(value)) return null;
  const mobile = value.replace(/[^0-9]/g, "").slice(-10);
  return { digits: "91" + mobile, label: "+91 " + mobile.slice(0, 5) + " " + mobile.slice(5) };
}

export function ListingContacts({ property }: { property: Pick<PropertyCard, "name" | "contact_phone" | "contact_whatsapp"> }) {
  const phone = contactNumber(property.contact_phone);
  const whatsapp = contactNumber(property.contact_whatsapp);
  if (!phone && !whatsapp) return null;
  const style = "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold tabular-nums transition-colors";
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2" data-testid="property-contact">
      {phone && (
        <a href={"tel:+" + phone.digits} aria-label={"Call " + property.name + " at " + phone.label}
          className={style + " bg-blue-50 !text-blue-800 hover:bg-blue-100"}>
          <Phone size={14} aria-hidden />{phone.label}
        </a>
      )}
      {whatsapp && (
        <a href={"https://wa.me/" + whatsapp.digits} target="_blank" rel="noopener noreferrer"
          aria-label={"WhatsApp " + property.name + " at " + whatsapp.label}
          className={style + " bg-emerald-50 !text-emerald-800 hover:bg-emerald-100"}>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" aria-hidden="true">
            <path d="M3.7 17.5a10 10 0 1 1 3.4 3L2 22l1.7-4.5Z" fill="#098754" />
            <path d="M8 6.6c-.45 0-1.65 1.2-1.65 2.57 0 2.84 4.4 8.21 8.65 8.21 1.28 0 2.55-.97 2.7-2.08l.06-.8-3.17-1.48-1.39 1.5a8 8 0 0 1-3.79-3.57l1.12-1.52-1.2-2.83H8Z" fill="white" />
          </svg>{whatsapp.label}
        </a>
      )}
    </div>
  );
}
