import { ArrowRight, Building2, GraduationCap } from "lucide-react";
import { Link } from "react-router-dom";
import { useMe } from "@/lib/useMe";
import { AuthModalLink } from "./AuthModalLink";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";

const offers = {
  student: {
    audience: "Students",
    icon: GraduationCap,
    headline: "First month for ",
    highlight: "₹1",
    renewal: "Book your first hostel for ₹1. Regular rent starts in month two via authorised AutoPay.",
    details: "The ₹1 offer covers the first month’s rent on your first hostel booking. You’ll need to authorise AutoPay for subsequent months at the rent shown in your booking. Check the listing for any separate security deposit.",
  },
  owner: {
    audience: "Property owners",
    icon: Building2,
    headline: "First year at ",
    highlight: "50% off",
    renewal: "Save on hosting fees for your first hostel. Standard fees apply from year two.",
    details: "The discount applies to the hosting fee for your first hostel for 12 months. After that, the standard hosting fee applies. The discount does not change the rent you charge tenants.",
  },
};

export function LandingOffer({ audience }: { audience: keyof typeof offers }) {
  const { data } = useMe();
  const offer = offers[audience];
  const owner = audience === "owner";
  const register = owner && !data;
  const Action = register ? AuthModalLink : Link;
  const to = !owner ? "/explore" : register ? "/register?role=owner"
    : data?.profile.role === "owner" ? "/owner/properties/new" : "/#owner-benefits";

  return (
    <aside aria-label={offer.audience + " offer"} data-testid={audience + "-offer"}
      className={"relative isolate flex flex-col overflow-hidden rounded-lg bg-gradient-to-r from-white via-white p-5 shadow-[0_2px_14px_rgba(23,65,110,0.08)] sm:p-6 dark:from-[#101C2E] dark:via-[#101C2E] dark:to-[#172A40] " +
        (owner ? "to-[#FFF3E6]" : "to-[#EAF4FF]")}>
      <OfferArt owner={owner} />
      <div className="flex items-center gap-2 text-xs font-semibold">
        <span className={"inline-flex items-center gap-1.5 " + (owner ? "text-[#B65210] dark:text-orange-300" : "text-[#1765C0] dark:text-blue-300")}>
          <offer.icon size={16} aria-hidden="true" />For {offer.audience.toLowerCase()}
        </span>
        <span className="text-slate-300" aria-hidden="true">·</span>
        <span className="text-[11px] font-medium text-ink-2">Coming soon</span>
      </div>
      <div className="mt-2 grow pr-[22%] sm:pr-[29%] md:pr-[20%] lg:pr-[28%]">
        <h2 className="text-xl font-semibold leading-tight tracking-tight text-ink lg:text-2xl">
          {offer.headline}<span className={"whitespace-nowrap " + (owner ? "text-[#CD5B10] dark:text-orange-300" : "text-[#1765C0] dark:text-blue-300")}>{offer.highlight}</span>
        </h2>
        <p className="mt-1.5 max-w-[340px] text-[13px] leading-5 text-ink-2">{offer.renewal}</p>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
          <Action to={to} className="group inline-flex items-center gap-1.5 rounded-lg bg-[#1765C0] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#12529C]">
            {!owner ? "Explore hostels" : to.startsWith("/#") ? "Learn more" : "List your hostel"}
            <ArrowRight size={14} className="motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
          </Action>
          <Dialog>
            <DialogTrigger className="text-xs text-ink-2 underline decoration-slate-300 underline-offset-4 hover:text-[#1765C0]">Terms apply</DialogTrigger>
            <DialogContent className="rounded-lg sm:max-w-md">
              <DialogTitle>{owner ? "First hostel hosting offer" : "₹1 first-month offer"}</DialogTitle>
              <DialogDescription>{offer.details}</DialogDescription>
              <p className="rounded-lg bg-blue-500/10 p-3 text-sm">Coming soon. Current prices still apply. Opening this offer makes no changes to your payment settings.</p>
            </DialogContent>
          </Dialog>
      </div>
    </aside>
  );
}

function OfferArt({ owner }: { owner: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 160 148" fill="none"
      className="pointer-events-none absolute right-1 top-1/2 -z-10 w-[24%] max-w-40 -translate-y-1/2 sm:right-3 sm:w-[28%] md:right-1 md:w-[22%] lg:right-3 lg:w-[28%]">
      <circle cx="82" cy="76" r="63" fill={owner ? "#FFE5C9" : "#D7EAFE"} />
      <ellipse cx="82" cy="132" rx="70" ry="6" fill="#285889" opacity=".12" />
      {owner ? (
        <>
          <circle cx="121" cy="36" r="17" fill="#FFB462" />
          <path fill="#8CB5DC" d="M85 62h48v68H85z" />
          <path fill="#FFF9F1" d="M74 58h48v72H74z" />
          <path fill="#F4A15E" d="M54 29h41v101H54z" />
          <path fill="white" d="M31 29h47v101H31z" />
          <path stroke="#244D79" strokeWidth="5" strokeLinejoin="round" d="M27 29h71m-2 29h30" />
          <path fill="#588CC0" d="M40 17h24v10H40z" />
          {[40,62,84].map(y => <g key={y}>
            <path fill="#73A9DA" d={`M40 ${y}h11v13H40zm19 0h10v13H59z`} />
            <path stroke="#2E6297" strokeWidth="2" d={`M38 ${y+13}h33`} />
          </g>)}
          {[70,91,112].map(y => <path key={y} fill="#456F9F" d={`M102 ${y}h13v11h-13z`} />)}
          <path fill="#224E80" d="M43 108h23v22H43z" />
          <path stroke="#B8DBF8" strokeWidth="2" d="M54 109v21" />
          <path fill="#FFAE5B" d="M35 104h39l4 7H31z" />
          {[20,138].map(x => <g key={x}><ellipse cx={x} cy="106" rx="11" ry="18" fill="#5DA59B" /><path stroke="#235774" strokeWidth="3" d={`M${x} 103v27`} /></g>)}
          <path stroke="#224E80" strokeWidth="3" strokeLinecap="round" d="M10 131h141" />
        </>
      ) : (
        <>
          {["#225689","#F29948","#4283CB"].map((color,i) => (
            <g key={color} transform={`translate(${i===1?33:23} ${111-18*i})`}>
              <rect width="107" height="19" rx="6" fill={color} />
              <path fill="white" d="M26 4h81q-4 5 0 11H26a5.5 5.5 0 0 1 0-11" />
              <path stroke="#C9DCEA" d="M30 10h72" />
              <path stroke="#FFF" strokeOpacity=".7" strokeWidth="2" d="M9 4v11m5-11v11" />
            </g>
          ))}
          <path fill="#FFA142" d="M86 80h11v22l-5.5-5-5.5 5z" />
          <path fill="#16447C" d="M42 41h75v23q-38 19-75 0z" />
          <path fill="#266BB5" d="M15 39 79 14l66 25-66 24z" />
          <path fill="#4888CE" d="m15 39 64-25 66 25H15" />
          <path stroke="#F9AF52" strokeWidth="3" strokeLinecap="round" d="m79 38 53 9v21" />
          <circle cx="79" cy="38" r="4" fill="#FFD492" />
          <path fill="#ED8C38" d="M128 65h8l3 15h-14z" />
        </>
      )}
    </svg>
  );
}
