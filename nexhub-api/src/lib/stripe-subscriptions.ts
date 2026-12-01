import { z } from "zod";
import type Stripe from "stripe";
import { db } from "./db";
import { HttpError } from "./errors";
import { getStripePriceId } from "./stripe";

export async function syncStripeSubscription(
  stripe: Stripe,
  subscriptionId: string,
): Promise<void> {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId);
  const priceId = getStripePriceId();
  if (subscription.items.data.length === 0) {
    throw new HttpError(400, "A assinatura Stripe não contém itens.");
  }
  const matchingItem = subscription.items.data.find(
    (item) => item.price.id === priceId,
  );
  if (!matchingItem) {
    throw new HttpError(
      400,
      "A assinatura não corresponde ao preço configurado.",
    );
  }

  const existingSubscription = await db.subscription.findFirst({
    where: { providerSubscriptionId: subscription.id },
    select: { userId: true },
  });
  const parsedUserId = z
    .string()
    .uuid()
    .safeParse(existingSubscription?.userId ?? subscription.metadata.userId);
  if (!parsedUserId.success) {
    throw new HttpError(
      400,
      "A assinatura Stripe precisa conter um userId válido nos metadados.",
    );
  }

  const currentPeriodStart = Math.min(
    ...subscription.items.data.map((item) => item.current_period_start),
  );
  const currentPeriodEnd = Math.max(
    ...subscription.items.data.map((item) => item.current_period_end),
  );
  const planCode = subscription.metadata.planCode?.trim() || priceId;
  const data = {
    planCode,
    status: subscription.status,
    provider: "stripe",
    providerSubscriptionId: subscription.id,
    currentPeriodStart: new Date(currentPeriodStart * 1000),
    currentPeriodEnd: new Date(currentPeriodEnd * 1000),
    cancelAtPeriodEnd: subscription.cancel_at_period_end ?? false,
  };

  await db.subscription.upsert({
    where: { userId: parsedUserId.data },
    create: { userId: parsedUserId.data, ...data },
    update: data,
  });
}
