import { email as emailSchema } from "../src/domain/validation";
import { db } from "../src/lib/db";

async function main() {
  const rawEmail = process.argv[2];
  if (!rawEmail)
    throw new Error("Uso: npm run admin:promote -- usuario@exemplo.com");
  const address = emailSchema.parse(rawEmail);
  const user = await db.user.findUnique({
    where: { email: address },
    select: {
      id: true,
      role: true,
      isDemo: true,
      startup: { select: { id: true } },
      investor: { select: { id: true } },
    },
  });
  if (!user || user.isDemo)
    throw new Error("Não foi encontrada uma conta real com esse e-mail.");
  if (user.role === "ADMIN")
    throw new Error("Esta conta já possui a função administrativa.");

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        role: "ADMIN",
        active: true,
        approvalStatus: "APPROVED",
        tokenVersion: { increment: 1 },
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "account.admin_promoted",
        targetId: user.id,
        reason: "Promovido pelo comando privado de bootstrap administrativo.",
      },
    });
    const profileReason =
      "Perfil arquivado após a promoção da conta para administrador.";
    if (user.startup) {
      await tx.startup.update({
        where: { id: user.startup.id },
        data: { status: "REJECTED", moderationReason: profileReason },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "profile.archived_on_admin_promotion",
          targetId: user.startup.id,
          reason: profileReason,
        },
      });
    } else if (user.investor) {
      await tx.investor.update({
        where: { id: user.investor.id },
        data: { status: "REJECTED", moderationReason: profileReason },
      });
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "profile.archived_on_admin_promotion",
          targetId: user.investor.id,
          reason: profileReason,
        },
      });
    }
  });
  console.log(
    "Conta promovida a ADMIN. Entre novamente para obter uma nova sessão.",
  );
}

main().finally(() => db.$disconnect());
