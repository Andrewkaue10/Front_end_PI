import "dotenv/config";
import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import { app } from "../src/app";
import { db } from "../src/lib/db";
import { issueToken } from "../src/lib/security";

test("preflight permite o frontend publicado no cadastro", async () => {
  await request(app)
    .options("/api/auth/register")
    .set("Origin", "https://nexhub-alpha.vercel.app")
    .set("Access-Control-Request-Method", "POST")
    .set("Access-Control-Request-Headers", "content-type")
    .expect(204)
    .expect("Access-Control-Allow-Origin", "https://nexhub-alpha.vercel.app");
});

test("API aceita X-Forwarded-For do proxy do Render", async () => {
  await request(app)
    .get("/api/catalog")
    .set("X-Forwarded-For", "203.0.113.10")
    .expect(200);
});

test("fluxo persistente: cadastro pendente, aprovação, recomendações, conexão e exclusão", async () => {
  const ids: string[] = [];
  const profileIds: string[] = [];
  const senha = "Teste-local-2026!";
  const call = (token: string) => ({ Authorization: `Bearer ${token}` });
  try {
    const admin = await db.user.create({
      data: {
        email: `${randomUUID()}@integration.test`,
        name: "Teste administrador",
        phone: "81900000000",
        role: "ADMIN",
        passwordHash: await bcrypt.hash(senha, 4),
        termsVersion: "test",
      },
    });
    ids.push(admin.id);
    const a = issueToken(admin);
    const base = {
      nome: "Teste integração",
      senha,
      confirmarSenha: senha,
      telefone: "81900000000",
      termos: true,
      setores: ["SaaS"],
    };
    await request(app).get("/api/startups").expect(401);
    await request(app)
      .post("/api/auth/register")
      .send({
        ...base,
        email: `${randomUUID()}@integration.test`,
        role: "ADMIN",
      })
      .expect(400);
    const text =
      "Apresentação fictícia para verificar o fluxo completo de aprovação e interação.";
    const s = (
      await request(app)
        .post("/api/auth/register")
        .send({
          ...base,
          email: `${randomUUID()}@integration.test`,
          role: "STARTUP",
          startup: "Startup teste",
          description: text,
          estagio: "MVP",
          captacao: "Até R$500k",
        })
        .expect(201)
    ).body;
    ids.push(s.user.id);
    assert.equal(s.access_token, undefined);
    await request(app)
      .post("/api/auth/login")
      .send({ email: s.user.email, senha })
      .expect(403);
    const i = (
      await request(app)
        .post("/api/auth/register")
        .send({
          ...base,
          email: `${randomUUID()}@integration.test`,
          role: "INVESTOR",
          bio: text,
          tipo: "Anjo",
          ticket: "Até R$50k",
        })
        .expect(201)
    ).body;
    ids.push(i.user.id);
    await request(app)
      .post("/api/auth/login")
      .send({ email: i.user.email, senha })
      .expect(403);
    await request(app)
      .patch(`/api/admin/accounts/${s.user.id}/approval`)
      .set(call(a))
      .send({
        status: "APPROVED",
        reason: "Cadastro e perfil da startup conferidos.",
      })
      .expect(200);
    await request(app)
      .patch(`/api/admin/accounts/${i.user.id}/approval`)
      .set(call(a))
      .send({
        status: "APPROVED",
        reason: "Cadastro e perfil do investidor conferidos.",
      })
      .expect(200);
    const st = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: s.user.email, senha })
        .expect(200)
    ).body.access_token;
    const it = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: i.user.email, senha })
        .expect(200)
    ).body.access_token;
    const sp = (
      await request(app).get("/api/auth/me").set(call(st)).expect(200)
    ).body.startup;
    const ip = (
      await request(app).get("/api/auth/me").set(call(it)).expect(200)
    ).body.investor;
    profileIds.push(sp.id, ip.id);
    assert.equal(sp.status, "APPROVED");
    assert.equal(ip.status, "APPROVED");
    await request(app).get("/api/admin/metrics").set(call(it)).expect(403);
    await request(app)
      .patch("/api/profile")
      .set(call(st))
      .send({ role: "ADMIN" })
      .expect(400);
    await request(app)
      .patch("/api/profile")
      .set(call(st))
      .send({ description: text })
      .expect(200);
    await request(app)
      .patch("/api/profile")
      .set(call(it))
      .send({ bio: text })
      .expect(200);
    const updatedStartup = (
      await request(app).get("/api/auth/me").set(call(st)).expect(200)
    ).body.startup;
    const updatedInvestor = (
      await request(app).get("/api/auth/me").set(call(it)).expect(200)
    ).body.investor;
    assert.equal(updatedStartup.status, "APPROVED");
    assert.equal(updatedInvestor.status, "APPROVED");
    const startupRecommendations = (
      await request(app).get("/api/recommendations").set(call(st)).expect(200)
    ).body;
    assert.ok(startupRecommendations.items.some((x: any) => x.id === ip.id));
    const rec = (
      await request(app)
        .get("/api/recommendations?limit=100")
        .set(call(it))
        .expect(200)
    ).body;
    assert.ok(rec.items.some((x: any) => x.id === sp.id && x.match === 100));
    await request(app).put(`/api/favorites/${sp.id}`).set(call(it)).expect(204);
    const fav = (
      await request(app)
        .get("/api/startups?favorites=true")
        .set(call(it))
        .expect(200)
    ).body;
    assert.equal(fav.items[0].id, sp.id);
    assert.equal(fav.items[0].passwordHash, undefined);
    const c = (
      await request(app)
        .post("/api/connections")
        .set(call(it))
        .send({
          startupId: sp.id,
          introduction: "Gostaria de conversar sobre a startup.",
        })
        .expect(201)
    ).body;
    await request(app)
      .patch(`/api/connections/${c.id}`)
      .set(call(it))
      .send({ action: "accept" })
      .expect(403);
    await request(app)
      .patch(`/api/connections/${c.id}`)
      .set(call(st))
      .send({ action: "accept" })
      .expect(200);
    const msg = {
      text: "Mensagem fictícia persistida.",
      clientId: randomUUID(),
    };
    const m = (
      await request(app)
        .post(`/api/connections/${c.id}/messages`)
        .set(call(it))
        .send(msg)
        .expect(201)
    ).body;
    const retry = (
      await request(app)
        .post(`/api/connections/${c.id}/messages`)
        .set(call(it))
        .send(msg)
        .expect(201)
    ).body;
    assert.equal(m.id, retry.id);
    await request(app)
      .get(`/api/connections/${c.id}/messages`)
      .set(call(a))
      .expect(404);
    const meeting = {
      title: "Reunião teste",
      startsAt: new Date(Date.now() + 86400000).toISOString(),
      duration: 30,
      location: "Sala fictícia para teste",
    };
    const mt = (
      await request(app)
        .post(`/api/connections/${c.id}/meetings`)
        .set(call(it))
        .send(meeting)
        .expect(201)
    ).body;
    await request(app)
      .patch(`/api/meetings/${mt.id}`)
      .set(call(it))
      .send({ action: "confirm" })
      .expect(403);
    await request(app)
      .patch(`/api/meetings/${mt.id}`)
      .set(call(st))
      .send({ action: "confirm" })
      .expect(200);
    const clash = (
      await request(app)
        .post(`/api/connections/${c.id}/meetings`)
        .set(call(it))
        .send(meeting)
        .expect(201)
    ).body;
    await request(app)
      .patch(`/api/meetings/${clash.id}`)
      .set(call(st))
      .send({ action: "confirm" })
      .expect(409);
    await request(app)
      .patch(`/api/connections/${c.id}`)
      .set(call(st))
      .send({ action: "close" })
      .expect(200);
    const renewed = (
      await request(app)
        .post("/api/connections")
        .set(call(it))
        .send({
          startupId: sp.id,
          introduction: "Gostaria de retomar a conexão com a startup.",
        })
        .expect(201)
    ).body;
    assert.equal(renewed.id, c.id);
    assert.equal(renewed.status, "PENDING");
    await request(app)
      .patch(`/api/admin/accounts/${i.user.id}/access`)
      .set(call(a))
      .send({
        active: false,
        reason: "Suspensão temporária para teste de sessão.",
      })
      .expect(200);
    await request(app).get("/api/auth/me").set(call(it)).expect(401);
    await request(app)
      .patch(`/api/admin/accounts/${i.user.id}/access`)
      .set(call(a))
      .send({
        active: true,
        reason: "Acesso restaurado após teste de sessão.",
      })
      .expect(200);
    const restoredToken = (
      await request(app)
        .post("/api/auth/login")
        .send({ email: i.user.email, senha })
        .expect(200)
    ).body.access_token;
    await request(app)
      .post("/api/account/deletion")
      .set(call(restoredToken))
      .send({ reason: "Solicitação de teste para validar cancelamento." })
      .expect(201);
    const investorDeletion = (
      await request(app).get("/api/admin/deletions").set(call(a)).expect(200)
    ).body.items.find((item: any) => item.userId === i.user.id);
    assert.ok(investorDeletion);
    await request(app)
      .patch(`/api/admin/deletions/${investorDeletion.id}`)
      .set(call(a))
      .send({
        decision: "REJECT",
        reason: "Pedido de teste recusado para manter a conta.",
      })
      .expect(200);
    await request(app)
      .post("/api/account/deletion")
      .set(call(st))
      .send({ reason: "Solicitação de teste para exclusão imediata." })
      .expect(201);
    const startupDeletion = (
      await request(app).get("/api/admin/deletions").set(call(a)).expect(200)
    ).body.items.find((item: any) => item.userId === s.user.id);
    assert.ok(startupDeletion);
    await request(app)
      .patch(`/api/admin/deletions/${startupDeletion.id}`)
      .set(call(a))
      .send({
        decision: "APPROVE",
        reason: "Aprovação de teste para exclusão definitiva.",
      })
      .expect(200);
    assert.equal(await db.user.findUnique({ where: { id: s.user.id } }), null);
    const auditActions = (
      await db.auditLog.findMany({
        where: {
          actorId: admin.id,
          targetId: { in: [s.user.id, i.user.id] },
        },
        select: { action: true },
      })
    ).map((entry) => entry.action);
    assert.ok(auditActions.includes("account.approved"));
    assert.ok(auditActions.includes("account.banned"));
    assert.ok(auditActions.includes("account.restored"));
    assert.ok(auditActions.includes("account.deletion.rejected"));
    assert.ok(auditActions.includes("account.deletion.approved"));
    await request(app).post("/api/auth/logout").set(call(it)).expect(204);
    await request(app).get("/api/auth/me").set(call(it)).expect(401);
  } finally {
    await db.auditLog.deleteMany({
      where: { actorId: { in: ids }, targetId: { in: profileIds } },
    });
    await db.user.deleteMany({
      where: { id: { in: ids }, email: { endsWith: "@integration.test" } },
    });
    await db.$disconnect();
  }
});
