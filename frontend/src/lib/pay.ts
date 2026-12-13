import { apiPost } from "@/lib/api";
import type { CheckoutOut } from "@/lib/types";

/** Starts a Stripe test-mode checkout (redirect), or settles instantly in demo mode. */
export async function startCheckout(body: { payment_id?: string; wallet_package?: string }): Promise<"redirected" | "paid"> {
  const res = await apiPost<CheckoutOut>(body.wallet_package ? "/wallet/topup" : "/payments/checkout",
    body.wallet_package ? { package: body.wallet_package, origin_url: window.location.origin } : { ...body, origin_url: window.location.origin });
  if (res.demo || !res.checkout_url) {
    await apiPost("/payments/demo-complete", { session_id: res.session_id });
    return "paid";
  }
  window.location.href = res.checkout_url;
  return "redirected";
}
