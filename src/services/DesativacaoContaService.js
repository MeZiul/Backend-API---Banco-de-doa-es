import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { getPrisma } from "../config/prisma.js";
import SendMail from "../utils/SendMail.js";
import { CustomError } from "../utils/helpers/index.js";
import logger from "../utils/logger.js";

const VALIDADE_MS = 10 * 60 * 1000;
const INTERVALO_REENVIO_MS = 60 * 1000;
const MAX_TENTATIVAS = 5;

const hash = (codigo) => crypto.createHash("sha256").update(String(codigo)).digest();
const erro = (statusCode, customMessage) => new CustomError({ statusCode, customMessage });
const escaparHtml = (texto) => String(texto).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Desativar a conta pede a senha (quando a conta tem uma) e um código de 6 dígitos
// enviado ao e-mail. O código fica só como hash na tabela Verification, vale 10 minutos,
// é de uso único e trava após 5 tentativas erradas.
export class DesativacaoContaService {
    constructor({ prisma = getPrisma, mail = SendMail, desativar, validarSemDoacoesEmAndamento = async () => {}, agora = () => new Date(), producao = () => process.env.NODE_ENV === "production" } = {}) {
        this.prisma = prisma;
        this.mail = mail;
        this.desativar = desativar;
        this.validarSemDoacoesEmAndamento = validarSemDoacoesEmAndamento;
        this.agora = agora;
        this.producao = producao;
    }

    _identificador(usuarioId) {
        return `desativar-conta:${usuarioId}`;
    }

    async _hashSenha(usuarioId) {
        const conta = await this.prisma().account.findFirst({
            where: { userId: usuarioId, providerId: "credential" },
            select: { password: true },
        });
        return conta?.password ?? null;
    }

    async _senhaConfere(usuarioId, senha) {
        const hashSenha = await this._hashSenha(usuarioId);
        if (!hashSenha) return true;
        return typeof senha === "string" && senha.length > 0 && bcrypt.compare(senha, hashSenha);
    }

    async requisitos(usuarioId) {
        return { precisa_senha: Boolean(await this._hashSenha(usuarioId)) };
    }

    async solicitarCodigo(usuarioId, senha) {
        const prisma = this.prisma();
        const usuario = await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { email: true, nome: true, situacao: true } });
        if (!usuario) throw erro(404, "Usuário não encontrado.");
        if (usuario.situacao === "INATIVO") throw erro(400, "A conta já está inativa.");
        if (!(await this._senhaConfere(usuarioId, senha))) throw erro(400, "Senha incorreta.");
        await this.validarSemDoacoesEmAndamento(usuarioId);

        const identifier = this._identificador(usuarioId);
        const anterior = await prisma.verification.findFirst({ where: { identifier }, orderBy: { createdAt: "desc" } });
        if (anterior && this.agora() - anterior.createdAt < INTERVALO_REENVIO_MS) {
            throw erro(429, "Aguarde um minuto antes de pedir outro código.");
        }

        const codigo = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
        const expiresAt = new Date(this.agora().getTime() + VALIDADE_MS);
        await prisma.verification.deleteMany({ where: { identifier } });
        const registro = await prisma.verification.create({
            data: { identifier, value: JSON.stringify({ hash: hash(codigo).toString("hex"), tentativas: 0 }), expiresAt },
        });

        const envio = await this.mail.enviaEmail({
            to: usuario.email,
            subject: "Código para desativar sua conta Doaí",
            text: `Olá, ${usuario.nome}.\n\nSeu código para desativar a conta na Doaí é ${codigo}. Ele vale por 10 minutos.\n\nSe não foi você, ignore este e-mail e troque sua senha.`,
            html: `<p>Olá, ${escaparHtml(usuario.nome)}.</p><p>Seu código para desativar a conta na Doaí é:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${codigo}</p><p>Ele vale por 10 minutos.</p><p>Se não foi você, ignore este e-mail e troque sua senha.</p>`,
        });

        const naoEnviado = envio?.ok === false || envio?.skipped || envio?.disabled;
        if (naoEnviado && (envio?.ok === false || this.producao())) {
            await prisma.verification.delete({ where: { id: registro.id } }).catch(() => {});
            throw erro(503, "Não foi possível enviar o código por e-mail agora. Tente novamente mais tarde.");
        }
        // Fora de produção, sem SMTP configurado, o código aparece só no log do servidor.
        if (naoEnviado) logger.info("Código de desativação (e-mail desabilitado fora de produção).", { usuarioId, codigo });

        return { enviado_para: usuario.email.replace(/^(.).*(@.*)$/, "$1***$2"), expira_em: expiresAt.toISOString() };
    }

    async confirmar(usuarioId, { senha, codigo }) {
        const prisma = this.prisma();
        const identifier = this._identificador(usuarioId);
        const registro = await prisma.verification.findFirst({ where: { identifier }, orderBy: { createdAt: "desc" } });
        if (!registro || registro.expiresAt <= this.agora()) {
            throw erro(400, "Código expirado ou inexistente. Peça um novo código.");
        }

        let dados;
        try { dados = JSON.parse(registro.value); } catch { dados = { hash: "", tentativas: MAX_TENTATIVAS }; }
        if (dados.tentativas >= MAX_TENTATIVAS) {
            await prisma.verification.delete({ where: { id: registro.id } }).catch(() => {});
            throw erro(429, "Muitas tentativas. Peça um novo código.");
        }

        const esperado = Buffer.from(String(dados.hash), "hex");
        const recebido = hash(codigo);
        const codigoOk = esperado.length === recebido.length && crypto.timingSafeEqual(esperado, recebido);
        const senhaOk = await this._senhaConfere(usuarioId, senha);
        if (!codigoOk || !senhaOk) {
            await prisma.verification.update({
                where: { id: registro.id },
                data: { value: JSON.stringify({ ...dados, tentativas: dados.tentativas + 1 }) },
            });
            throw erro(400, "Senha ou código incorretos.");
        }

        return this.desativar(usuarioId, () => this.prisma().verification.delete({ where: { id: registro.id } }));
    }
}
