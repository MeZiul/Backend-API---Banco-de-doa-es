import "dotenv/config";
import bcrypt from "bcryptjs";
import { getPrisma, getDatabaseUrl, disconnectPrisma } from "../config/prisma.js";

const ISSUER = "local:credential";
const PROVIDER = "credential";

const USUARIOS_CYPRESS = [
    {
        nome: "Denunciante QA Cypress",
        email: "denunciante@example.test",
        baseCpf: "910000001"
    },
    {
        nome: "Denunciado QA Cypress",
        email: "denunciado@example.test",
        baseCpf: "910000002"
    },
    {
        nome: "Doador QA Cypress",
        email: "doador@example.test",
        baseCpf: "910000003"
    },
    {
        nome: "Interessado QA Cypress",
        email: "interessado@example.test",
        baseCpf: "910000004"
    }
];

function gerarCpf(base) {
    const digitos = base.split("").map(Number);

    for (const fator of [10, 11]) {
        const soma = digitos.reduce((total, digito, indice) =>
            total + digito * (fator - indice), 0
        );

        const resto = soma % 11;

        digitos.push(resto < 2 ? 0 : 11 - resto);
    }

    return digitos.join("");
}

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
}

async function seedCypress() {
    validarAmbiente();

    const prisma = getPrisma();

    const senhaHash = await bcrypt.hash(process.env.CYPRESS_USER_PASSWORD, 12);

    await prisma.$transaction(async (tx) => {
        for (const dados of USUARIOS_CYPRESS) {
            const cpf = gerarCpf(dados.baseCpf);

            const existente = await tx.usuario.findUnique({
                where: { email: dados.email },
            });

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
                    perfil: "USUARIO",
                    situacao: "ATIVO",
                    cadastro_completo: true,
                    email_verificado: true,
                    termos_aceitos_em: new Date(),
                    versao_termos: "1.0"
                },
                update: {
                    nome: dados.nome,
                    perfil: "USUARIO",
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
                    password: senhaHash
                },
                update: {
                    password: senhaHash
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