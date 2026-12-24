import { ArrowRight, Building2, GraduationCap } from "lucide-react";
import { Link } from "react-router-dom";
import { useMe } from "@/lib/useMe";
import { AuthModalLink } from "./AuthModalLink";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "./ui/dialog";

const offers = {
  student: {
    audience: "Students",
    icon: GraduationCap,
    image: "/auth-signup-student.png",
    headline: "Your first hostel · ",
    highlight: "₹1",
    suffix: " for the first month",
    renewal: "From month two, AutoPay charges the regular monthly rent with your authorisation.",
    details: "The ₹1 offer covers the first month’s rent on your first hostel booking. You’ll need to authorise AutoPay for subsequent months at the rent shown in your booking. Check the listing for any separate security deposit.",
  },
  owner: {
    audience: "Property owners",
    icon: Building2,
    image: "/hero-bg.png",
    headline: "List your first hostel at ",
    highlight: "50% off",
    suffix: "",
    renewal: "Save on your hosting fee for the first year. Standard pricing applies from year two.",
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
      className="relative isolate overflow-hidden rounded-lg bg-[#092951] text-white shadow-sm">
      <div aria-hidden="true" className="absolute inset-y-0 left-0 -z-10 w-full overflow-hidden sm:w-[36%]">
        <img src={offer.image} alt="" onError={e => { e.currentTarget.hidden = true; }} loading="lazy" decoding="async"
          className="h-full w-full object-cover object-center" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#092951]/95 to-[#092951]/75 sm:from-[#092951]/5 sm:via-[#092951]/35 sm:to-[#092951]" />
      </div>
      <div className="flex flex-col gap-4 px-5 py-5 sm:ml-[29%] sm:px-6 md:flex-row md:items-center md:justify-between lg:pr-10">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-blue-100">
            <offer.icon size={16} aria-hidden="true" />{offer.audience}
            <span className="h-1 w-1 rounded-full bg-orange-300" />Coming soon
          </div>
          <h2 className="mt-1.5 text-balance text-xl font-semibold leading-tight tracking-tight lg:text-2xl">
            {offer.headline}<span className="whitespace-nowrap text-[#FFBB71]">{offer.highlight}</span>{offer.suffix}
          </h2>
          <p className="mt-1.5 max-w-xl text-[13px] leading-5 text-blue-50">{offer.renewal}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3 md:flex-col md:gap-2">
          <Action to={to} className="group inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-[#12529C] transition-colors hover:bg-blue-50">
            {!owner ? "Explore hostels" : to.startsWith("/#") ? "Learn more" : "List your hostel"}
            <ArrowRight size={15} className="motion-safe:transition-transform group-hover:translate-x-0.5" />
          </Action>
          <Dialog>
            <DialogTrigger className="text-xs text-blue-100 underline underline-offset-4 hover:text-white">Terms apply</DialogTrigger>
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
