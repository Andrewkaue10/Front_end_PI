import type Stripe from "stripe";
import { HttpError } from "./errors";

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

type CheckoutSessionConfirmation = Pick<
  Stripe.Checkout.Session,
  | "client_reference_id"
  | "livemode"
  | "mode"
  | "payment_status"
  | "status"
  | "subscription"
>;

export function getConfirmedCheckoutSubscriptionId(
  session: CheckoutSessionConfirmation,
  userId: string,
): string {
  if (session.livemode) {
    throw new HttpError(400, "A API aceita somente sessões do Sandbox.");
  }
  if (
    session.mode !== "subscription" ||
    session.client_reference_id !== userId
  ) {
    throw new HttpError(404, "Checkout não encontrado para esta conta.");
  }
  if (session.status !== "complete") {
    throw new HttpError(409, "O Checkout ainda não foi concluído.");
  }
  if (!["paid", "no_payment_required"].includes(session.payment_status)) {
    throw new HttpError(409, "O pagamento ainda está sendo processado.");
  }

  const subscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id;
  if (!subscriptionId) {
    throw new HttpError(409, "A assinatura não foi encontrada no Checkout.");
  }
  return subscriptionId;
}
