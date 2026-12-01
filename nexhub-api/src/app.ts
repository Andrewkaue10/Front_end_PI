import express from "express";
import { alia } from "./routes/alia";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { authRoutes } from "./routes/auth";
import { billing } from "./routes/billing";
import { profiles } from "./routes/profiles";
import { interactions } from "./routes/interactions";
import { admin } from "./routes/admin";
import { programs } from "./routes/programs";
import { account } from "./routes/account";
import { publications } from "./routes/publications";
import { authenticateJWT } from "./lib/security";
import { errorHandler } from "./lib/errors";
import { getStripeClient, getStripeWebhookSecret } from "./lib/stripe";
import { syncStripeSubscription } from "./lib/stripe-subscriptions";
import { createStripeWebhookRouter } from "./routes/stripe-webhook";
import {
  sectors,
  stages,
  specialties,
  fundingRanges,
  ticketRanges,
  TERMS_VERSION,
} from "./domain/catalog";
const app = express();
app.set("trust proxy", 1);
const frontendOrigins = [
  "https://nexhub-alpha.vercel.app",
  ...(process.env.FRONTEND_ORIGIN || "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim()),
];

app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin: frontendOrigins,
  }),
);
app.use(
  "/api/webhooks/stripe",
  createStripeWebhookRouter({
    getStripe: getStripeClient,
    getWebhookSecret: getStripeWebhookSecret,
    syncSubscription: syncStripeSubscription,
  }),
);
app.use(express.json({ limit: "400kb" }));
app.use(
  "/api",
  rateLimit({
    windowMs: 60000,
    limit: 300,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Muitas requisições. Aguarde um minuto." },
  }),
);
app.get("/api/catalog", (_req, res) =>
  res.json({
    sectors,
    stages,
    specialties,
    fundingRanges: Object.keys(fundingRanges),
    ticketRanges: Object.keys(ticketRanges),
    termsVersion: TERMS_VERSION,
  }),
);
app.use("/api/auth", authRoutes);
app.use("/api/billing", authenticateJWT, billing);
app.use(
  "/api",
  authenticateJWT,
  profiles,
  interactions,
  programs,
  account,
  publications,
  alia,
);
app.use("/api/admin", admin);

app.get("/health", (req, res) => {
  return res.json({
    status: "OK",
    service: "Nexhub API",
    version: "1.0.0",
    alia: "alia-v1",
  });
});
app.use((_req, res) => {
  res.status(404).json({ error: "Rota não encontrada." });
});
app.use(errorHandler);

export { app };
