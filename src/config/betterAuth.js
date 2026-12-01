import "dotenv/config";
import bcrypt from "bcryptjs";
import { betterAuth } from "better-auth";
import { createSessionStatusGuard } from "./sessionStatusGuard.js";
import { preencherIssuerDaConta } from "./accountIssuer.js";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { bearer } from "better-auth/plugins";
import MailService from "../infra/MailService.js";
import { getPrisma } from "./prisma.js";

const SESSION_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60;
const SESSION_UPDATE_AGE_SECONDS = 24 * 60 * 60;
const CREDENTIAL_ISSUER = "local:credential";
const CREDENTIAL_PROVIDER = "credential";
const GOOGLE_ISSUER = "https://accounts.google.com";
const GOOGLE_PROVIDER = "google";

function getBaseUrl() {
  return (
    process.env.BETTER_AUTH_URL ||
    process.env.BASE_URL ||
    `http://localhost:${process.env.APP_PORT || 7340}`
  ).replace(/\/$/, "");
}

function getSecret() {
  const secret = process.env.BETTER_AUTH_SECRET;

  if (!secret) {
    throw new Error(
      "BETTER_AUTH_SECRET não foi definida. Configure um segredo aleatório com pelo menos 32 caracteres.",
    );
  }

  return secret;
}

function getTrustedOrigins() {
  const configured = (process.env.BETTER_AUTH_TRUSTED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return [...new Set([getBaseUrl(), process.env.FRONTEND_URL, ...configured].filter(Boolean))];
}
function lerLimite(variavel, padrao) {
  const valor = Number(process.env[variavel]);

  return Number.isSafeInteger(valor) && valor > 0 ? valor : padrao;
}

const mailService = new MailService();

export const auth = betterAuth({
  appName: "DoaI",
  baseURL: getBaseUrl(),
  basePath: "/api/auth",
  secret: getSecret(),
  trustedOrigins: getTrustedOrigins(),
  disabledPaths: [
    "/sign-up/email",
    "/request-password-reset",
    "/reset-password",
    "/change-password",
    "/change-email",
    "/update-user",
    "/delete-user",
  ],
  database: prismaAdapter(getPrisma(), {
    provider: "postgresql",
    transaction: true,
  }),
  account: {
    additionalFields: {
      issuer: {
        type: "string",
        required: false,
        input: false,
      },
    },
  },
  databaseHooks: {
    account: {
      create: {
        before: preencherIssuerDaConta,
      },
    },
    session: {
      create: {
        before: createSessionStatusGuard(),
      },
    },
    account: {
      create: {
        before: async (account) => {
          if (account.providerId === CREDENTIAL_PROVIDER) {
            return {
              data: {
                ...account,
                issuer: CREDENTIAL_ISSUER
              }
            };
          }

          if (account.providerId === GOOGLE_PROVIDER) {
            return {
              data: {
                ...account,
                issuer: GOOGLE_ISSUER
              }
            };
          }
        }
      }
    }
  },
  account: {
    additionalFields: {
      issuer: {
        type: "string",
        required: false,
        input: false
      }
    }
  },
  user: {
    modelName: "usuario",
    fields: {
      name: "nome",
      emailVerified: "email_verificado",
      image: "foto_perfil",
      createdAt: "data_cadastro",
      updatedAt: "data_atualizacao",
    },
    additionalFields: {
      cpf: {
        type: "string",
        required: false,
        input: false
      },
      telefone: {
        type: "string",
        required: false,
        input: false
      },
      cidade: {
        type: "string",
        required: false,
        input: false
      },
      uf: {
        type: "string",
        required: false,
        input: false
      },
      bio: {
        type: "string",
        required: false,
        input: false
      },
      cadastro_completo: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false
      }
    }
  },
  emailAndPassword: {
    enabled: true,
    autoSignIn: false,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    password: {
      hash: (password) => bcrypt.hash(password, 12),
      verify: ({ hash, password }) => bcrypt.compare(password, hash),
    },
    sendResetPassword: async ({ user, token }) => {
      await mailService.enviarLinkRecuperacao({ email: user.email, token });
    },
  },
  rateLimit: {
    enabled: process.env.RATE_LIMIT_ATIVO !== "false",
    customRules: {
      "/sign-in/email": {
        window: 10,
        max: lerLimite("AUTH_SIGN_IN_RATE_LIMIT", 3)
      }
    }
  },
  session: {
    expiresIn: SESSION_EXPIRES_IN_SECONDS,
    updateAge: SESSION_UPDATE_AGE_SECONDS,
  },
  advanced: {
    ipAddress: { ipAddressHeaders: ["x-doai-ip"] },
    useSecureCookies: process.env.NODE_ENV === "production",
    database: { generateId: "uuid" },
  },
  // Limitador próprio do Better Auth: mesmo interruptor dos demais e contado por visitante
  // (x-doai-ip é regravado pela API a partir de req.ip, então não dá para forjar).
  rateLimit: {
    enabled: process.env.RATE_LIMIT_ATIVO !== "false",
    window: 60,
    max: 600,
    customRules: {
      "/sign-in/*": { window: 60, max: 30 },
      "/sign-up/*": { window: 60, max: 30 },
      "/request-password-reset": { window: 60, max: 10 },
    },
  },
  plugins: [bearer()],
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      disableSignUp: false,
      disableImplicitSignUp: true
    }
  }
});

export { SESSION_EXPIRES_IN_SECONDS };
