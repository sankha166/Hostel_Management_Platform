import { ChristmasArt } from "./Christmas";
import { Snowflake, ArrowRight, Building2, GraduationCap } from "lucide-react";
import { Link } from "react-router-dom";
import { useMe } from "@/lib/useMe";
import { AuthModalLink } from "./AuthModalLink";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";

const offers = {
  student: {
    audience: "Students",
    icon: GraduationCap,
    headline: "Book your first hostel for ",
    highlight: "₹1",
    period: " for the first month",
    details: "The ₹1 offer covers the first month’s rent on your first hostel booking. From month two, the regular monthly rent shown in your booking will be charged through AutoPay with your authorisation. Check the listing for any separate security deposit.",
  },
  owner: {
    audience: "Property owners",
    icon: Building2,
    headline: "List your first hostel at ",
    highlight: "50% off",
    period: " for the first year",
    details: "The discount applies to the hosting fee for your first hostel for 12 months. After that, the standard hosting fee applies. The discount does not change the rent you charge tenants.",
  },
};

export function LandingOffer({ audience, christmas }: { audience: keyof typeof offers; christmas: boolean }) {
  const { data } = useMe();
  const offer = offers[audience];
  const owner = audience === "owner";
  const festiveHost = christmas && owner;
  const background = christmas
    ? owner
      ? "from-[#83DBBE] via-[#E2FBEE] to-[#FFE4A9] dark:from-[#114838] dark:via-[#102B31] dark:to-[#493626]"
      : "from-[#90CBFF] via-[#E4F5FF] to-[#D6CEFF] dark:from-[#164572] dark:via-[#101C2E] dark:to-[#342B62]"
    : "via-white to-white dark:from-[#101C2E] dark:via-[#101C2E] dark:to-[#172A40] " +
      (owner ? "from-[#FFF3E6]" : "from-[#EAF4FF]");
  const audienceColor = festiveHost ? "text-emerald-800 dark:text-emerald-300"
    : owner ? "text-[#B65210] dark:text-orange-300" : "text-[#1765C0] dark:text-blue-300";
  const priceColor = owner && !christmas ? "text-[#CD5B10] dark:text-orange-300" : audienceColor;
  const register = owner && !data;
  const Action = register ? AuthModalLink : Link;
  const to = !owner ? "/explore" : register ? "/register?role=owner"
    : data?.profile.role === "owner" ? "/owner/properties/new" : "/#owner-benefits";

  return (
    <aside aria-label={offer.audience + " offer"} data-testid={audience + "-offer"}
      className={"mb-9 w-full overflow-hidden rounded-lg bg-gradient-to-r shadow-[0_2px_14px_rgba(23,65,110,0.08)] " + background}>
      <div className="relative mx-auto flex max-w-7xl flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:gap-6 sm:px-6 sm:py-2 lg:gap-10 lg:px-8">
        <OfferArt owner={owner} christmas={christmas} />
        <div className="grow pr-[23%] sm:py-4 sm:pr-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs font-semibold">
            {christmas && (
              <span className="w-full sm:w-auto">
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#BD2442] px-2 py-1 text-white">
                  <Snowflake size={14} aria-hidden="true" />Christmas special
                </span>
              </span>
            )}
            <span className={"inline-flex items-center gap-1.5 " + audienceColor}>
              <offer.icon size={16} aria-hidden="true" />For {christmas && owner ? "owners" : offer.audience.toLowerCase()}
            </span>
            <span className="inline-flex items-center gap-2 whitespace-nowrap text-[11px] font-medium text-ink-2">
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">·</span>Coming soon
            </span>
          </div>
          <h2 className="mt-2 text-balance text-xl font-semibold leading-tight tracking-tight text-ink lg:text-2xl xl:text-[26px]">
            {offer.headline}<span className={(christmas ? "text-[1.15em] font-extrabold " : "") + "whitespace-nowrap " + priceColor}>{offer.highlight}</span>{offer.period}
          </h2>
        </div>
        {christmas && <Ornaments owner={owner} />}
        <div className="flex shrink-0 flex-wrap items-center gap-4 sm:flex-col sm:gap-2">
          <Action to={to} className="group inline-flex items-center gap-1.5 rounded-lg bg-[#1765C0] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#12529C]">
            {!owner ? "Explore hostels" : to.startsWith("/#") ? "Learn more" : "List your hostel"}
            <ArrowRight size={14} className="motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" />
          </Action>
          <Dialog>
            <DialogTrigger className="text-xs text-ink-2 underline decoration-slate-300 underline-offset-4 hover:text-[#1765C0]">T&amp;C apply</DialogTrigger>
            <DialogContent className="rounded-lg sm:max-w-md">
              <DialogTitle>{owner ? "First hostel hosting offer" : "₹1 first-month offer"}</DialogTitle>
              <DialogDescription>{offer.details}</DialogDescription>
              <p className="rounded-lg bg-blue-500/10 p-3 text-sm">Coming soon. Current prices still apply. Opening this offer makes no changes to your payment settings.</p>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </aside>
  );
}

function OfferArt({ owner, christmas }: { owner: boolean; christmas: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 160 148" fill="none"
      className="pointer-events-none absolute right-2 top-4 w-[23%] max-w-32 sm:static sm:w-24 sm:shrink-0 lg:w-32">
      {christmas ? <ChristmasArt owner={owner} /> : <DefaultArt owner={owner} />}
    </svg>
  );
}

function DefaultArt({ owner }: { owner: boolean }) {
  return (
    <>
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
    </>
  );
}

function Ornaments({ owner }: { owner: boolean }) {
  const colors = owner ? ["#07836A", "#D0314D", "#F5A524"] : ["#286BD7", "#D0314D", "#7155CA"];
  return (
    <svg aria-hidden="true" viewBox="0 0 126 118" className="pointer-events-none -mt-2 hidden w-32 shrink-0 self-start xl:block">
      {colors.map((color, i) => (
        <g key={color} transform={`translate(${22 + i * 41} ${[53, 86, 42][i]})`}>
          <path stroke="#B68438" d="M0-90v72" />
          <rect x="-5" y="-21" width="10" height="8" rx="2" fill="#E3A13A" />
          <circle r="17" fill={color} />
          <path d="M-14 9Q3 16 13-10A17 17 0 0 1-14 9" fill="#172554" opacity=".15" />
          <path d="M-11-6q2-4 6-5" stroke="white" strokeLinecap="round" strokeWidth="3" opacity=".7" />
          <Snowflake x="-9" y="-9" size={18} color="white" />
        </g>
      ))}
    </svg>
  );
}
