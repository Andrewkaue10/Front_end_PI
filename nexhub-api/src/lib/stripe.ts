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

export function getStripeCheckoutReturnUrls() {
  const rawOrigin =
    process.env.APP_URL?.trim() ||
    process.env.FRONTEND_ORIGIN?.split(",")[0]?.trim() ||
    (process.env.NODE_ENV !== "production" ? "http://localhost:5173" : "");
  if (!rawOrigin) {
    throw new HttpError(503, "Configure APP_URL para o retorno do Checkout.");
  }

  let frontend: URL;
  try {
    frontend = new URL(rawOrigin);
  } catch {
    throw new HttpError(503, "APP_URL precisa ser uma URL válida.");
  }
  const localHttp =
    process.env.NODE_ENV !== "production" &&
    frontend.protocol === "http:" &&
    ["localhost", "127.0.0.1"].includes(frontend.hostname);
  if (
    (frontend.protocol !== "https:" && !localHttp) ||
    frontend.username ||
    frontend.password
  ) {
    throw new HttpError(503, "APP_URL precisa usar HTTPS.");
  }

  const success = new URL("/configuracoes", frontend.origin);
  success.searchParams.set("tab", "account");
  success.searchParams.set("checkout", "success");
  const cancel = new URL("/configuracoes", frontend.origin);
  cancel.searchParams.set("tab", "account");
  cancel.searchParams.set("checkout", "cancel");
  return { successUrl: success.toString(), cancelUrl: cancel.toString() };
}
