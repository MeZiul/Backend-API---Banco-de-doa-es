import { CustomError } from "../utils/helpers/index.js";
import { notificarInteressadosDoCancelamento } from "../utils/helpers/notificationHelper.js";

class ItemDoacaoService {
  constructor(itemDoacaoRepository, categoriaRepository, interesseRepository, {
    usuarioRepository,
    transactionManager,
    notificacaoService,
  } = {}) {
    this.repository = itemDoacaoRepository;
    this.categoriaRepository = categoriaRepository;
    this.interesseRepository = interesseRepository;
    this.usuarioRepository = usuarioRepository;
    this.transactionManager = transactionManager;
    this.notificacaoService = notificacaoService;
  }

  async criar(dadosItem, usuarioAutenticado) {

    if (usuarioAutenticado.situacao !== "ATIVO") {
      throw new CustomError({
        statusCode: 403,
        customMessage:
          "Apenas usuários com situação ATIVO podem cadastrar itens.",
      });
    }

    if (
      !dadosItem.titulo ||
      !dadosItem.descricao ||
      !dadosItem.categoria_id ||
      !dadosItem.condicao_item
    ) {
      throw new CustomError({
        statusCode: 400,
        customMessage:
          "Título, descrição, categoria e condição do item são obrigatórios.",
      });
    }

    await this.validarCategoriaAtiva(dadosItem.categoria_id);

    const cidade = dadosItem.cidade || usuarioAutenticado.cidade;
    const uf = dadosItem.uf || usuarioAutenticado.uf;

    const novoItem = {
      ...dadosItem,
      cidade,
      uf,
      usuario_id: usuarioAutenticado.id,
      status: "DISPONIVEL",
      visualizacoes: 0,
      total_interesses: 0,
    };

    return await this.repository.criar(novoItem);
  }

  async listarDisponiveis({ filtros, page, limit, ordenacao }) {
    return await this.repository.listarDisponiveis({
      filtros,
      page,
      limit,
      ordenacao,
    });
  }

  async buscarDetalhes(id) {
    const item = await this.repository.buscarDetalhes(id);
    if (!item) {
      throw new CustomError({
        statusCode: 404,
        customMessage: "Item não encontrado.",
      });
    }
    return item;
  }

  async atualizar(id, dadosAtualizacao, usuarioAutenticadoId) {
    const item = await this.repository.buscarPorId(id);
    if (!item)
      throw new CustomError({
        statusCode: 404,
        customMessage: "Item não encontrado.",
      });

    if (item.usuario_id.toString() !== usuarioAutenticadoId) {
      throw new CustomError({
        statusCode: 403,
        customMessage: "Você não tem permissão para editar este item.",
      });
    }

    if (item.status !== "DISPONIVEL") {
      throw new CustomError({
        statusCode: 400,
        customMessage: `Edição bloqueada. O status atual do item é ${item.status}.`,
      });
    }

    if (dadosAtualizacao.categoria_id !== undefined) {
      await this.validarCategoriaAtiva(dadosAtualizacao.categoria_id);
    }

    delete dadosAtualizacao.status;
    delete dadosAtualizacao.usuario_id;
    delete dadosAtualizacao.interesse_aceito_id;

    return this.atualizarSnapshot(id, item, dadosAtualizacao);
  }

  async validarCategoriaAtiva(id) {
    const categoria = await this.categoriaRepository.buscarPorId(id);
    if (!categoria) {
      throw new CustomError({ statusCode: 404, customMessage: "Categoria não encontrada." });
    }
    if (!categoria.ativo) {
      throw new CustomError({ statusCode: 400, customMessage: "A categoria selecionada está inativa." });
    }
  }

  async deletar(id, usuarioAutenticadoId) {
    const item = await this.repository.buscarPorId(id);
    if (!item)
      throw new CustomError({
        statusCode: 404,
        customMessage: "Item não encontrado.",
      });

    if (item.usuario_id.toString() !== usuarioAutenticadoId) {
      throw new CustomError({
        statusCode: 403,
        customMessage: "Você não tem permissão para excluir este item.",
      });
    }

    if (
      item.status === "RESERVADO" ||
      item.status === "AGUARDANDO_CONFIRMACAO"
    ) {
      throw new CustomError({
        statusCode: 400,
        customMessage:
          "Não é possível excluir um item que está em processo de doação.",
      });
    }

    return this.cancelarItemValidado(id, item);
  }

  async confirmarEntrega(idItem, usuarioAutenticadoId) {
    const item = await this.repository.buscarPorId(idItem);
    if (!item)
      throw new CustomError({
        statusCode: 404, // Mudei para 404 (Not Found) em vez de 400
        customMessage: "Item não encontrado.",
      });

    if (item.usuario_id.toString() !== usuarioAutenticadoId) {
      throw new CustomError({
        statusCode: 403,
        customMessage: "Apenas o doador pode marcar o item como entregue.",
      });
    }

    if (item.status !== "RESERVADO") {
      throw new CustomError({
        statusCode: 400,
        customMessage:
          "O item precisa estar reservado para ser marcado como entregue.",
      });
    }

    return this.atualizarSnapshot(idItem, item, {
      status: "AGUARDANDO_CONFIRMACAO",
    });
  }

  async confirmarRecebimento(idItem, interessadoAutenticadoId) {
    const item = await this.repository.buscarPorId(idItem, {
      populate: [
        {
          path: "interesse_aceito_id",
          select: "usuario_interessado_id",
        },
      ],
    });

    if (!item) {
      throw new CustomError({
        statusCode: 404,
        customMessage: "Item não encontrado.",
      });
    }

    const interessadoId =
      item.interesse_aceito_id?.usuario_interessado_id?._id?.toString?.()
      ?? item.interesse_aceito_id?.usuario_interessado_id?.toString?.();

    if (interessadoId !== interessadoAutenticadoId) {
      throw new CustomError({
        statusCode: 403,
        customMessage:
          "Você não tem permissão para confirmar o recebimento deste item.",
      });
    }

    if (item.status !== "AGUARDANDO_CONFIRMACAO") {
      throw new CustomError({
        statusCode: 400,
        customMessage:
          "Este item não está aguardando confirmação de recebimento.",
      });
    }

    return this.transactionManager.run(async () => {
      const atualizado = await this.atualizarSnapshot(idItem, item, {
        status: "DOADO",
        data_doacao: new Date(),
      });
      // O CAS vencedor e o incremento pertencem ao mesmo commit. Retries ou
      // cancelamentos concorrentes não podem contabilizar a mesma doação.
      const doador = await this.usuarioRepository.atualizar(item.usuario_id.toString(), {
        total_doacoes: { increment: 1 },
      });
      if (!doador) {
        throw new CustomError({ statusCode: 409, customMessage: "O doador foi alterado. Tente novamente." });
      }
      return atualizado;
    });
  }

  async cancelarItem(idItem, motivo, usuarioAutenticado) {
    const item = await this.repository.buscarPorId(idItem);
    if (!item) {
      throw new CustomError({
        statusCode: 404,
        customMessage: "Item não encontrado.",
      });
    }

    if (item.usuario_id.toString() !== usuarioAutenticado.id && usuarioAutenticado.perfil !== "ADMINISTRADOR") {
      throw new CustomError({
        statusCode: 403,
        customMessage: "Você não tem permissão para cancelar este item.",
      });
    }

    return this.cancelarItemValidado(idItem, item, { motivo_cancelamento: motivo });
  }

  async cancelarItemValidado(id, item, dados = {}) {
    if (["CANCELADO", "DOADO"].includes(item.status)) {
      throw new CustomError({
        statusCode: 400,
        customMessage: `Não é possível cancelar um item com status ${item.status}.`,
      });
    }

    const cancelado = await this.atualizarSnapshot(id, item, { status: "CANCELADO", ...dados });
    await notificarInteressadosDoCancelamento(this.interesseRepository, this.notificacaoService, id, item.titulo);
    return cancelado;
  }

  async atualizarSnapshot(id, item, dados) {
    // Além do estado, a reserva precisa continuar sendo a mesma que foi validada.
    const interesseId = item.interesse_aceito_id?._id ?? item.interesse_aceito_id;
    const atualizado = await this.repository.atualizarSeStatus(id, item.status, dados, {
      usuario_id: item.usuario_id.toString(),
      interesse_aceito_id: interesseId?.toString() ?? null,
    });
    if (!atualizado) {
      throw new CustomError({
        statusCode: 409,
        customMessage: "O item foi alterado por outra operação. Atualize a página e tente novamente.",
      });
    }
    return atualizado;
  }

  async listarInteresses(idItem, usuarioAutenticado) {
    const item = await this.repository.buscarPorId(idItem);
    if (!item) {
      throw new CustomError({
        statusCode: 404,
        customMessage: "Item não encontrado.",
      });
    }

    if (item.usuario_id.toString() !== usuarioAutenticado.id) {
      throw new CustomError({
        statusCode: 403,
        customMessage: "Apenas o doador do item pode listar os interessados.",
      });
    }


    const interessados = await this.interesseRepository.listarPorItem(idItem);

    return interessados;
  }
}

export default ItemDoacaoService;
