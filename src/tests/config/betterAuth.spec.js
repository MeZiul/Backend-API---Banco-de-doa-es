import { expect, jest, test } from "@jest/globals";
import MailService from "../../infra/MailService.js";
import logger from "../../utils/logger.js";
import { preencherIssuerDaConta } from "../../config/accountIssuer.js";

jest.mock("better-auth", () => ({ betterAuth: (options) => ({ options }) }));
jest.mock("better-auth/api", () => ({
  APIError: class extends Error {},
  createAuthMiddleware: (handler) => handler,
}));
jest.mock("better-auth/adapters/prisma", () => ({ prismaAdapter: () => ({}) }));
jest.mock("better-auth/plugins", () => ({ bearer: () => ({}) }));
jest.mock("../../config/prisma.js", () => ({ getPrisma: () => ({}) }));

test("usa o hook de issuer e respeita a configuração do limite de login", async () => {
  jest.replaceProperty(process, "env", { ...process.env, AUTH_SIGN_IN_RATE_LIMIT: "55", RATE_LIMIT_ATIVO: "false" });
  const { auth } = await import("../../config/betterAuth.js");

  expect(auth.options.databaseHooks.account.create.before).toBe(preencherIssuerDaConta);
  expect(auth.options.rateLimit).toEqual({
    enabled: false,
    window: 60,
    max: 600,
    customRules: {
      "/sign-in/*": { window: 60, max: 55 },
      "/sign-up/*": { window: 60, max: 30 },
      "/request-password-reset": { window: 60, max: 10 },
    },
  });
});

test("o reset retorna enquanto o SMTP está pendente e registra falha sem dados da conta", async () => {
  let rejeitar;
  const envio = new Promise((_resolver, reject) => { rejeitar = reject; });
  const enviar = jest.spyOn(MailService.prototype, "enviarLinkRecuperacao").mockReturnValue(envio);
  const warn = jest.spyOn(logger, "warn").mockImplementation(() => {});
  const { auth } = await import("../../config/betterAuth.js");

  const retorno = auth.options.emailAndPassword.sendResetPassword({
    user: { email: "conta@example.test" }, token: "token-teste",
  });
  expect(retorno).toBeUndefined();
  expect(enviar).toHaveBeenCalledWith({ email: "conta@example.test", token: "token-teste" });
  rejeitar(new Error("falha no transporte"));
  await envio.catch(() => {});
  expect(warn).toHaveBeenCalledWith("Falha no envio do e-mail de recuperação de senha.");
});
