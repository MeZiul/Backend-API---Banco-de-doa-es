FROM node:24-alpine AS build

ARG NODE_ENV=production
ENV NODE_ENV=${NODE_ENV}

WORKDIR /node-app

# A geração do Prisma Client precisa do CLI de desenvolvimento, mas acontece
# durante o build e não quando o processo da API inicia.
COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY prisma.config.ts ./
COPY prisma ./prisma
RUN npm run prisma:generate

COPY . .

# O Compose local aplica migrations com a Prisma CLI e continua usando scripts
# npm; esse target é somente para desenvolvimento. O target runtime abaixo é o
# estágio final padrão das imagens de produção.
FROM build AS development
CMD ["npm", "start"]

# Não leve a suíte de testes para o estágio de runtime.
FROM build AS production-source
RUN rm -rf -- /node-app/src/tests

# Dependências de produção num estágio próprio. O pull na VM cai em camadas grandes
# (connection reset no registry), então a imagem leva só o necessário e em pedaços:
# - sem cache do npm;
# - sem Prisma CLI/Studio/PGlite e sem o código do Scalar além do bundle de /docs
#   (scripts/podar-node-modules.mjs segue o package-lock e remove o que o runtime não alcança);
# - pacotes grandes movidos para /camadas e copiados um a um (camadas menores).
FROM node:24-alpine AS deps
WORKDIR /node-app
COPY package.json package-lock.json scripts/podar-node-modules.mjs ./
RUN npm ci --omit=dev     && npm cache clean --force     && node podar-node-modules.mjs     && mkdir -p /camadas     && for pacote in @prisma @scalar @img @aws-sdk @smithy; do mv "node_modules/$pacote" /camadas/; done

FROM node:24-alpine AS runtime

ENV NODE_ENV=production
WORKDIR /node-app

COPY package.json package-lock.json ./
COPY --from=deps /camadas/@prisma ./node_modules/@prisma
COPY --from=deps /camadas/@scalar ./node_modules/@scalar
COPY --from=deps /camadas/@img ./node_modules/@img
COPY --from=deps /camadas/@aws-sdk ./node_modules/@aws-sdk
COPY --from=deps /camadas/@smithy ./node_modules/@smithy
COPY --from=deps /node-app/node_modules ./node_modules

# Copia o cliente gerado para a mesma plataforma Alpine/Node da imagem final.
COPY --from=build /node-app/node_modules/.prisma ./node_modules/.prisma

COPY --from=build /node-app/package.json ./package.json
COPY --from=build /node-app/server.js ./server.js
COPY --from=production-source /node-app/src ./src
# This exact collection is read by the Postman docs route at runtime.
COPY --from=build /node-app/documentacao/postman/API-DOAI-FLUXO-PRINCIPAL.postman_collection.json ./documentacao/postman/API-DOAI-FLUXO-PRINCIPAL.postman_collection.json

# Verifica a árvore final depois da instalação e da cópia do cliente gerado.
# Não instancia PrismaClient nem tenta conexão com banco.
# O Prisma CLI pode permanecer como peer opcional; o entrypoint de runtime não o invoca.
RUN test -f node_modules/.prisma/client/index.js \
    && test ! -d node_modules/jest \
    && test ! -d node_modules/babel-jest \
    && test ! -d node_modules/@jest/globals \
    && test ! -d node_modules/supertest \
    && test ! -d node_modules/cross-env \
    && test ! -d node_modules/@babel/preset-env \
    && node --input-type=module -e 'import { Prisma, PrismaClient } from "@prisma/client"; import { PrismaPg } from "@prisma/adapter-pg"; import sharp from "sharp"; import { createRequire } from "node:module"; import path from "node:path"; import { statSync } from "node:fs"; import { verificarTodasParidades } from "./src/utils/verificarParidadeSchemas.js"; import { buildWebCollection } from "./src/postman/collection.js"; import { registerApiReference } from "./src/docs/scalar.js"; const expected = ["Usuario", "Administracao", "Avaliacao", "Categoria", "Denuncia", "Interesse", "ItemDoacao", "Notificacao"]; const models = Prisma.dmmf.datamodel.models.map(({ name }) => name); if (expected.some((name) => !models.includes(name))) throw new Error("Generated Prisma Client does not match the expected schema models"); verificarTodasParidades(); if (typeof PrismaClient !== "function" || typeof PrismaPg !== "function") throw new Error("Prisma runtime imports are unavailable"); if (typeof sharp !== "function" || !sharp.versions?.sharp) throw new Error("sharp runtime load failed"); const require = createRequire(import.meta.url); const scalar = path.join(path.dirname(require.resolve("@scalar/api-reference")), "browser", "standalone.js"); if (typeof registerApiReference !== "function" || !statSync(scalar).isFile()) throw new Error("Scalar runtime asset is missing"); const requests = buildWebCollection().requests.length; if (requests !== 27) throw new Error("Postman runtime collection is incomplete"); console.log(JSON.stringify({ prismaVersion: Prisma.prismaVersion.client, prismaModels: models.length, parityModels: expected.length, collectionRequests: requests, sharpLoaded: true, scalarBundlePresent: true, databaseConnectionAttempted: false }));'

RUN mkdir -p /node-app/logs /node-app/uploads \
    && chown -R node:node /node-app/logs /node-app/uploads

USER node
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=4 \
    CMD node -e 'fetch("http://127.0.0.1:" + (process.env.APP_PORT || "7340") + "/health").then(res => process.exit(res.ok ? 0 : 1), () => process.exit(1))'

EXPOSE 7340
CMD ["node", "server.js"]
