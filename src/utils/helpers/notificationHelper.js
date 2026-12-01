import { REFERENCIAS_NOTIFICACAO, TIPOS_NOTIFICACAO } from "../../constants/notificacoes.js";
import { getEntityId } from "./entityHelper.js";
import logger from "../logger.js";

/**
 * Monta o objeto de uma notificação.
 * Padroniza os campos utilizados pelos serviços incluindo a normalização dos identificadores.
 *
 * @param {Object} dados - Informações da notificação.
 * @returns {Object} Notificação formatada.
 */
export function criarNotificacao({
    usuarioId,
    tipo,
    titulo,
    mensagem,
    referenciaTipo,
    referenciaId
}) {
    return {
        usuario_id: getEntityId(usuarioId),
        tipo,
        titulo,
        mensagem,
        referencia_tipo: referenciaTipo,
        referencia_id: getEntityId(referenciaId)
    };
}

/**
 * Envia notificações de forma segura.
 * Falhas no serviço de notificações não interrompem a operação principal que originou o envio,
 * mas ficam registradas no log.
 *
 * @param {Object} notificacaoService - Serviço de notificações.
 * @param {Array} notificacoes - Lista de notificações.
 * @returns {Promise<Array>} Resultado do envio ou lista vazia.
 */
export async function notificar(notificacaoService, notificacoes) {
    if (notificacoes.length === 0) { return []; }

    try {
        return await notificacaoService.criarNotificacoesComSeguranca(notificacoes);
    } catch (erro) {
        logger.warn("Falha ao enviar notificações.", { erro: erro.message, quantidade: notificacoes.length });
        return [];
    }
}

export async function notificarInteressadosDoCancelamento(interesseRepository, notificacaoService, itemId, titulo) {
    let interesses;
    try {
        interesses = await interesseRepository.listarAtivosPorItem(itemId);
    } catch (erro) {
        logger.warn("Falha ao listar interesses do item cancelado.", { erro: erro.message });
        return;
    }

    const item = titulo ? ` "${titulo}"` : "";
    await notificar(notificacaoService, interesses.map((interesse) => criarNotificacao({
        usuarioId: interesse.usuario_interessado_id,
        tipo: TIPOS_NOTIFICACAO.ITEM_CANCELADO,
        titulo: "Item cancelado",
        mensagem: `O item${item} foi cancelado pelo doador.`,
        referenciaTipo: REFERENCIAS_NOTIFICACAO.ITEM,
        referenciaId: itemId,
    })));
}
