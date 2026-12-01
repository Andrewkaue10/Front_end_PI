import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import Stripe from "stripe";
import { calculateMatch } from "../src/domain/matchmaking";
import {
  buildStripeCheckoutParams,
  getConfirmedCheckoutSubscriptionId,
} from "../src/lib/stripe-checkout";
import { hasProAccess } from "../src/lib/entitlements";
import { createStripeWebhookRouter } from "../src/routes/stripe-webhook";
import {
  registerSchema,
  password,
  optionalUrl,
  profileEdit,
} from "../src/domain/validation";

function signStripeEvent(
  stripe: Stripe,
  secret: string,
  type: string,
  object: Record<string, unknown>,
  livemode = false,
) {
  const payload = JSON.stringify({
    id: "evt_test",
    object: "event",
    api_version: "2025-03-31.basil",
    created: Math.floor(Date.now() / 1000),
    data: { object },
    livemode,
    pending_webhooks: 1,
    request: { id: null, idempotency_key: null },
    type,
  });
  return {
    payload,
    signature: stripe.webhooks.generateTestHeaderString({ payload, secret }),
  };
}

const startup = {
  sectors: ["IA"],
  stage: "MVP",
  needs: ["INVESTMENT", "Tecnologia"],
  fundingMin: 0,
  fundingMax: 500000,
  ask: 100000,
};
const investor = {
  interests: ["IA"],
  stages: ["MVP"],
  specialties: [],
  availability: null,
  ticketMin: 50000,
  ticketMax: 200000,
  role: "INVESTOR",
};
test("match alto explica segmento, estágio, finalidade e aporte", () => {
  const m = calculateMatch(startup, investor);
  assert.equal(m.score, 100);
  assert.equal(m.reasons.length, 4);
});
test("trocar segmento e estágio reduz classificação", () => {
  assert.equal(
    calculateMatch(startup, {
      ...investor,
      interests: ["Fintech"],
      stages: ["Escala"],
    }).score,
    35,
  );
});
test("mentor sem ticket financeiro é compatível por especialidade", () => {
  assert.equal(
    calculateMatch(startup, {
      ...investor,
      role: "MENTOR",
      specialties: ["Tecnologia"],
      availability: 8,
      ticketMin: null,
      ticketMax: null,
    }).score,
    100,
  );
});
test("mentor não recebe pontos para startup que só busca aporte", () => {
  assert.equal(
    calculateMatch(
      { ...startup, needs: ["INVESTMENT"] },
      { ...investor, role: "MENTOR" },
    ).score,
    0,
  );
});
test("ticket mínimo maior que captação não recebe pontos financeiros", () => {
  assert.equal(
    calculateMatch(startup, { ...investor, ticketMin: 200000 }).score,
    75,
  );
});
test("cadastro não pode promover usuário a administrador", () => {
  const parsed = registerSchema.safeParse({
    role: "ADMIN",
    nome: "Admin",
    email: "a@example.com",
    senha: "Senha12345",
    confirmarSenha: "Senha12345",
    telefone: "81999999999",
    termos: true,
    setores: ["IA"],
  });
  assert.equal(parsed.success, false);
});
test("cadastro exige apresentação revisável para startup e investidor", () => {
  const base = {
    nome: "Pessoa Teste",
    email: "pessoa@example.com",
    senha: "Senha12345",
    confirmarSenha: "Senha12345",
    telefone: "81999999999",
    termos: true,
    setores: ["SaaS"],
  };
  const startup = {
    ...base,
    role: "STARTUP",
    startup: "Startup teste",
    estagio: "MVP",
    captacao: "Até R$500k",
    description:
      "Apresentação com contexto suficiente para a equipe analisar o negócio.",
  };
  const investor = {
    ...base,
    role: "INVESTOR",
    tipo: "Anjo",
    ticket: "Até R$50k",
    bio: "Apresentação com experiência profissional e foco de investimento.",
  };
  assert.equal(registerSchema.safeParse(startup).success, true);
  assert.equal(registerSchema.safeParse(investor).success, true);
  assert.equal(
    registerSchema.safeParse({ ...startup, description: "Curto" }).success,
    false,
  );
  assert.equal(
    registerSchema.safeParse({ ...investor, bio: undefined }).success,
    false,
  );
});
test("senha bcrypt respeita limite em bytes também em UTF-8", () => {
  assert.equal(password.safeParse("á".repeat(40)).success, false);
});
test("URL inválida é rejeitada sem lançar erro interno", () => {
  assert.equal(optionalUrl.safeParse("link-invalido").success, false);
});
test("edição valida os campos persistidos de startup e investidor", () => {
  assert.equal(
    profileEdit.safeParse({
      sectors: ["IA"],
      stage: "MVP",
      fundingRange: "Até R$500k",
      ask: 150000,
      growth: "30% ao mês",
      valuation: 1200000,
      interests: ["Fintech"],
      ticketRange: "R$50k - 200k",
      specialties: ["Tecnologia"],
      availability: 8,
    }).success,
    true,
  );
  assert.equal(profileEdit.safeParse({ sectors: ["inválido"] }).success, false);
});
test("webhook Stripe rejeita requisição sem assinatura válida", async () => {
  const stripe = new Stripe("sk_test_webhook_unit");
  const app = express();
  app.use(
    "/api/webhooks/stripe",
    createStripeWebhookRouter({
      getStripe: () => stripe,
      getWebhookSecret: () => "whsec_webhook_unit",
      syncSubscription: async () => {},
    }),
  );

  const response = await request(app)
    .post("/api/webhooks/stripe")
    .type("application/json")
    .send('{"id":"evt_invalid","type":"customer.updated"}');

  assert.equal(response.status, 400);
});
test("webhook Stripe confirma evento Sandbox assinado e ignora tipo não tratado", async () => {
  const stripe = new Stripe("sk_test_webhook_unit");
  const secret = "whsec_webhook_unit";
  const app = express();
  let syncCalls = 0;
  app.use(
    "/api/webhooks/stripe",
    createStripeWebhookRouter({
      getStripe: () => stripe,
      getWebhookSecret: () => secret,
      syncSubscription: async () => {
        syncCalls += 1;
      },
    }),
  );
  const { payload, signature } = signStripeEvent(
    stripe,
    secret,
    "customer.updated",
    {},
  );

  const response = await request(app)
    .post("/api/webhooks/stripe")
    .set("stripe-signature", signature)
    .type("application/json")
    .send(payload);

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { received: true });
  assert.equal(syncCalls, 0);
});
test("webhook Stripe recusa eventos Live mesmo com assinatura válida", async () => {
  const stripe = new Stripe("sk_test_webhook_unit");
  const secret = "whsec_webhook_unit";
  const app = express();
  app.use(
    "/api/webhooks/stripe",
    createStripeWebhookRouter({
      getStripe: () => stripe,
      getWebhookSecret: () => secret,
      syncSubscription: async () => {},
    }),
  );
  const { payload, signature } = signStripeEvent(
    stripe,
    secret,
    "customer.updated",
    {},
    true,
  );

  const response = await request(app)
    .post("/api/webhooks/stripe")
    .set("stripe-signature", signature)
    .type("application/json")
    .send(payload);

  assert.equal(response.status, 400);
});
test("webhook Stripe encaminha atualizações de assinatura ao sincronizador", async () => {
  const stripe = new Stripe("sk_test_webhook_unit");
  const secret = "whsec_webhook_unit";
  const subscriptionIds: string[] = [];
  const app = express();
  app.use(
    "/api/webhooks/stripe",
    createStripeWebhookRouter({
      getStripe: () => stripe,
      getWebhookSecret: () => secret,
      syncSubscription: async (_stripe, subscriptionId) => {
        subscriptionIds.push(subscriptionId);
      },
    }),
  );
  const { payload, signature } = signStripeEvent(
    stripe,
    secret,
    "customer.subscription.updated",
    { id: "sub_test", object: "subscription" },
  );

  const response = await request(app)
    .post("/api/webhooks/stripe")
    .set("stripe-signature", signature)
    .type("application/json")
    .send(payload);

  assert.equal(response.status, 200);
  assert.deepEqual(subscriptionIds, ["sub_test"]);
});
test("Checkout Stripe vincula a sessão e a assinatura ao usuário autenticado", () => {
  const params = buildStripeCheckoutParams(
    { id: "8a23d1f6-8a09-4ac4-83d6-c602c5e174f5", email: "user@example.com" },
    "price_test_monthly",
    {
      successUrl:
        "https://nexhub-alpha.vercel.app/planos?checkout=success&session_id={CHECKOUT_SESSION_ID}",
      cancelUrl:
        "https://nexhub-alpha.vercel.app/planos?checkout=cancel",
    },
  );

  assert.equal(params.mode, "subscription");
  assert.equal(params.line_items?.[0].price, "price_test_monthly");
  assert.equal(
    params.client_reference_id,
    "8a23d1f6-8a09-4ac4-83d6-c602c5e174f5",
  );
  assert.equal(
    params.subscription_data?.metadata?.userId,
    "8a23d1f6-8a09-4ac4-83d6-c602c5e174f5",
  );
});
test("Checkout concluído sincroniza somente assinatura paga da própria conta", () => {
  const userId = "8a23d1f6-8a09-4ac4-83d6-c602c5e174f5";
  const session = {
    client_reference_id: userId,
    livemode: false,
    mode: "subscription",
    payment_status: "paid",
    status: "complete",
    subscription: "sub_test_monthly",
  } satisfies Pick<
    Stripe.Checkout.Session,
    | "client_reference_id"
    | "livemode"
    | "mode"
    | "payment_status"
    | "status"
    | "subscription"
  >;

  assert.equal(getConfirmedCheckoutSubscriptionId(session, userId), "sub_test_monthly");
  assert.throws(
    () => getConfirmedCheckoutSubscriptionId(session, "another-user"),
    /Checkout não encontrado/,
  );
  assert.throws(
    () =>
      getConfirmedCheckoutSubscriptionId(
        { ...session, payment_status: "unpaid" },
        userId,
      ),
    /pagamento ainda está sendo processado/i,
  );
});
test("Acesso à A.L.I.A exige assinatura Pro ativa", () => {
  const priceId = "price_test_monthly";
  assert.equal(
    hasProAccess({ planCode: priceId, status: "active" }, priceId),
    true,
  );
  assert.equal(
    hasProAccess({ planCode: priceId, status: "trialing" }, priceId),
    true,
  );
  assert.equal(
    hasProAccess({ planCode: priceId, status: "canceled" }, priceId),
    false,
  );
  assert.equal(
    hasProAccess({ planCode: "free", status: "active" }, priceId),
    false,
  );
  assert.equal(hasProAccess(null, priceId), false);
});
