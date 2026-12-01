# Backend API - Banco de Doações (DoaI)

API backend do projeto acadêmico DoaI, construída com Node.js/Express e persistência relacional em **PostgreSQL + Prisma ORM**.

> A camada MongoDB/Mongoose foi removida em 18/08/2026. O contrato HTTP foi preservado sempre que possível, inclusive o campo `_id` nas respostas. Os IDs novos são UUIDs gerados pelo Prisma.

## Stack

- Node.js 22.12+ na linha 22 ou Node 24 (Docker usa Node 24; Scalar exige Node 22+)
- Express 5
- PostgreSQL 18
- Prisma ORM 7
- `@prisma/adapter-pg` + `pg`
- Better Auth 1.7 com sessões persistidas e Bearer plugin
- BcryptJS
- Zod 4 para Better Auth e alias Zod 3 para os schemas legados da API
- Jest + Supertest
- Scalar local para a referência interativa; OpenAPI 3 gerado por swagger-jsdoc
- Winston

## Estrutura de persistência

```text
routes
  -> controllers
    -> services
      -> repositories
        -> Prisma Client
          -> PostgreSQL
```

O schema fica em `prisma/schema.prisma` e as migrations em `prisma/migrations/`.

Entidades relacionais principais:

- `Usuario`
- `Categoria`
- `ItemDoacao`
- `FotoItemDoacao`
- `Interesse`
- `Avaliacao`
- `Denuncia`
- `Administracao`
- `Notificacao`
- `Account`
- `Session`
- `Verification`

`ItemDoacao.fotos[]`, antes embutido no MongoDB, virou a relação `ItemDoacao 1:N FotoItemDoacao`.

A referência polimórfica de `Administracao.alvo_id` foi normalizada em três FKs opcionais (`alvo_usuario_id`, `alvo_item_id`, `alvo_denuncia_id`) protegidas por `CHECK` no PostgreSQL. A API continua expondo `alvo_id`/`alvo_model` pela camada de compatibilidade do repository.

## Pré-requisitos

### Caminho recomendado

- Docker Desktop / Docker Engine com Compose
- Node.js `^22.12` ou `^24` e npm, caso a API seja executada fora do container

## Configuração inicial

Crie o `.env` a partir do exemplo.

Windows CMD:

```bat
copy .env.example .env
```

PowerShell:

```powershell
Copy-Item .env.example .env
```

Linux/macOS/Git Bash:

```bash
cp .env.example .env
```

O `.env.example` contém apenas valores locais/placeholder. Não versione credenciais reais.

Para autenticação, defina obrigatoriamente:

- `BETTER_AUTH_SECRET`: segredo aleatório exclusivo com pelo menos 32 caracteres;
- `BETTER_AUTH_URL`: origem pública da API, sem `/docs` e sem barra final;
- `BETTER_AUTH_TRUSTED_ORIGINS`: origens permitidas separadas por vírgula.

As credenciais ficam em `Account`, as sessões revogáveis em `Session` e os tokens temporários de recuperação em `Verification`. As rotas protegidas recebem o token opaco de sessão no header `Authorization: Bearer <token>`. Não é JWT e não deve ser decodificado pelo cliente.

## Opção A - tudo em Docker

Esta é a forma mais simples para validar a branch após o clone:

```bash
docker compose up --build -d
```

O container da API aguarda o PostgreSQL ficar saudável, aplica as migrations com `prisma migrate deploy` e inicia o servidor.

O Compose usa explicitamente o alvo `development` do Dockerfile e mantém esse fluxo para desenvolvimento. A imagem padrão do Dockerfile usa o alvo final `runtime`: ela leva o Prisma Client gerado durante o build e inicia com `node server.js`, sem executar migrations ao subir. O Prisma CLI pode permanecer instalado como peer opcional da árvore de runtime, mas não é invocado no entrypoint. Em produção, aplique as migrations como uma etapa explícita do processo de deploy da VM antes de ativar a nova imagem.

O Compose publica a porta interna `7340` na porta definida por `API_HOST_PORT`. O valor padrão do exemplo é `7340`, portanto o desenvolvimento local continua usando `http://localhost:7340`.

URLs padrão:

- API: `http://localhost:7340`
- Scalar: `http://localhost:7340/docs`
- OpenAPI JSON: `http://localhost:7340/docs.json`
- PostgreSQL: `localhost:5432`
- PostgreSQL exclusivo de testes: `localhost:5433`

Em uma VM que recebe HTTP somente pela porta 80 e fica atrás de um gateway reverso, mantenha `API_HOST_PORT=80` e `TRUST_PROXY_HOPS=1` no `.env` da VM. Para atualizar a imagem, use o pipeline descrito abaixo.

Nesse cenário, o mapeamento efetivo é `80:7340`: a porta 80 do host encaminha as requisições para a porta 7340 onde o Node.js escuta dentro do container. Não use `80:80` sem também alterar a porta interna da aplicação.

`TRUST_PROXY_HOPS=1` informa ao Express que existe um proxy reverso entre o cliente e a API. Isso permite que os rate limiters usem o IP encaminhado pelo gateway. Mantenha `0` quando a aplicação for acessada diretamente, sem proxy confiável.

Para acompanhar os logs:

```bash
docker compose logs -f api
```

Para parar:

```bash
docker compose down
```

Para apagar também os dados locais do PostgreSQL:

```bash
docker compose down -v
```

## CI/CD do backend

- MRs para `dev` ou `main` executam `npm ci` e `npm test` com Node 24.
- Push na `main` publica a imagem e executa o deploy com os componentes da disciplina.
- Configure no GitLab `_IMAGEM_DOCKER_BACKEND`, `_DOCKER_AUTH_CONFIG`, `_SSH_PRIVATE_KEY`, `_SSH_CONNECTION_URL` e `_SSH_DEPLOY_DIR`.
- Na VM, inclua `docker-compose.production.yml` por último no `COMPOSE_FILE` e preserve o projeto e os volumes do Compose. Defina `IMAGEM_DOCKER_BACKEND`, `DATABASE_URL`, `POSTGRES_USER`, `POSTGRES_PASSWORD` e `POSTGRES_DB` no `.env` da pasta de deploy. As credenciais devem corresponder ao banco existente. O overlay de produção retira a publicação da porta do PostgreSQL.
- Mantenha `API_HOST_BIND=127.0.0.1` quando o proxy estiver na mesma VM. Se o proxy ou o frontend acessarem a API de outra VM, confira a topologia e defina o IP privado da interface em `API_HOST_BIND`. Configure `TRUST_PROXY_IPS` com os IPs dos proxies confiáveis.
- Antes de implantar, confira a propriedade de `logs/` e `uploads/` nos volumes graváveis. O runtime usa UID/GID `1000:1000`. Ajuste com `chown -R 1000:1000` somente nos caminhos verificados desses volumes, se necessário.
- Crie `SSH_KNOWN_HOSTS` como variável protegida no GitLab, de preferência do tipo File. Use a chave de host confirmada por um canal confiável para o host de `_SSH_CONNECTION_URL`. O deploy exige essa chave e usa `docker compose up --wait`, que espera o healthcheck HTTP da API.
- Antes da primeira publicação, confirme que o Docker da VM tem acesso ao registry. Aplique migrations separadamente quando necessário.

## Opção B - PostgreSQL no Docker e API no host

Suba os bancos de desenvolvimento e de teste:

```bash
docker compose up -d postgres postgres-test
```

Instale as dependências:

```bash
npm ci
```

Os scripts `dev`, `start`, `test` e `test:coverage` geram o Prisma Client antes de executar. O comando manual `npm run prisma:generate` continua disponível após alterações no schema.

Aplique todas as migrations pendentes:

```bash
npm run db:migrate:deploy
```

Opcionalmente carregue a massa de demonstração:

```bash
npm run db:seed
```

Inicie em modo desenvolvimento:

```bash
npm run dev
```

## Seed

O seed foi portado para Prisma/PostgreSQL e mantém os usuários e cenários de demonstração do projeto.

```bash
npm run db:seed
```

Credenciais padrão de desenvolvimento:

- Administrador: `admin@doai.com` / valor de `ADMIN_SENHA` (por padrão `Admin@123`)
- Usuário comum: `carlos@email.com` / `Senha@123`
- Usuário suspenso: `roberto@email.com` / `Senha@123`
- Usuário inativo: `inativo@doai.com` / `Senha@123`

O seed **limpa e recria a massa local**. Não execute contra um banco que contenha dados que você queira preservar.

O seed cria cada usuário de domínio e sua credencial Better Auth correspondente. As senhas são armazenadas exclusivamente como hash bcrypt em `Account.password`.

A migração atual cria o schema PostgreSQL, mas não transfere registros de uma instalação MongoDB antiga. Para este projeto acadêmico, os dados locais são descartáveis e a massa oficial de desenvolvimento é recriada pelo seed.

## Prisma

Comandos principais:

```bash
npm run prisma:generate
npm run db:validate
npm run db:migrate:deploy
npm run db:migrate:dev
npm run db:seed
npm run db:studio
```

### Ao alterar o schema durante o desenvolvimento

1. Edite `prisma/schema.prisma`.
2. Com o PostgreSQL local ativo, execute:

```bash
npm run db:migrate:dev -- --name descricao_da_mudanca
```

3. Revise o SQL gerado em `prisma/migrations/`.
4. Execute os testes antes do commit.
5. Versione **schema + migration + código** juntos.

A migration inicial contém índices parciais e `CHECK constraints` adicionados em SQL para preservar regras que eram condicionais no MongoDB. Não remova esses trechos sem revisar as regras de negócio.

## Testes

Testes unitários/HTTP:

```bash
npm test
```

Cobertura:

```bash
npm run test:coverage
```

Validação estática específica da migração:

```bash
node scripts/validate-migration-static.mjs
```

Integração do Better Auth com PostgreSQL: prepare um banco descartável chamado `doai_integration_test`, aplique as migrations com `DATABASE_URL` apontando para ele e execute `npm run test:integration` com `TEST_DATABASE_URL` apontando para o mesmo banco. O teste usa usuário e entregador de e-mail sintéticos. O app, o Better Auth e a persistência são reais.

Testes sem dependência externa da camada de compatibilidade Mongo -> Prisma:

```bash
node --test scripts/prisma-compat.test.mjs
```

## Autenticação

Os contratos públicos do DoaI foram preservados:

- `POST /usuario`: cadastro validado pelas regras de negócio do projeto;
- `POST /auth/login`: retorna `{ token, usuario }`;
- `POST /auth/logout`: revoga a sessão atual no PostgreSQL;
- `POST /auth/refresh-token`: rotaciona o token atual e invalida imediatamente o anterior;
- `POST /auth/esqueci-senha` e `PUT /auth/redefinir-senha`: recuperação com tokens temporários do Better Auth.

O frontend usa o SDK Better Auth nos endpoints nativos `/api/auth/sign-up/email`, `/api/auth/sign-in/email`, `/api/auth/get-session`, `/api/auth/sign-out`, `/api/auth/request-password-reset` e `/api/auth/reset-password`. A configuração e os hooks da API mantêm as regras de CPF, senha, situação da conta e autorização do domínio. As rotas listadas acima continuam disponíveis para compatibilidade com a coleção Postman.

## Ambiente de testes E2E — Cypress

O projeto disponibiliza um ambiente isolado para testes E2E, evitando interferências nos dados da aplicação principal.

### Configuração do ambiente

| Serviço | Porta | Banco de dados |
|---|---|---|
| API principal | 7340 | doai |
| API de testes | 7341 | doai_test |
| PostgreSQL principal | 5432 | doai |
| PostgreSQL de testes | 5433 | doai_test |
| Frontend | 5173 | — |

### Variáveis de ambiente

Configure no `.env` do backend:

```env
CYPRESS_USER_PASSWORD=<senha-dos-usuarios-qa>
CYPRESS_ADMIN_PASSWORD=<senha-do-administrador-qa>
```

### Inicialização

```bash
docker compose --profile cypress up -d --build api-test
docker compose exec api-test npm run seed:cypress
```

### Usuários de testes

| Usuário | E-mail | Perfil |
|---|---|---|
| Denunciante | denunciante@example.test | USUARIO |
| Denunciado | denunciado@example.test | USUARIO |
| Doador | doador@example.test | USUARIO |
| Interessado | interessado@example.test | USUARIO |
| Administrador | admin@example.test | ADMINISTRADOR |

### Configuração do frontend

Crie o arquivo `cypress.env.json` com base no `cypress.env.example.json`, utilizando as mesmas credenciais configuradas no backend.

Inicialize o frontend apontando para a API de testes:

```bash
API_INTERNAL_URL=http://localhost:7341 \
NEXT_PUBLIC_API_URL=http://localhost:7341 \
DEV_LOGIN_EMAIL="" \
DEV_LOGIN_SENHA="" \
npm run dev
```

### Execução dos testes

```bash
npx cypress run --browser chrome --spec "cypress/e2e/perfil/pessoa-sintetica.cy.ts,cypress/e2e/perfil/minhas-denuncias.cy.ts"
```

### Segurança e isolamento

- O seed Cypress somente pode ser executado no banco `doai_test`, mediante autorização explícita.
- Os limitadores de requisições são desativados exclusivamente no serviço `api-test` para os testes funcionais.
- Os arquivos contendo credenciais não devem ser versionados.
- O seed de demonstração é independente do seed Cypress e realiza uma limpeza integral do banco selecionado.
- Os testes específicos de Rate Limiting devem ser realizados com os limitadores ativos.

## Compatibilidade de IDs

Novos registros usam UUID. Para não quebrar fixtures e integrações antigas durante a transição, os validators aceitam temporariamente:

- UUID;
- ObjectId legado com 24 caracteres hexadecimais.

A persistência PostgreSQL usa os UUIDs reais. A camada de repository converte o `id` do Prisma para `_id` nas respostas legadas da API.

Quando o frontend estiver totalmente estabilizado, o grupo pode decidir em uma mudança separada se deseja padronizar o contrato HTTP em `id` e remover a aceitação de ObjectId legado.

## Documentação da API

Contrato vigente:

- [Contratos e requisitos atuais](./documentacao/contratos-requisitos-atuais.md): comportamento HTTP, autorização e persistência.
- `/docs`: Scalar com bundle instalado localmente, sem CDN, fontes externas, proxy, telemetria ou persistência de autorização.
- `/docs.json`: mesmo OpenAPI 3 consumido pela interface; download importável por clientes HTTP.
- `src/docs/paths/` define as operações; os schemas de escrita em `src/docs/schemas/currentContracts.js` derivam dos validators Zod. Regras de serviço e refinamentos condicionais continuam descritos em texto.
- `OPENAPI_DEV_URL` e `OPENAPI_PROD_URL` configuram servidores opcionais. Sem configuração, o cliente usa a origem da API (`/`). Substituem os antigos nomes `SWAGGER_*`.

Referências funcionais históricas (reconciliar com o contrato vigente):

- [Documentação da API Banco de Doação](./documentacao/Documenta%C3%A7%C3%A3o_da_api_Banco_de_Doa%C3%A7%C3%A3o.md)
- [Especificação API REST DoaI](./documentacao/Especificacao_API_REST_DoaI.html)

Rotas:

- [Autenticação](./documentacao/rotas/rotas-autenticacao.md)
- [Migração para Better Auth](./documentacao/migracao-better-auth.md)
- [Administração](./documentacao/rotas/rotas-administracao.md)
- [Interesse](./documentacao/rotas/rotas-interesse.md)
- [Denúncia](./documentacao/rotas/rotas-denuncia.md)
- [Avaliação](./documentacao/rotas/rotas-avaliacao.md)
- [Usuário](./documentacao/rotas/rotas-usuario.md)

Alguns documentos de milestone preservam referências históricas a MongoDB/Mongoose porque descrevem o estado anterior do projeto. Para configuração e execução atuais, este README é a fonte operacional de verdade.

## Scripts

| Script | Função |
|---|---|
| `npm run dev` | inicia a API com Node em modo watch |
| `npm start` | inicia a API com Node |
| `npm test` | executa a suíte Jest |
| `npm run test:coverage` | executa Jest com cobertura |
| `npm run prisma:generate` | gera Prisma Client |
| `npm run db:validate` | valida `schema.prisma` |
| `npm run db:migrate:deploy` | aplica migrations existentes |
| `npm run db:migrate:dev` | cria/aplica nova migration em desenvolvimento |
| `npm run db:seed` | executa o seed configurado no Prisma |
| `npm run db:studio` | abre Prisma Studio |

## Observação de segurança

O antigo arquivo `.env EXAMPLE` foi substituído por `.env.example` sanitizado. Se alguma credencial real chegou a ser versionada anteriormente no repositório, ela deve ser rotacionada no serviço correspondente, pois removê-la do commit atual não a remove do histórico Git.
