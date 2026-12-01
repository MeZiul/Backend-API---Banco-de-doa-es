import { randomInt, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, test } from "@jest/globals";
import request from "supertest";
import { disconnectPrisma, getPrisma } from "../../config/prisma.js";
import MailService from "../../infra/MailService.js";

const banco = process.env.TEST_DATABASE_URL && new URL(process.env.TEST_DATABASE_URL);
if (!banco || banco.pathname !== "/doai_integration_test") {
  throw new Error("Defina TEST_DATABASE_URL para o PostgreSQL descartável doai_integration_test.");
}

const origin = "http://localhost:7340";
const email = `integracao-${randomUUID()}@example.test`;
const senhaAtual = "Original@123";
const novaSenha = "Aa1!" + "a".repeat(68);
let api;
let usuarioId;
let tokenRecuperacao;
const enviarEmailOriginal = MailService.prototype.enviarLinkRecuperacao;

function gerarCPF() {
  const numeros = String(randomInt(100_000_000, 999_999_999)).split("").map(Number);
  for (const peso of [10, 11]) {
    const resto = numeros.reduce((soma, digito, i) => soma + digito * (peso - i), 0) % 11;
    numeros.push(resto < 2 ? 0 : 11 - resto);
  }
  return numeros.join("");
}

beforeAll(async () => {
  Object.assign(process.env, {
    BETTER_AUTH_SECRET: "segredo-sintetico-de-integracao-doai-sem-uso-em-producao",
    BETTER_AUTH_URL: origin,
    FRONTEND_URL: origin,
    LOG_ENABLED: "false",
    RATE_LIMIT_ATIVO: "true",
    RATE_LIMIT_IPS_LIVRES: "",
    TRUST_PROXY_IPS: "127.0.0.1,::1",
    AUTH_SIGN_IN_RATE_LIMIT: "4",
  });
  MailService.prototype.enviarLinkRecuperacao = async ({ token }) => { tokenRecuperacao = token; return { ok: true }; };
  const { default: app } = await import("../../app.js");
  api = request(app);
});

afterAll(async () => {
  try {
    if (usuarioId) await getPrisma().usuario.delete({ where: { id: usuarioId } });
    if (tokenRecuperacao) await getPrisma().verification.deleteMany({ where: { identifier: `reset-password:${tokenRecuperacao}` } });
  } finally {
    MailService.prototype.enviarLinkRecuperacao = enviarEmailOriginal;
    await disconnectPrisma();
  }
});

const nativo = (path, body) => api.post(`/api/auth/${path}`).set("Origin", origin).send(body);

function cookies(resposta) {
  return resposta.headers["set-cookie"].map((linha) => linha.split(";")[0]).join("; ");
}

test("cadastro, issuer, login e recuperação nativa revogam a sessão anterior de verdade", async () => {
  const cadastro = await api.post("/usuario").send({ nome: "Pessoa de integração", email, cpf: gerarCPF(),
    cidade: "Vilhena", uf: "RO", senha: senhaAtual });
  expect(cadastro.status).toBe(201);
  usuarioId = cadastro.body.data._id;
  const conta = await getPrisma().account.findFirst({ where: { userId: usuarioId }, select: { issuer: true, providerId: true } });
  expect(conta).toEqual({ issuer: "local:credential", providerId: "credential" });

  const login = await nativo("sign-in/email", { email, password: senhaAtual });
  expect(login.status).toBe(200);
  const sessaoAntiga = cookies(login);
  expect((await api.get("/perfil").set("Cookie", sessaoAntiga)).status).toBe(200);

  expect((await nativo("request-password-reset", { email })).status).toBe(200);
  expect(typeof tokenRecuperacao).toBe("string");
  for (const newPassword of ["senhafraca", "Aa1!" + "é".repeat(35)]) {
    expect((await nativo("reset-password", { token: tokenRecuperacao, newPassword })).status).toBe(400);
  }
  expect((await nativo("reset-password", { token: tokenRecuperacao, newPassword: novaSenha })).status).toBe(200);
  expect((await api.get("/perfil").set("Cookie", sessaoAntiga)).status).toBe(498);
  expect((await nativo("sign-in/email", { email, password: senhaAtual })).status).toBe(401);
  expect((await nativo("sign-in/email", { email, password: novaSenha })).status).toBe(200);
});

test("Better Auth efetivamente retorna 413 e limita login no request seguinte ao teto", async () => {
  const login = (password) => api.post("/api/auth/sign-in/email")
    .set("Origin", origin).set("X-Forwarded-For", "192.0.2.214")
    .send({ email: "limite@example.test", password });
  expect((await login("a".repeat(64 * 1024))).status).toBe(413);
  for (let i = 0; i < 4; i += 1) {
    expect((await login("Errada@123")).status).toBe(401);
  }
  expect((await login("Errada@123")).status).toBe(429);
});
