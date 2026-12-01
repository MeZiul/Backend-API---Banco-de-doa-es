import { getPrisma } from "../config/prisma.js";
import MetricasService from "../services/MetricasService.js";

// Instância única: o middleware de mudança e as conexões SSE precisam compartilhar os assinantes.
export const metricasService = new MetricasService();

export async function buscarAdministradorComSessao(usuarioId, token) {
    if (!token) return null;
    const sessao = await getPrisma().session.findUnique({
        where: { token, userId: usuarioId, expiresAt: { gt: new Date() } },
        select: { usuario: { select: { situacao: true, perfil: true } } },
    });
    return sessao?.usuario;
}
