import { Router } from "express";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { checkRoles } from "../lib/security";
import { db } from "../lib/db";
import { HttpError } from "../lib/errors";
import { email, paging, profileEdit, uuid } from "../domain/validation";
import { fundingRanges, ticketRanges } from "../domain/catalog";

export const admin = Router();
admin.use(checkRoles(["ADMIN"]));
const accountRoles = ["STARTUP", "INVESTOR", "MENTOR", "BOTH"] as const;
const accountSelect = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  active: true,
  approvalStatus: true,
  createdAt: true,
  startup: {
    select: {
      id: true,
      name: true,
      description: true,
      sectors: true,
      stage: true,
      fundingRange: true,
      needs: true,
      city: true,
      state: true,
      website: true,
      pitchUrl: true,
      materialsPublic: true,
      ask: true,
      growth: true,
      valuation: true,
      status: true,
    },
  },
  investor: {
    select: {
      id: true,
      name: true,
      bio: true,
      company: true,
      type: true,
      interests: true,
      stages: true,
      ticketRange: true,
      specialties: true,
      availability: true,
      city: true,
      state: true,
      status: true,
    },
  },
  deletionRequest: {
    select: { id: true, status: true, requestedAt: true, scheduledFor: true },
  },
} as const;

admin.get("/accounts", async (req, res) => {
  const { page, limit } = paging.parse(req.query);
  const filters = z
    .object({
      q: z.string().trim().max(120).default(""),
      status: z
        .enum(["PENDING", "APPROVED", "REJECTED", "BANNED", "ALL"])
        .default("PENDING"),
      role: z
        .enum([...accountRoles, "PROFESSIONAL"])
        .or(z.literal("ALL"))
        .default("ALL"),
    })
    .parse(req.query);
  const where: Prisma.UserWhereInput = {
    isDemo: false,
    role:
      filters.role === "ALL"
        ? { in: [...accountRoles] }
        : filters.role === "PROFESSIONAL"
          ? { in: ["INVESTOR", "MENTOR", "BOTH"] }
          : filters.role,
  };
  const conditions: Prisma.UserWhereInput[] = [];
  if (filters.status === "BANNED") where.active = false;
  else if (filters.status !== "ALL") where.active = true;
  if (filters.status === "PENDING")
    conditions.push({
      OR: [
        { approvalStatus: "PENDING" },
        { startup: { is: { status: "PENDING" } } },
        { investor: { is: { status: "PENDING" } } },
      ],
    });
  else if (filters.status === "REJECTED")
    conditions.push({
      OR: [
        { approvalStatus: "REJECTED" },
        { startup: { is: { status: "REJECTED" } } },
        { investor: { is: { status: "REJECTED" } } },
      ],
    });
  else if (filters.status === "APPROVED")
    conditions.push(
      { approvalStatus: "APPROVED" },
      {
        OR: [
          {
            role: "STARTUP",
            startup: { is: { status: "APPROVED" } },
          },
          {
            role: { in: ["INVESTOR", "MENTOR", "BOTH"] },
            investor: { is: { status: "APPROVED" } },
          },
        ],
      },
    );
  if (filters.q)
    conditions.push({
      OR: [
        { name: { contains: filters.q, mode: "insensitive" } },
        { email: { contains: filters.q, mode: "insensitive" } },
        {
          startup: {
            is: {
              name: { contains: filters.q, mode: "insensitive" },
            },
          },
        },
        {
          investor: {
            is: {
              name: { contains: filters.q, mode: "insensitive" },
            },
          },
        },
      ],
    });
  if (conditions.length) where.AND = conditions;
  const [items, total] = await Promise.all([
    db.user.findMany({
      where,
      select: accountSelect,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.user.count({ where }),
  ]);
  res.json({ items, total, page, limit });
});

admin.patch("/accounts/:id/approval", async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { status, reason } = z
    .object({
      status: z.enum(["APPROVED", "REJECTED"]),
      reason: z.string().trim().min(10).max(1000),
    })
    .strict()
    .parse(req.body);
  await db.$transaction(
    async (tx) => {
      const user = await tx.user.findUnique({
        where: { id },
        include: { startup: true, investor: true },
      });
      if (!user || user.isDemo || user.role === "ADMIN")
        throw new HttpError(404, "Conta não encontrada.");
      if (user.id === req.user!.userId)
        throw new HttpError(403, "Não é permitido analisar a própria conta.");
      const profile = user.startup || user.investor;
      if (!profile)
        throw new HttpError(409, "A conta não possui um perfil para análise.");
      if (user.approvalStatus === status && profile.status === status)
        throw new HttpError(409, "A conta já está nesse estado.");
      if (user.approvalStatus === "APPROVED" && profile.status === "APPROVED")
        throw new HttpError(409, "Esta conta já foi analisada.");
      if (status === "APPROVED") {
        const description =
          user.startup?.description ?? user.investor?.bio ?? "";
        if (description.trim().length < 50)
          throw new HttpError(
            400,
            "O perfil precisa de apresentação com pelo menos 50 caracteres.",
          );
      }
      await tx.user.update({
        where: { id },
        data: {
          approvalStatus: status,
          tokenVersion: { increment: 1 },
        },
      });
      const profileData = { status, moderationReason: reason };
      if (user.startup)
        await tx.startup.update({
          where: { ownerId: id },
          data: profileData,
        });
      else
        await tx.investor.update({
          where: { ownerId: id },
          data: profileData,
        });
      await tx.auditLog.create({
        data: {
          actorId: req.user!.userId,
          action: `account.${status.toLowerCase()}`,
          targetId: id,
          reason,
        },
      });
      await tx.notification.create({
        data: {
          userId: id,
          type: `PROFILE_${status}`,
          resourceId: profile.id,
        },
      });
    },
    { isolationLevel: "Serializable" },
  );
  res.json({ message: "Análise da conta e do perfil registrada." });
});

admin.patch("/accounts/:id/access", async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { active, reason } = z
    .object({
      active: z.boolean(),
      reason: z.string().trim().min(10).max(1000),
    })
    .strict()
    .parse(req.body);
  await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id } });
    if (!user || user.isDemo || user.role === "ADMIN")
      throw new HttpError(404, "Conta não encontrada.");
    if (user.id === req.user!.userId)
      throw new HttpError(403, "Não é permitido bloquear a própria conta.");
    const updated = await tx.user.updateMany({
      where: { id, active: !active },
      data: { active, tokenVersion: { increment: 1 } },
    });
    if (updated.count !== 1)
      throw new HttpError(409, "A conta já está nesse estado.");
    await tx.auditLog.create({
      data: {
        actorId: req.user!.userId,
        action: active ? "account.restored" : "account.banned",
        targetId: id,
        reason,
      },
    });
  });
  res.json({ message: active ? "Acesso restaurado." : "Conta suspensa." });
});

admin.patch("/accounts/:id/archive", async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { reason } = z
    .object({ reason: z.string().trim().min(10).max(1000) })
    .strict()
    .parse(req.body);

  await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id } });
    if (!user || user.isDemo || user.role === "ADMIN")
      throw new HttpError(404, "Perfil não encontrado.");
    if (user.id === req.user!.userId)
      throw new HttpError(403, "Não é permitido arquivar o próprio perfil.");
    if (!user.active)
      throw new HttpError(409, "Este perfil já está arquivado ou suspenso.");

    await tx.user.update({
      where: { id },
      data: { active: false, tokenVersion: { increment: 1 } },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.user!.userId,
        action: "profile.archived",
        targetId: id,
        reason,
      },
    });
  });

  res.json({
    message:
      "Perfil arquivado, oculto da área pública e reversível pela restauração do acesso.",
  });
});

admin.patch("/accounts/:id", async (req, res) => {
  const id = uuid.parse(req.params.id);
  const value = z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      email: email.optional(),
      phone: z
        .string()
        .trim()
        .transform((phone) => phone.replace(/\D/g, ""))
        .pipe(z.string().regex(/^\d{10,13}$/))
        .optional(),
      profile: z.record(z.string(), z.unknown()).optional(),
      reason: z.string().trim().min(10).max(1000),
    })
    .strict()
    .parse(req.body);
  if (!value.name && !value.email && !value.phone && !value.profile)
    throw new HttpError(400, "Informe ao menos um campo para editar.");
  if (value.profile && Object.keys(value.profile).length === 0)
    throw new HttpError(
      400,
      "Informe ao menos um campo do perfil para editar.",
    );
  await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id },
      include: { startup: true, investor: true },
    });
    if (!user || user.isDemo || user.role === "ADMIN")
      throw new HttpError(404, "Conta não encontrada.");
    if (user.id === req.user!.userId)
      throw new HttpError(403, "Não é permitido editar a própria conta.");
    if (value.email) {
      const existing = await tx.user.findUnique({
        where: { email: value.email },
        select: { id: true },
      });
      if (existing && existing.id !== id)
        throw new HttpError(409, "Este e-mail já está em uso.");
    }
    if (value.profile) {
      const profile = profileEdit.parse(value.profile);
      if (user.role === "STARTUP" && user.startup) {
        if (
          profile.description !== undefined &&
          profile.description.trim().length < 50
        )
          throw new HttpError(
            400,
            "A apresentação da startup precisa de pelo menos 50 caracteres.",
          );
        const data = {
          name: profile.name,
          description: profile.description,
          city: profile.city,
          state: profile.state,
          needs: profile.needs,
          website: profile.website,
          pitchUrl: profile.pitchUrl,
          canvas: profile.canvas,
          materialsPublic: profile.materialsPublic,
          sectors: profile.sectors,
          stage: profile.stage,
          fundingRange: profile.fundingRange,
          ...(profile.fundingRange
            ? {
                fundingMin: fundingRanges[profile.fundingRange][0],
                fundingMax: fundingRanges[profile.fundingRange][1],
              }
            : {}),
          ask: profile.ask,
          growth: profile.growth,
          valuation: profile.valuation,
        };
        await tx.startup.update({ where: { ownerId: id }, data });
      } else if (user.investor) {
        if (profile.bio !== undefined && profile.bio.trim().length < 50)
          throw new HttpError(
            400,
            "A apresentação profissional precisa de pelo menos 50 caracteres.",
          );
        const data = {
          name: profile.name,
          bio: profile.bio,
          city: profile.city,
          state: profile.state,
          stages: profile.stages,
          company: profile.company,
          type: profile.type,
          interests: profile.interests,
          ticketRange: profile.ticketRange,
          ...(profile.ticketRange !== undefined
            ? {
                ticketMin: profile.ticketRange
                  ? ticketRanges[profile.ticketRange][0]
                  : null,
                ticketMax: profile.ticketRange
                  ? ticketRanges[profile.ticketRange][1]
                  : null,
              }
            : {}),
          specialties: profile.specialties,
          availability: profile.availability,
        };
        await tx.investor.update({ where: { ownerId: id }, data });
      } else {
        throw new HttpError(409, "A conta não possui um perfil editável.");
      }
    }
    await tx.user.update({
      where: { id },
      data: { name: value.name, email: value.email, phone: value.phone },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.user!.userId,
        action: "account.updated",
        targetId: id,
        reason: value.reason,
      },
    });
  });
  res.json({ message: "Dados da conta atualizados." });
});

admin.patch("/accounts/:id/admin", async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { reason } = z
    .object({ reason: z.string().trim().min(10).max(1000) })
    .strict()
    .parse(req.body);

  await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id },
      include: { startup: true, investor: true },
    });
    if (!user || user.isDemo || user.role === "ADMIN")
      throw new HttpError(404, "Conta não encontrada.");
    if (user.id === req.user!.userId)
      throw new HttpError(403, "Não é permitido alterar a própria função.");
    if (!user.active)
      throw new HttpError(409, "Restaure o acesso da conta antes da promoção.");

    await tx.user.update({
      where: { id },
      data: {
        role: "ADMIN",
        approvalStatus: "APPROVED",
        tokenVersion: { increment: 1 },
      },
    });

    const archivedReason =
      "Perfil arquivado após a promoção da conta para administrador.";
    const profile = user.startup || user.investor;
    if (user.startup)
      await tx.startup.update({
        where: { ownerId: id },
        data: { status: "REJECTED", moderationReason: archivedReason },
      });
    else if (user.investor)
      await tx.investor.update({
        where: { ownerId: id },
        data: { status: "REJECTED", moderationReason: archivedReason },
      });

    await tx.auditLog.create({
      data: {
        actorId: req.user!.userId,
        action: "account.admin_promoted",
        targetId: id,
        reason,
      },
    });
    if (profile)
      await tx.auditLog.create({
        data: {
          actorId: req.user!.userId,
          action: "profile.archived_on_admin_promotion",
          targetId: profile.id,
          reason: archivedReason,
        },
      });
  });

  res.json({
    message:
      "Conta promovida a administrador. A pessoa precisa entrar novamente.",
  });
});

admin.get("/deletions", async (req, res) => {
  const { page, limit } = paging.parse(req.query);
  const where = {
    status: "REQUESTED" as const,
    user: { isDemo: false, role: { in: [...accountRoles] } },
  };
  const [items, total] = await Promise.all([
    db.accountDeletionRequest.findMany({
      where,
      include: {
        user: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { requestedAt: "asc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.accountDeletionRequest.count({ where }),
  ]);
  res.json({ items, total, page, limit });
});

admin.patch("/deletions/:id", async (req, res) => {
  const id = uuid.parse(req.params.id);
  const { decision, reason } = z
    .object({
      decision: z.enum(["APPROVE", "REJECT"]),
      reason: z.string().trim().min(10).max(1000),
    })
    .strict()
    .parse(req.body);
  await db.$transaction(async (tx) => {
    const deletion = await tx.accountDeletionRequest.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!deletion || deletion.status !== "REQUESTED")
      throw new HttpError(404, "Solicitação não encontrada.");
    if (
      deletion.user.isDemo ||
      deletion.user.role === "ADMIN" ||
      deletion.userId === req.user!.userId
    )
      throw new HttpError(403, "Esta solicitação não pode ser processada.");
    const processed = await tx.accountDeletionRequest.updateMany({
      where: { id, status: "REQUESTED" },
      data:
        decision === "APPROVE"
          ? { status: "COMPLETED", completedAt: new Date() }
          : { status: "CANCELLED" },
    });
    if (processed.count !== 1)
      throw new HttpError(409, "A solicitação já foi processada.");
    if (decision === "APPROVE") {
      await tx.auditLog.create({
        data: {
          actorId: req.user!.userId,
          action: "account.deletion.approved",
          targetId: deletion.userId,
          reason,
        },
      });
      await tx.user.delete({ where: { id: deletion.userId } });
    } else {
      await tx.auditLog.create({
        data: {
          actorId: req.user!.userId,
          action: "account.deletion.rejected",
          targetId: deletion.userId,
          reason,
        },
      });
    }
  });
  res.json({
    message:
      decision === "APPROVE"
        ? "Conta excluída definitivamente."
        : "Solicitação de exclusão recusada.",
  });
});

admin.get("/profiles", async (req, res) => {
  const { page, limit } = paging.parse(req.query);
  const status = z
    .enum(["PENDING", "APPROVED", "REJECTED"])
    .parse(req.query.status || "PENDING");
  const [startups, investors] = await Promise.all([
    db.startup.findMany({
      where: { status, owner: { isDemo: false } },
      orderBy: { createdAt: "asc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.investor.findMany({
      where: { status, owner: { isDemo: false } },
      orderBy: { createdAt: "asc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);
  res.json({ startups, investors, page, limit });
});
admin.patch("/profiles/:kind/:id", async (req, res) => {
  const kind = z.enum(["startup", "investor"]).parse(req.params.kind),
    id = uuid.parse(req.params.id);
  const { status, reason } = z
    .object({
      status: z.enum(["APPROVED", "REJECTED"]),
      reason: z.string().trim().min(10).max(1000),
    })
    .parse(req.body);
  await db.$transaction(
    async (tx) => {
      const profile =
        kind === "startup"
          ? await tx.startup.findUnique({
              where: { id },
              include: { owner: { select: { isDemo: true } } },
            })
          : await tx.investor.findUnique({
              where: { id },
              include: { owner: { select: { isDemo: true } } },
            });
      if (!profile) throw new HttpError(404, "Perfil não encontrado.");
      if (profile.owner.isDemo)
        throw new HttpError(404, "Perfil não encontrado.");
      if (profile.status !== "PENDING")
        throw new HttpError(409, "Perfil já analisado.");
      if (profile.ownerId === req.user!.userId)
        throw new HttpError(403, "Não é permitido analisar o próprio perfil.");
      if (status === "APPROVED") {
        const description =
          "description" in profile ? profile.description : profile.bio;
        if (description.trim().length < 50)
          throw new HttpError(
            400,
            "O perfil precisa de apresentação com pelo menos 50 caracteres.",
          );
      }
      const data = { status, moderationReason: reason };
      await tx.user.update({
        where: { id: profile.ownerId },
        data: {
          approvalStatus: status,
          tokenVersion: { increment: 1 },
        },
      });
      if (kind === "startup") await tx.startup.update({ where: { id }, data });
      else await tx.investor.update({ where: { id }, data });
      await tx.auditLog.create({
        data: {
          actorId: req.user!.userId,
          action: `${kind}.${status}`,
          targetId: id,
          reason,
        },
      });
      await tx.notification.create({
        data: {
          userId: profile.ownerId,
          type: "PROFILE_" + status,
          resourceId: id,
        },
      });
    },
    { isolationLevel: "Serializable" },
  );
  res.json({ message: "Análise registrada." });
});
admin.get("/metrics", async (_req, res) => {
  const [matches, conversations, meetings, startups, investors] =
    await Promise.all([
      db.connection.count({ where: { acceptedAt: { not: null } } }),
      db.connection.count({ where: { messages: { some: {} } } }),
      db.meeting.count({
        where: { status: { in: ["CONFIRMED", "COMPLETED"] } },
      }),
      db.startup.count({
        where: {
          status: "APPROVED",
          owner: {
            active: true,
            approvalStatus: "APPROVED",
            isDemo: false,
          },
        },
      }),
      db.investor.count({
        where: {
          status: "APPROVED",
          owner: {
            active: true,
            approvalStatus: "APPROVED",
            isDemo: false,
          },
        },
      }),
    ]);
  res.json({
    matches,
    conversations,
    meetings,
    startups,
    investors,
    scope: "all-time",
    meetingDefinition:
      "Reuniões atualmente confirmadas ou concluídas; canceladas excluídas.",
  });
});
const programInput = z.object({
  sourceUrl: z
    .string()
    .url()
    .max(2000)
    .refine(
      (value) => new URL(value).protocol === "https:",
      "Use um endereço HTTPS.",
    )
    .nullable()
    .optional(),
  title: z.string().trim().min(2).max(160),
  organization: z.string().trim().min(2).max(160),
  modality: z.string().trim().min(2).max(80),
  region: z.string().trim().max(120).default(""),
  category: z.string().trim().max(80).default(""),
  stage: z.string().trim().max(80).default(""),
  benefit: z.string().trim().max(160).default(""),
  duration: z.string().trim().max(80).default(""),
  description: z.string().trim().max(4000).default(""),
  requirements: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
  applicationsOpenAt: z.iso.datetime({ offset: true }),
  applicationsCloseAt: z.iso.datetime({ offset: true }),
  timezone: z.string().trim().min(1).max(80).default("America/Fortaleza"),
  active: z.boolean().default(true),
});

admin.post("/programs", async (req, res) => {
  const value = programInput.parse(req.body);
  if (new Date(value.applicationsCloseAt) <= new Date(value.applicationsOpenAt))
    throw new HttpError(
      400,
      "O prazo de encerramento deve ser posterior à abertura.",
    );
  const program = await db.$transaction(async (tx) => {
    const created = await tx.program.create({
      data: {
        ...value,
        applicationsOpenAt: new Date(value.applicationsOpenAt),
        applicationsCloseAt: new Date(value.applicationsCloseAt),
        creatorId: req.user!.userId,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.user!.userId,
        action: "program.created",
        targetId: created.id,
        reason: `Programa "${created.title}" criado para ${created.organization}.`,
      },
    });
    return created;
  });
  res.status(201).json(program);
});

admin.patch("/programs/:id", async (req, res) => {
  const id = uuid.parse(req.params.id);
  const value = programInput.partial().parse(req.body);
  const program = await db.$transaction(async (tx) => {
    const current = await tx.program.findUnique({ where: { id } });
    if (!current)
      throw new HttpError(404, "Edital ou programa não encontrado.");
    const open = value.applicationsOpenAt
      ? new Date(value.applicationsOpenAt)
      : current.applicationsOpenAt;
    const close = value.applicationsCloseAt
      ? new Date(value.applicationsCloseAt)
      : current.applicationsCloseAt;
    if (close <= open)
      throw new HttpError(
        400,
        "O prazo de encerramento deve ser posterior à abertura.",
      );
    const updated = await tx.program.update({
      where: { id },
      data: {
        ...value,
        ...(value.applicationsOpenAt ? { applicationsOpenAt: open } : {}),
        ...(value.applicationsCloseAt ? { applicationsCloseAt: close } : {}),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.user!.userId,
        action: "program.updated",
        targetId: id,
        reason: `Programa "${updated.title}" atualizado pela administração.`,
      },
    });
    return updated;
  });
  res.json(program);
});

admin.post("/investments", async (req, res) => {
  const value = z
    .object({
      investorId: uuid,
      startupId: uuid,
      amount: z.coerce.number().positive().max(9999999999999999),
      currency: z.string().trim().length(3).default("BRL"),
      equityPercent: z.coerce.number().min(0).max(100).optional(),
      status: z
        .enum(["NEGOTIATING", "COMPLETED", "CANCELLED"])
        .default("NEGOTIATING"),
      investedAt: z.iso.datetime({ offset: true }).optional(),
    })
    .strict()
    .parse(req.body);
  const investment = await db.$transaction(async (tx) => {
    const saved = await tx.investment.upsert({
      where: {
        investorId_startupId: {
          investorId: value.investorId,
          startupId: value.startupId,
        },
      },
      create: {
        investorId: value.investorId,
        startupId: value.startupId,
        amount: value.amount,
        currency: value.currency,
        equityPercent: value.equityPercent,
        status: value.status,
        investedAt: value.investedAt ? new Date(value.investedAt) : null,
      },
      update: {
        amount: value.amount,
        currency: value.currency,
        equityPercent: value.equityPercent,
        status: value.status,
        investedAt: value.investedAt ? new Date(value.investedAt) : null,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.user!.userId,
        action: "investment.upserted",
        targetId: saved.id,
        reason: `Investimento administrativo registrado com status ${saved.status}.`,
      },
    });
    return saved;
  });
  res.status(201).json(investment);
});

admin.post("/investments/:id/updates", async (req, res) => {
  const id = uuid.parse(req.params.id);
  const value = z
    .object({
      title: z.string().trim().min(2).max(160),
      updateText: z.string().trim().min(2).max(4000),
    })
    .strict()
    .parse(req.body);
  const update = await db.$transaction(async (tx) => {
    const investment = await tx.investment.findUnique({ where: { id } });
    if (!investment) throw new HttpError(404, "Investimento não encontrado.");
    const created = await tx.portfolioUpdate.create({
      data: {
        userId: req.user!.userId,
        investmentId: id,
        title: value.title,
        updateText: value.updateText,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: req.user!.userId,
        action: "investment.update.created",
        targetId: created.id,
        reason: `Atualização "${created.title}" publicada pela administração.`,
      },
    });
    return created;
  });
  res.status(201).json(update);
});

admin.get("/audit", async (req, res) => {
  const { page, limit } = paging.parse(req.query);
  const [items, total] = await Promise.all([
    db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.auditLog.count(),
  ]);
  const actors = await db.user.findMany({
    where: { id: { in: [...new Set(items.map((item) => item.actorId))] } },
    select: { id: true, name: true, email: true },
  });
  const actorById = new Map(actors.map((actor) => [actor.id, actor]));
  res.json({
    items: items.map((item) => ({
      ...item,
      actor: actorById.get(item.actorId) || null,
    })),
    total,
    page,
    limit,
  });
});
