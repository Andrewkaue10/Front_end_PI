import type Stripe from "stripe";

interface CheckoutUser {
  id: string;
  email: string;
}

interface CheckoutReturnUrls {
  successUrl: string;
  cancelUrl: string;
}

export function buildStripeCheckoutParams(
  user: CheckoutUser,
  priceId: string,
  returnUrls: CheckoutReturnUrls,
): Stripe.Checkout.SessionCreateParams {
  return {
    mode: "subscription",
    line_items: [{ price: priceId, quantity: 1 }],
    customer_email: user.email,
    client_reference_id: user.id,
    success_url: returnUrls.successUrl,
    cancel_url: returnUrls.cancelUrl,
    metadata: { userId: user.id },
    subscription_data: {
      metadata: { userId: user.id, planCode: priceId },
    },
  };
}
