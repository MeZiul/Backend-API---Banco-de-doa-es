import logger from "../utils/logger.js";
import BaseRepository from "./base/BaseRepository.js";
import ItemDoacaoFilterBuilder from "./filters/ItemDoacaoFilterBuilder.js";
import { CustomError } from "../utils/helpers/index.js";
import {
  mapPrismaErrorToLegacy,
  projectLegacy,
  toPrismaWhere,
} from "./prisma/prismaUtils.js";

const RELATIONS = {
  categoria_id: "categoria",
  usuario_id: "usuario",
  interesse_aceito_id: "interesse_aceito",
};

const DEFAULT_INCLUDE = {
  fotos: {
    orderBy: { ordem: "asc" },
  },
};

const ADMIN_ITEM_SELECT = [
  "usuario_id",
  "categoria_id",
  "titulo",
  "descricao",
  "condicao_item",
  "cidade",
  "uf",
  "bairro",
  "condicoes_doacao",
  "status",
  "motivo_cancelamento",
  "fotos",
  "data_doacao",
  "visualizacoes",
  "total_interesses",
  "data_cadastro",
  "data_atualizacao",
].join(" ");

class ItemDoacaoRepository extends BaseRepository {
  constructor() {
    super("itemDoacao", {
      relationMap: RELATIONS,
      defaultInclude: DEFAULT_INCLUDE,
    });
  }

  normalizeData(data, { mode = "update" } = {}) {
    const clean = super.normalizeData(data);

    if (clean.$push || clean.$pull) {
      return clean;
    }

    if (typeof clean.uf === "string") clean.uf = clean.uf.trim().toUpperCase();

    if (Array.isArray(clean.fotos)) {
      const fotos = clean.fotos.map((foto) => {
        const copy = { ...foto };
        delete copy._id;
        delete copy.id;
        delete copy.item_id;
        return copy;
      });

      clean.fotos =
        mode === "create"
          ? { create: fotos }
          : { deleteMany: {}, create: fotos };
    }

    return clean;
  }

  async criar(dados) {
    try {
      const record = await this.delegate.create({
        data: this.normalizeData(dados, { mode: "create" }),
        include: DEFAULT_INCLUDE,
      });
      return this.mapRecord(record);
    } catch (error) {
      throw mapPrismaErrorToLegacy(error);
    }
  }

  async atualizar(id, dados) {
    if (dados?.$push?.fotos?.$each) {
      return this.adicionarFotos(id, dados.$push.fotos.$each);
    }

    if (dados?.$pull?.fotos?._id) {
      return this.removerFoto(id, dados.$pull.fotos._id);
    }

    try {
      const record = await this.delegate.update({
        where: { id: String(id) },
        data: this.normalizeData(dados, { mode: "update" }),
        include: DEFAULT_INCLUDE,
      });
      return this.mapRecord(record);
    } catch (error) {
      if (error?.code === "P2025") return null;
      throw mapPrismaErrorToLegacy(error);
    }
  }

  listarDisponiveis({ filtros = {}, page = 1, limit = 10, ordenacao }) {
    const builder = new ItemDoacaoFilterBuilder()
      .comStatus("DISPONIVEL")
      .comBuscaTextual(filtros.busca)
      .comCategoria(filtros.categoria_id)
      .comCidade(filtros.cidade)
      .comCondicao(filtros.condicao_item)
      .comUf(filtros.uf);

    return this.listarComPaginacao(builder.build(), {
      page,
      limit,
      select:
        "titulo cidade uf condicao_item data_cadastro status fotos usuario_id categoria_id",
      populate: [
        { path: "categoria_id", select: "nome icone" },
        { path: "usuario_id", select: "nome cidade media_avaliacoes" },
      ],
      sort: ItemDoacaoFilterBuilder.construirOrdenacao(ordenacao),
    });
  }

  listarTodos({
    filtros = {},
    page = 1,
    limit = 15,
    ordenacao = "recentes",
  } = {}) {
    const builder = new ItemDoacaoFilterBuilder()
      .comStatus(filtros.status)
      .comBuscaTextual(filtros.busca)
      .comCategoria(filtros.categoria_id || filtros.categoriaId)
      .comCidade(filtros.cidade)
      .comCondicao(filtros.condicao_item || filtros.condicaoItem)
      .comUf(filtros.uf)
      .comUsuario(filtros.usuario_id || filtros.usuarioId)
      .comPeriodo(filtros.dataInicio, filtros.dataFim);

    return this.listarComPaginacao(builder.build(), {
      page,
      limit,
      select: ADMIN_ITEM_SELECT,
      sort: ItemDoacaoFilterBuilder.construirOrdenacao(ordenacao),
      populate: [
        { path: "categoria_id", select: "nome descricao icone" },
        { path: "usuario_id", select: "nome email cidade uf situacao foto_perfil" },
      ],
    });
  }

  async buscarDetalhes(id) {
    try {
      const record = await this.delegate.findUnique({
        where: { id: String(id) },
        include: {
          ...DEFAULT_INCLUDE,
          categoria: { select: { id: true, nome: true, descricao: true, icone: true } },
          usuario: {
            select: {
              id: true,
              nome: true,
              cidade: true,
              uf: true,
              foto_perfil: true,
              media_avaliacoes: true,
              total_avaliacoes: true,
              total_doacoes: true,
              data_cadastro: true,
            },
          },
        },
      });
      if (!record) return null;

      const incremento = this.client.$executeRaw`UPDATE "ItemDoacao" SET visualizacoes = visualizacoes + 1 WHERE id = ${String(id)}`;
      void incremento.catch((error) => logger.warn("Falha ao incrementar visualizações do item.", { erro: error.message }));
      return this.mapRecord({ ...record, visualizacoes: record.visualizacoes + 1 });
    } catch (error) {
      throw mapPrismaErrorToLegacy(error);
    }
  }

  async adicionarFotos(idItem, novasFotos, usuarioId) {
    try {
      return await this.withTransaction(async (tx) => {
        // Serialize competing uploads across API processes before counting existing photos.
        await tx.$queryRaw`SELECT id FROM "ItemDoacao" WHERE id = ${String(idItem)} FOR UPDATE`;
        const existing = await tx.itemDoacao.findUnique({
          where: { id: String(idItem) },
          include: DEFAULT_INCLUDE,
        });
        if (!existing) return null;
        if (usuarioId !== undefined && String(existing.usuario_id) !== String(usuarioId)) {
          throw new CustomError({ statusCode: 403, customMessage: "Acesso negado." });
        }
        if (existing.status !== "DISPONIVEL" || existing.fotos.length + novasFotos.length > 5) {
          throw new CustomError({ statusCode: 400, customMessage: "O item deve estar disponível e possuir no máximo 5 fotos." });
        }
        const ordemInicial = existing.fotos.length ? Math.max(...existing.fotos.map(f => f.ordem)) + 1 : 1;

        if (novasFotos.length) {
          await tx.fotoItemDoacao.createMany({
            data: novasFotos.map((foto, index) => ({
              item_id: String(idItem),
              url: foto.url,
              ordem: ordemInicial + index,
              nome_original: foto.nome_original ?? null,
              tamanho: foto.tamanho ?? null,
              mime_type: foto.mime_type ?? null,
              data_upload: foto.data_upload ?? new Date(),
            })),
          });
        }

        const record = await tx.itemDoacao.findUnique({
          where: { id: String(idItem) },
          include: DEFAULT_INCLUDE,
        });
        return this.mapRecord(record);
      });
    } catch (error) {
      throw mapPrismaErrorToLegacy(error);
    }
  }

  async reordenarFotos(idItem, idsFotos, usuarioId) {
    try {
      return await this.withTransaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "ItemDoacao" WHERE id = ${String(idItem)} FOR UPDATE`;
        const existing = await tx.itemDoacao.findUnique({
          where: { id: String(idItem) },
          include: DEFAULT_INCLUDE,
        });
        if (!existing) return null;
        if (String(existing.usuario_id) !== String(usuarioId)) {
          throw new CustomError({ statusCode: 403, customMessage: "Acesso negado." });
        }
        if (existing.status !== "DISPONIVEL") {
          throw new CustomError({ statusCode: 400, customMessage: `Não é possível alterar imagens. Status atual: ${existing.status}.` });
        }
        const atuais = new Set(existing.fotos.map((foto) => foto.id));
        const recebidos = new Set(idsFotos);
        if (recebidos.size !== idsFotos.length || recebidos.size !== atuais.size || idsFotos.some((id) => !atuais.has(id))) {
          throw new CustomError({ statusCode: 400, customMessage: "Envie todas as fotos do anúncio, sem repetir, na nova ordem." });
        }
        for (const [index, id] of idsFotos.entries()) {
          await tx.fotoItemDoacao.update({ where: { id }, data: { ordem: index + 1 } });
        }
        const record = await tx.itemDoacao.findUnique({
          where: { id: String(idItem) },
          include: DEFAULT_INCLUDE,
        });
        return this.mapRecord(record);
      });
    } catch (error) {
      throw mapPrismaErrorToLegacy(error);
    }
  }

  async removerFoto(idItem, idFoto) {
    return this.withTransaction(async (tx) => {
      const existing = await tx.itemDoacao.findUnique({
        where: { id: String(idItem) },
        select: { id: true },
      });
      if (!existing) return null;

      await tx.fotoItemDoacao.deleteMany({
        where: {
          item_id: String(idItem),
          id: String(idFoto),
        },
      });

      const record = await tx.itemDoacao.findUnique({
        where: { id: String(idItem) },
        include: DEFAULT_INCLUDE,
      });
      return this.mapRecord(record);
    });
  }

  async buscarFotosDoItem(idItem) {
    const record = await this.delegate.findUnique({
      where: { id: String(idItem) },
      include: DEFAULT_INCLUDE,
    });
    return projectLegacy(this.mapRecord(record), "fotos usuario_id status");
  }

  async listarPorUsuario(usuarioId, { page, limit, status } = {}) {
    const where = {
      usuario_id: usuarioId,
      ...(Array.isArray(status) ? { status: { in: status } } : status ? { status } : {}),
    };
    const include = { ...DEFAULT_INCLUDE, categoria: { select: { id: true, nome: true, icone: true } } };
    const sort = { data_cadastro: -1, id: 1 };
    if (page !== undefined || limit !== undefined) {
      return this.listarComPaginacao(where, { page: page ?? 1, limit: limit ?? 20, include, sort });
    }

    const records = await this.delegate.findMany({
      where,
      include,
      orderBy: [{ data_cadastro: "desc" }, { id: "asc" }],
      take: 200,
    });
    return records.map((record) => this.mapRecord(record));
  }

  async listarResumoPorUsuario(usuarioId, limit = 10) {
    const records = await this.delegate.findMany({
      where: { usuario_id: usuarioId },
      include: { categoria: { select: { id: true, nome: true, icone: true } } },
      orderBy: { data_cadastro: "desc" },
      take: limit,
    });
    return records.map((record) =>
      projectLegacy(
        this.mapRecord(record),
        "categoria_id titulo status total_interesses data_cadastro data_doacao",
      ),
    );
  }

  async listarIdsPorUsuario(usuarioId) {
    const records = await this.delegate.findMany({
      where: { usuario_id: usuarioId },
      select: { id: true },
    });
    return records.map((record) => this.mapRecord(record));
  }

  async buscarEmAndamentoPorUsuario(usuarioId) {
    const records = await this.delegate.findMany({
      where: {
        usuario_id: usuarioId,
        status: { in: ["RESERVADO", "AGUARDANDO_CONFIRMACAO"] },
      },
      include: DEFAULT_INCLUDE,
    });
    return records.map((record) => this.mapRecord(record));
  }

  async listarDisponiveisPorUsuario(usuarioId) {
    const records = await this.delegate.findMany({
      where: {
        usuario_id: usuarioId,
        status: "DISPONIVEL",
      },
      include: DEFAULT_INCLUDE,
    });
    return records.map((record) => projectLegacy(this.mapRecord(record), "status"));
  }

  async atualizarSeStatus(
    id,
    statusEsperado,
    dadosAtualizacao,
    filtrosAdicionais = {},
  ) {
    const status = Array.isArray(statusEsperado)
      ? { in: statusEsperado }
      : statusEsperado;

    try {
      return await this.withTransaction(async (tx) => {
        // Prisma permite filtros adicionais ao id único. Uma única atualização
        // condicional também suporta fotos relacionadas e retorna o estado gravado.
        const record = await tx.itemDoacao.update({
          where: {
            id: String(id),
            // A reserva é unique nullable: no topo do WhereUniqueInput,
            // Prisma exige string. Dentro de AND, WhereInput aceita null.
            AND: [{ status, ...toPrismaWhere(filtrosAdicionais) }],
          },
          data: this.normalizeData(dadosAtualizacao),
          include: DEFAULT_INCLUDE,
        });
        return this.mapRecord(record);
      });
    } catch (error) {
      if (error?.code === "P2025") return null;
      throw mapPrismaErrorToLegacy(error);
    }
  }

  cancelarItensDisponiveisPorUsuario(usuarioId) {
    return this.delegate.updateManyAndReturn({
      where: { usuario_id: usuarioId, status: "DISPONIVEL" },
      data: { status: "CANCELADO" },
      select: { id: true, titulo: true },
    });
  }

  incrementarInteressesSeDisponivel(itemId) {
    return this.atualizarSeStatus(itemId, "DISPONIVEL", {
      total_interesses: { increment: 1 },
    });
  }

  reservarSeDisponivel(itemId, interesseId) {
    return this.atualizarSeStatus(
      itemId,
      "DISPONIVEL",
      {
        status: "RESERVADO",
        interesse_aceito_id: String(interesseId),
      },
      { interesse_aceito_id: null },
    );
  }

  liberarReservaDoInteresse(itemId, interesseId) {
    return this.atualizarSeStatus(
      itemId,
      "RESERVADO",
      {
        status: "DISPONIVEL",
        interesse_aceito_id: null,
      },
      { interesse_aceito_id: String(interesseId) },
    );
  }

  restaurarReservaSeDisponivel(itemId, interesseId) {
    return this.reservarSeDisponivel(itemId, interesseId);
  }
}

export default ItemDoacaoRepository;
