import { Router } from "express";
import { z } from "zod";
import { db } from "../lib/db";
import { HttpError } from "../lib/errors";
import { hasProAccess } from "../lib/entitlements";
import { syncStripeSubscription } from "../lib/stripe-subscriptions";
import {
  getStripeCheckoutReturnUrls,
  getStripeClient,
  getStripePriceId,
} from "../lib/stripe";
import {
  buildStripeCheckoutParams,
  getConfirmedCheckoutSubscriptionId,
} from "../lib/stripe-checkout";

export const billing = Router();

const checkoutBlockedStatuses = new Set([
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "incomplete",
  "paused",
]);

billing.get("/subscription", async (req, res) => {
  const userId = req.user?.userId;
  if (!userId) throw new HttpError(401, "Entre para continuar.");

  const subscription = await db.subscription.findUnique({
    where: { userId },
    select: {
      planCode: true,
      status: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      cancelAtPeriodEnd: true,
    },
  });
  res.json({
    subscription,
    isPro: hasProAccess(subscription, process.env.STRIPE_PRICE_ID?.trim()),
  });
});

billing.post("/checkout", async (req, res) => {
  const userId = req.user?.userId;
  if (!userId) throw new HttpError(401, "Entre para continuar.");

  const existing = await db.subscription.findUnique({
    where: { userId },
    select: { status: true },
  });
  if (existing && checkoutBlockedStatuses.has(existing.status.toLowerCase())) {
    throw new HttpError(
      409,
      "Sua conta já possui uma assinatura em andamento.",
    );
  }

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true },
  });
  if (!user) throw new HttpError(404, "Conta indisponível.");

  const stripe = getStripeClient();
  const session = await stripe.checkout.sessions.create(
    buildStripeCheckoutParams(
      user,
      getStripePriceId(),
      getStripeCheckoutReturnUrls(),
    ),
  );
  if (!session.url) {
    throw new HttpError(502, "Stripe não retornou o endereço do Checkout.");
  }
  res.status(201).json({ url: session.url });
});

billing.post("/checkout/confirm", async (req, res) => {
  const userId = req.user?.userId;
  if (!userId) throw new HttpError(401, "Entre para continuar.");

  const { sessionId } = z
    .object({ sessionId: z.string().min(1).max(255) })
    .parse(req.body);
  const stripe = getStripeClient();
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const subscriptionId = getConfirmedCheckoutSubscriptionId(session, userId);

  await syncStripeSubscription(stripe, subscriptionId);
  res.json({ confirmed: true });
});
