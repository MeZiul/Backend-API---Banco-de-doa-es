import { beforeEach, describe, expect, jest, test } from "@jest/globals";
import bcrypt from "bcryptjs";
import { DesativacaoContaService } from "../../services/DesativacaoContaService.js";

// Prisma em memória: só o que o serviço usa.
function criarPrisma({ senha = null } = {}) {
    const verificacoes = [];
    let seq = 0;
    return {
        verificacoes,
        usuario: { findUnique: jest.fn(async () => ({ email: "pessoa@example.invalid", nome: "Pessoa <b>", situacao: "ATIVO" })) },
        account: { findFirst: jest.fn(async () => (senha ? { password: senha } : null)) },
        verification: {
            findFirst: jest.fn(async ({ where }) => verificacoes.filter(v => v.identifier === where.identifier).at(-1) ?? null),
            deleteMany: jest.fn(async ({ where }) => { for (let i = verificacoes.length - 1; i >= 0; i--) if (verificacoes[i].identifier === where.identifier) verificacoes.splice(i, 1); }),
            create: jest.fn(async ({ data }) => { const v = { id: `v${++seq}`, createdAt: agora, ...data }; verificacoes.push(v); return v; }),
            update: jest.fn(async ({ where, data }) => Object.assign(verificacoes.find(v => v.id === where.id), data)),
            delete: jest.fn(async ({ where }) => verificacoes.splice(verificacoes.findIndex(v => v.id === where.id), 1)),
        },
    };
}

let agora, prisma, mail, desativar, service, codigoEnviado, validarSemDoacoesEmAndamento;

function montar({ senha = null, producao = false, envio = { ok: true, messageId: "m" } } = {}) {
    prisma = criarPrisma({ senha });
    mail = { enviaEmail: jest.fn(async ({ text }) => { codigoEnviado = text.match(/\b(\d{6})\b/)?.[1]; return envio; }) };
    desativar = jest.fn(async (_id, consumirCodigo) => {
        await consumirCodigo();
        return { message: "Conta desativada com sucesso." };
    });
    validarSemDoacoesEmAndamento = jest.fn().mockResolvedValue(undefined);
    service = new DesativacaoContaService({ prisma: () => prisma, mail, desativar, validarSemDoacoesEmAndamento, agora: () => agora, producao: () => producao });
}

beforeEach(() => {
    agora = new Date("2026-12-01T12:00:00Z");
    codigoEnviado = undefined;
});

describe("Desativação de conta com senha e código", () => {
    test("conta com senha: senha errada não envia código", async () => {
        montar({ senha: await bcrypt.hash("SenhaCerta1", 4) });
        await expect(service.solicitarCodigo("u1", "errada")).rejects.toMatchObject({ statusCode: 400 });
        expect(mail.enviaEmail).not.toHaveBeenCalled();
        expect(prisma.verificacoes).toHaveLength(0);
    });

    test("fluxo completo: senha certa, código por e-mail guardado só como hash, desativa", async () => {
        montar({ senha: await bcrypt.hash("SenhaCerta1", 4) });
        const resposta = await service.solicitarCodigo("u1", "SenhaCerta1");
        expect(resposta.enviado_para).toBe("p***@example.invalid");
        expect(codigoEnviado).toMatch(/^\d{6}$/);
        expect(prisma.verificacoes[0].value).not.toContain(codigoEnviado);
        expect(mail.enviaEmail.mock.calls[0][0].html).toContain("Pessoa &#60;b&#62;");

        await service.confirmar("u1", { senha: "SenhaCerta1", codigo: codigoEnviado });
        expect(desativar).toHaveBeenCalledWith("u1", expect.any(Function));
        expect(prisma.verificacoes).toHaveLength(0);
    });

    test("não envia código se a conta possui doações em andamento", async () => {
        montar();
        validarSemDoacoesEmAndamento.mockRejectedValue({ statusCode: 400 });
        await expect(service.solicitarCodigo("u1")).rejects.toMatchObject({ statusCode: 400 });
        expect(prisma.verificacoes).toHaveLength(0);
        expect(mail.enviaEmail).not.toHaveBeenCalled();
    });

    test("preserva o código se o domínio impedir a desativação após o envio", async () => {
        montar();
        await service.solicitarCodigo("u1");
        desativar.mockRejectedValueOnce({ statusCode: 400 });
        await expect(service.confirmar("u1", { codigo: codigoEnviado })).rejects.toMatchObject({ statusCode: 400 });
        expect(prisma.verificacoes).toHaveLength(1);
        await service.confirmar("u1", { codigo: codigoEnviado });
        expect(prisma.verificacoes).toHaveLength(0);
    });

    test("código é de uso único", async () => {
        montar();
        await service.solicitarCodigo("u1");
        await service.confirmar("u1", { codigo: codigoEnviado });
        await expect(service.confirmar("u1", { codigo: codigoEnviado })).rejects.toMatchObject({ statusCode: 400 });
        expect(desativar).toHaveBeenCalledTimes(1);
    });

    test("conta só do Google confirma apenas com o código", async () => {
        montar();
        await expect(service.requisitos("u1")).resolves.toEqual({ precisa_senha: false });
        await service.solicitarCodigo("u1");
        await service.confirmar("u1", { codigo: codigoEnviado });
        expect(desativar).toHaveBeenCalled();
    });

    test("código errado conta tentativa e trava após 5", async () => {
        montar();
        await service.solicitarCodigo("u1");
        const errado = codigoEnviado === "000000" ? "111111" : "000000";
        for (let i = 0; i < 5; i++) {
            await expect(service.confirmar("u1", { codigo: errado })).rejects.toMatchObject({ statusCode: 400 });
        }
        await expect(service.confirmar("u1", { codigo: codigoEnviado })).rejects.toMatchObject({ statusCode: 429 });
        expect(desativar).not.toHaveBeenCalled();
    });

    test("senha errada na confirmação também falha, com a mesma mensagem do código errado", async () => {
        montar({ senha: await bcrypt.hash("SenhaCerta1", 4) });
        await service.solicitarCodigo("u1", "SenhaCerta1");
        await expect(service.confirmar("u1", { senha: "errada", codigo: codigoEnviado }))
            .rejects.toMatchObject({ statusCode: 400, customMessage: "Senha ou código incorretos." });
        expect(desativar).not.toHaveBeenCalled();
    });

    test("código expirado é recusado", async () => {
        montar();
        await service.solicitarCodigo("u1");
        agora = new Date(agora.getTime() + 11 * 60 * 1000);
        await expect(service.confirmar("u1", { codigo: codigoEnviado })).rejects.toMatchObject({ statusCode: 400 });
        expect(desativar).not.toHaveBeenCalled();
    });

    test("reenvio antes de 1 minuto é bloqueado", async () => {
        montar();
        await service.solicitarCodigo("u1");
        await expect(service.solicitarCodigo("u1")).rejects.toMatchObject({ statusCode: 429 });
        agora = new Date(agora.getTime() + 61 * 1000);
        await expect(service.solicitarCodigo("u1")).resolves.toBeDefined();
        expect(prisma.verificacoes).toHaveLength(1);
    });

    test("em produção sem SMTP, falha com 503 e não deixa código pendente", async () => {
        montar({ producao: true, envio: { ok: true, skipped: true } });
        await expect(service.solicitarCodigo("u1")).rejects.toMatchObject({ statusCode: 503 });
        expect(prisma.verificacoes).toHaveLength(0);
    });

    test("erro no envio do e-mail responde 503", async () => {
        montar({ envio: { ok: false } });
        await expect(service.solicitarCodigo("u1")).rejects.toMatchObject({ statusCode: 503 });
        expect(prisma.verificacoes).toHaveLength(0);
    });
});
