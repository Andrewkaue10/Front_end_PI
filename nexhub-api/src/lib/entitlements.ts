interface SubscriptionEntitlement {
  planCode: string;
  status: string;
}

export function hasProAccess(
  subscription: SubscriptionEntitlement | null,
  proPriceId: string | undefined,
): boolean {
  return Boolean(
    subscription &&
      proPriceId &&
      subscription.planCode === proPriceId &&
      ["active", "trialing"].includes(subscription.status.toLowerCase()),
  );
}
