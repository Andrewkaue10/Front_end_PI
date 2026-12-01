import Stripe from "stripe";
import { HttpError } from "./errors";

export function getStripeClient(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) {
    throw new HttpError(503, "Stripe Sandbox não está configurado.");
  }
  if (!secretKey.startsWith("sk_test_")) {
    throw new HttpError(503, "A API aceita somente chaves Stripe de Sandbox.");
  }
  return new Stripe(secretKey);
}

export function getStripeWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !secret.startsWith("whsec_")) {
    throw new HttpError(503, "Configure o segredo do webhook Stripe.");
  }
  return secret;
}

export function getStripePriceId(): string {
  const priceId = process.env.STRIPE_PRICE_ID?.trim();
  if (!priceId || !priceId.startsWith("price_")) {
    throw new HttpError(503, "Configure o ID do preço Stripe.");
  }
  return priceId;
}
