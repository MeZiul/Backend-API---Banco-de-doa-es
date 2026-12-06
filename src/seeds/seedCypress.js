import "dotenv/config";
import bcrypt from "bcryptjs";
import { getPrisma, getDatabaseUrl, disconnectPrisma } from "../config/prisma.js";
import { gerarCpf } from "./helpers/cpf.js";

const ISSUER = "local:credential";
const PROVIDER = "credential";

const USUARIOS_CYPRESS = [
    {
        nome: "Denunciante QA Cypress",
        email: "denunciante@example.test",
        baseCpf: "910000001",
        perfil: "USUARIO"
    },
    {
        nome: "Denunciado QA Cypress",
        email: "denunciado@example.test",
        baseCpf: "910000002",
        perfil: "USUARIO"
    },
    {
        nome: "Doador QA Cypress",
        email: "doador@example.test",
        baseCpf: "910000003",
        perfil: "USUARIO"
    },
    {
        nome: "Interessado QA Cypress",
        email: "interessado@example.test",
        baseCpf: "910000004",
        perfil: "USUARIO"
    },
    {
        nome: "Administrador QA Cypress",
        email: "admin@example.test",
        baseCpf: "910000005",
        perfil: "ADMINISTRADOR"
    }
];

const CATEGORIAS_CYPRESS = [
    {
        nome: "Roupas QA",
        descricao: "Categoria de roupas para testes Cypress.",
        ordem: 1,
        ativo: true
    },
    {
        nome: "Eletrônicos QA",
        descricao: "Categoria de eletrônicos para testes Cypress.",
        ordem: 2,
        ativo: true
    },
    {
        nome: "Móveis QA",
        descricao: "Categoria de móveis para testes Cypress.",
        ordem: 3,
        ativo: true
    },
    {
        nome: "Livros QA",
        descricao: "Categoria de livros para testes Cypress.",
        ordem: 4,
        ativo: true
    }
];

function validarAmbiente() {
    const banco = new URL(getDatabaseUrl());

    const hostsPermitidos = [
        "localhost",
        "127.0.0.1",
        "postgres-test"
    ];

    if (
        process.env.ALLOW_CYPRESS_SEED !== "true" ||
        !hostsPermitidos.includes(banco.hostname) ||
        banco.pathname !== "/doai_test"
    ) {
        throw new Error("O seed Cypress somente pode ser executado no banco local doai_test.");
    }

    if (!process.env.CYPRESS_USER_PASSWORD) {
        throw new Error("Defina CYPRESS_USER_PASSWORD antes de executar o seed.");
    }

    if (!process.env.CYPRESS_ADMIN_PASSWORD) {
        throw new Error("Defina CYPRESS_ADMIN_PASSWORD antes de executar o seed.");
    }
}

async function seedCypress() {
    validarAmbiente();

    const prisma = getPrisma();

    const senhaHash = await bcrypt.hash(process.env.CYPRESS_USER_PASSWORD, 12);

    const adminHash = await bcrypt.hash(process.env.CYPRESS_ADMIN_PASSWORD, 12);

    await prisma.$transaction(async (tx) => {
        // Prepara as categorias utilizadas nos testes Cypress
        for (const dados of CATEGORIAS_CYPRESS) {
            const categoria = await tx.categoria.upsert({
                where: {
                    nome: dados.nome
                },
                create: dados,
                update: {
                    descricao: dados.descricao,
                    ordem: dados.ordem,
                    ativo: true
                }
            });

            console.log(`[QA] Categoria preparada: ${categoria.nome}`);
        }

        // Prepara os usuários utilizados nos testes Cypress
        for (const dados of USUARIOS_CYPRESS) {
            const cpf = gerarCpf(dados.baseCpf);

            const passwordHash = dados.perfil === "ADMINISTRADOR" ? adminHash : senhaHash;

            const existente = await tx.usuario.findUnique({ where: { email: dados.email } });

            if (existente && existente.cpf !== cpf) {
                throw new Error(`Conflito com usuário existente: ${dados.email}`);
            }

            const usuario = await tx.usuario.upsert({
                where: {
                    email: dados.email
                },
                create: {
                    nome: dados.nome,
                    email: dados.email,
                    cpf,
                    telefone: "69999990000",
                    cidade: "Vilhena",
                    uf: "RO",
                    perfil: dados.perfil,
                    situacao: "ATIVO",
                    cadastro_completo: true,
                    email_verificado: true,
                    termos_aceitos_em: new Date(),
                    versao_termos: "1.0"
                },
                update: {
                    nome: dados.nome,
                    perfil: dados.perfil,
                    situacao: "ATIVO",
                    cadastro_completo: true,
                    email_verificado: true,
                    motivo_suspensao: null,
                    suspensao_ate: null
                }
            });

            await tx.account.upsert({
                where: {
                    issuer_accountId: {
                        issuer: ISSUER,
                        accountId: usuario.id
                    }
                },
                create: {
                    issuer: ISSUER,
                    accountId: usuario.id,
                    providerId: PROVIDER,
                    userId: usuario.id,
                    password: passwordHash
                },
                update: {
                    password: passwordHash
                }
            });

            console.log(`[QA] Usuário preparado: ${usuario.email}`);
        }
    });

    console.log("[OK] Seed Cypress concluído.");
}

seedCypress()
    .catch((erro) => {
        console.error("[ERRO] Seed Cypress:", erro.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await disconnectPrisma();
    });