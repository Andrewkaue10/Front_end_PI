import { Router } from "express";
import { z } from "zod";
import bcrypt from "bcrypt";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import { resetMailConfig, sendPasswordReset } from "../lib/mail";
import { rateLimit } from "express-rate-limit";
import { db } from "../lib/db";
import { HttpError } from "../lib/errors";
import { hasProAccess } from "../lib/entitlements";
import { issueToken, authenticateJWT } from "../lib/security";
import { registerSchema, email, password } from "../domain/validation";
import { fundingRanges, ticketRanges, TERMS_VERSION } from "../domain/catalog";

export const authRoutes = Router();
authRoutes.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Muitas tentativas. Aguarde 15 minutos." },
  }),
);
const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const publicUser = (u: {
  id: string;
  name: string;
  email: string;
  role: string;
}) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

authRoutes.post("/register", async (req, res) => {
  const v = registerSchema.parse(req.body);
  const hash = await bcrypt.hash(v.senha, 12);
  const user = await db.$transaction(async (tx) => {
    const account = await tx.user.create({
      data: {
        name: v.nome,
        email: v.email,
        passwordHash: hash,
        phone: v.telefone,
        role: v.role,
        approvalStatus: "PENDING",
        termsVersion: TERMS_VERSION,
      },
    });
    if (v.role === "STARTUP") {
      const [min, max] = fundingRanges[v.captacao!];
      await tx.startup.create({
        data: {
          ownerId: account.id,
          slug: randomUUID(),
          name: v.startup!,
          description: v.description!,
          sectors: v.setores,
          stage: v.estagio!,
          fundingRange: v.captacao!,
          fundingMin: min,
          fundingMax: max,
          pitchUrl: v.pitchDeck || null,
          status: "PENDING",
        },
      });
    } else {
      const range = v.ticket ? ticketRanges[v.ticket] : null;
      await tx.investor.create({
        data: {
          ownerId: account.id,
          name: v.nome,
          bio: v.bio!,
          company: v.fundo || null,
          type: v.tipo || null,
          interests: v.setores,
          stages: v.stages,
          ticketRange: v.ticket || null,
          ticketMin: range?.[0] ?? null,
          ticketMax: range?.[1] ?? null,
          specialties: v.specialties,
          availability: v.availability ?? null,
          status: "PENDING",
        },
      });
    }
    return account;
  });
  res.status(201).json({
    user: publicUser(user),
    message:
      "Cadastro enviado para análise. Você poderá acessar a NexHub após a aprovação da conta e do perfil.",
  });
});
// Keep a constant cost for unknown accounts as well as invalid passwords.
const dummyHash = bcrypt.hashSync("invalid-login-placeholder", 12);
authRoutes.post("/login", async (req, res) => {
  const v = z
    .object({
      email,
      senha: z.string().min(1).max(128),
      manterConectado: z.boolean().default(false),
    })
    .parse(req.body);
  const user = await db.user.findUnique({
    where: { email: v.email },
    include: {
      startup: { select: { status: true } },
      investor: { select: { status: true } },
    },
  });
  const valid = await bcrypt.compare(v.senha, user?.passwordHash || dummyHash);
  if (!user?.active || !valid)
    throw new HttpError(401, "E-mail ou senha inválidos.");
  const profileApproved =
    user.role === "ADMIN" ||
    (user.role === "STARTUP" && user.startup?.status === "APPROVED") ||
    (["INVESTOR", "MENTOR", "BOTH"].includes(user.role) &&
      user.investor?.status === "APPROVED");
  if (user.approvalStatus !== "APPROVED" || !profileApproved)
    throw new HttpError(
      403,
      user.approvalStatus === "PENDING" ||
        user.startup?.status === "PENDING" ||
        user.investor?.status === "PENDING"
        ? "Sua conta está aguardando aprovação da equipe NexHub."
        : "O cadastro ou perfil desta conta não foi aprovado.",
    );
  res.json({
    user: publicUser(user),
    access_token: issueToken(user, v.manterConectado),
  });
});
authRoutes.get("/me", authenticateJWT, async (req, res) => {
  const user = await db.user.findUniqueOrThrow({
    where: { id: req.user!.userId },
    include: {
      startup: true,
      investor: true,
      subscription: { select: { planCode: true, status: true } },
    },
  });
  res.json({
    ...publicUser(user),
    avatarData: user.avatarData,
    startup: user.startup,
    investor: user.investor,
    isPro: hasProAccess(user.subscription, process.env.STRIPE_PRICE_ID?.trim()),
  });
});
authRoutes.post("/logout", authenticateJWT, async (req, res) => {
  await db.user.update({
    where: { id: req.user!.userId },
    data: { tokenVersion: { increment: 1 } },
  });
  res.status(204).end();
});
authRoutes.post("/forgot-password", async (req, res) => {
  const v = z
    .object({
      metodo: z.enum(["E-mail", "Telefone"]).default("E-mail"),
      contato: z.string().min(1),
    })
    .parse(req.body);
  if (v.metodo === "Telefone")
    throw new HttpError(
      501,
      "Recuperação por telefone depende de provedor SMS e ainda não está disponível. Use e-mail.",
    );
  const address = email.parse(v.contato);
  const mailConfig = resetMailConfig();
  const user = await db.user.findUnique({ where: { email: address } });
  if (user?.active) {
    const token = randomBytes(32).toString("hex");
    const record = await db.resetToken.create({
      data: {
        userId: user.id,
        tokenHash: digest(token),
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });
    try {
      await sendPasswordReset(user.email, token, mailConfig);
    } catch {
      await db.resetToken.delete({ where: { id: record.id } });
      console.error(
        "Falha no envio de recuperação; confira o provedor de e-mail. Nenhum segredo registrado.",
      );
    }
  }
  res.json({
    message: "Se houver uma conta com esse e-mail, enviaremos as instruções.",
  });
});
authRoutes.post("/reset-password", async (req, res) => {
  const v = z
    .object({ token: z.string().regex(/^[a-f0-9]{64}$/), senha: password })
    .parse(req.body);
  const hash = await bcrypt.hash(v.senha, 12);
  await db.$transaction(async (tx) => {
    const token = await tx.resetToken.findUnique({
      where: { tokenHash: digest(v.token) },
    });
    if (!token || token.usedAt || token.expiresAt <= new Date())
      throw new HttpError(400, "Link inválido ou expirado.");
    const consumed = await tx.resetToken.updateMany({
      where: { id: token.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1)
      throw new HttpError(400, "Link inválido ou expirado.");
    await tx.user.update({
      where: { id: token.userId },
      data: { passwordHash: hash, tokenVersion: { increment: 1 } },
    });
    await tx.resetToken.updateMany({
      where: { userId: token.userId, usedAt: null },
      data: { usedAt: new Date() },
    });
  });
  res.json({ message: "Senha alterada. Entre novamente." });
});
