import express, { Router } from "express";
import type Stripe from "stripe";

interface StripeWebhookDependencies {
  getStripe: () => Stripe;
  getWebhookSecret: () => string;
  syncSubscription: (stripe: Stripe, subscriptionId: string) => Promise<void>;
}

const subscriptionEvents = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
]);

export function createStripeWebhookRouter(
  dependencies: StripeWebhookDependencies,
): Router {
  const router = Router();

  router.post(
    "/",
    express.raw({ type: "application/json", limit: "1mb" }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body)) {
        res
          .status(400)
          .json({ error: "O corpo original do webhook é obrigatório." });
        return;
      }

      const signature = req.header("stripe-signature");
      if (!signature) {
        res.status(400).json({ error: "Assinatura Stripe ausente." });
        return;
      }

      const stripe = dependencies.getStripe();
      const webhookSecret = dependencies.getWebhookSecret();
      let event: Stripe.Event;
      try {
        event = stripe.webhooks.constructEvent(
          req.body,
          signature,
          webhookSecret,
        );
      } catch {
        res
          .status(400)
          .json({ error: "Assinatura ou payload Stripe inválido." });
        return;
      }

      if (event.livemode) {
        res
          .status(400)
          .json({ error: "A API aceita somente eventos do Sandbox." });
        return;
      }

      if (subscriptionEvents.has(event.type)) {
        const subscription = event.data.object as Stripe.Subscription;
        await dependencies.syncSubscription(stripe, subscription.id);
      }

      res.json({ received: true });
    },
  );

  return router;
}
