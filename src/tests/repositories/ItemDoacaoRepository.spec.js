import { describe, expect, jest, test } from "@jest/globals";
import ItemDoacaoRepository from "../../repositories/ItemDoacaoRepository.js";
import { testIds } from "../test.js";

function attachClient(repository, client) {
  Object.defineProperty(repository, "client", { value: client, configurable: true });
}

function makeTransactionRepository(record) {
  const update = jest.fn().mockResolvedValue(record);
  const findUnique = jest.fn().mockResolvedValue(record);
  const tx = { itemDoacao: { update, findUnique } };
  return {
    client: { $transaction: (callback) => callback(tx) },
    update,
    findUnique,
  };
}

test("leitura de detalhes incrementa visualizações por SQL parametrizado sem escrever data_atualizacao", async () => {
  const repository = new ItemDoacaoRepository();
  const data_atualizacao = new Date("2026-12-01T13:00:00Z");
  const findUnique = jest.fn().mockResolvedValueOnce({ id: "i1", visualizacoes: 4, data_atualizacao }).mockResolvedValueOnce(null);
  let concluir;
  const $executeRaw = jest.fn(() => new Promise((resolve) => { concluir = resolve; }));
  attachClient(repository, { itemDoacao: { findUnique }, $executeRaw });

  await expect(repository.buscarDetalhes("i1")).resolves.toMatchObject({ visualizacoes: 5, data_atualizacao });
  expect($executeRaw).toHaveBeenCalledWith(expect.arrayContaining(['UPDATE "ItemDoacao" SET visualizacoes = visualizacoes + 1 WHERE id = ']), "i1");
  concluir(1);
  await expect(repository.buscarDetalhes("ausente")).resolves.toBeNull();
  expect($executeRaw).toHaveBeenCalledTimes(1);
});

describe("ItemDoacaoRepository - consistência de interesse", () => {
  test("condiciona edição com fotos ao snapshot e grava relações na mesma operação", async () => {
    const repository = new ItemDoacaoRepository();
    const fake = makeTransactionRepository({ id: testIds.item, status: "DISPONIVEL", fotos: [] });
    attachClient(repository, fake.client);
    const foto = { url: "/nova.jpg", ordem: 0 };

    await repository.atualizarSeStatus(testIds.item, "DISPONIVEL", {
      titulo: "Novo", fotos: [foto],
    }, { usuario_id: testIds.usuario, interesse_aceito_id: null });

    expect(fake.update).toHaveBeenCalledWith({
      where: { id: testIds.item, AND: [{ status: "DISPONIVEL", usuario_id: testIds.usuario, interesse_aceito_id: null }] },
      data: { titulo: "Novo", fotos: { deleteMany: {}, create: [foto] } },
      include: { fotos: { orderBy: { ordem: "asc" } } },
    });
    expect(fake.findUnique).not.toHaveBeenCalled();
  });

  test("condição perdida retorna null sem segunda escrita", async () => {
    const repository = new ItemDoacaoRepository();
    const fake = makeTransactionRepository(null);
    fake.update.mockRejectedValue(Object.assign(new Error("Condição alterada"), { code: "P2025" }));
    attachClient(repository, fake.client);

    await expect(repository.atualizarSeStatus(testIds.item, "RESERVADO", {
      status: "AGUARDANDO_CONFIRMACAO",
    })).resolves.toBeNull();
    expect(fake.update).toHaveBeenCalledTimes(1);
    expect(fake.findUnique).not.toHaveBeenCalled();
  });

  test("falhas de persistência não são convertidas em conflito", async () => {
    const repository = new ItemDoacaoRepository();
    const fake = makeTransactionRepository(null);
    const error = new Error("Persistência indisponível");
    fake.update.mockRejectedValue(error);
    attachClient(repository, fake.client);
    await expect(repository.atualizarSeStatus(testIds.item, "RESERVADO", {
      status: "AGUARDANDO_CONFIRMACAO",
    })).rejects.toBe(error);
  });

  test("reserva somente item disponível e sem interesse aceito", async () => {
    const repository = new ItemDoacaoRepository();
    const fake = makeTransactionRepository({
      id: testIds.item,
      status: "RESERVADO",
      interesse_aceito_id: testIds.administracao,
      fotos: [],
    });
    attachClient(repository, fake.client);

    const resultado = await repository.reservarSeDisponivel(
      testIds.item,
      testIds.administracao,
    );

    expect(fake.update).toHaveBeenCalledWith({
      where: {
        id: testIds.item,
        AND: [{ status: "DISPONIVEL", interesse_aceito_id: null }],
      },
      include: { fotos: { orderBy: { ordem: "asc" } } },
      data: {
        status: "RESERVADO",
        interesse_aceito_id: testIds.administracao,
      },
    });
    expect(resultado).toMatchObject({
      _id: testIds.item,
      status: "RESERVADO",
      interesse_aceito_id: testIds.administracao,
    });
  });

  test("libera somente a reserva vinculada ao interesse informado", async () => {
    const repository = new ItemDoacaoRepository();
    const fake = makeTransactionRepository({
      id: testIds.item,
      status: "DISPONIVEL",
      interesse_aceito_id: null,
      fotos: [],
    });
    attachClient(repository, fake.client);

    await repository.liberarReservaDoInteresse(
      testIds.item,
      testIds.administracao,
    );

    expect(fake.update).toHaveBeenCalledWith({
      where: {
        id: testIds.item,
        AND: [{ status: "RESERVADO", interesse_aceito_id: testIds.administracao }],
      },
      include: { fotos: { orderBy: { ordem: "asc" } } },
      data: {
        status: "DISPONIVEL",
        interesse_aceito_id: null,
      },
    });
  });
});

test("lista até 200 itens no legado e pagina somente quando solicitado", async () => {
  const repository = new ItemDoacaoRepository();
  const findMany = jest.fn().mockResolvedValue([]);
  const count = jest.fn().mockResolvedValue(37);
  attachClient(repository, { itemDoacao: { findMany, count } });

  await expect(repository.listarPorUsuario(testIds.usuario, { status: "DOADO" })).resolves.toEqual([]);
  expect(findMany.mock.calls[0][0]).toMatchObject({ where: { usuario_id: testIds.usuario, status: "DOADO" }, take: 200 });
  expect(count).not.toHaveBeenCalled();
  await expect(repository.listarPorUsuario(testIds.usuario, { limit: 10, page: 2, status: "DOADO" })).resolves.toMatchObject({
    docs: [], totalDocs: 37, page: 2, limit: 10, hasPrevPage: true, hasNextPage: true,
  });
  expect(findMany.mock.calls[1][0]).toMatchObject({ where: { usuario_id: testIds.usuario, status: "DOADO" }, take: 10, skip: 10 });
});

describe("ItemDoacaoRepository - upload sob lock", () => {
  function uploadRepository(record) {
    const repository = new ItemDoacaoRepository();
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: "item" }]),
      itemDoacao: { findUnique: jest.fn().mockResolvedValue(record) },
      fotoItemDoacao: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    attachClient(repository, { $transaction: callback => callback(tx) });
    return { repository, tx };
  }
  test.each([
    [{ usuario_id: "other", status: "DISPONIVEL", fotos: [] }, 403],
    [{ usuario_id: "owner", status: "RESERVADO", fotos: [] }, 400],
    [{ usuario_id: "owner", status: "DISPONIVEL", fotos: Array(5).fill({ ordem: 1 }) }, 400],
  ])("rechecks changed owner, status and count before inserting", async (record, statusCode) => {
    const { repository, tx } = uploadRepository(record);
    await expect(repository.adicionarFotos("item", [{ url: "/uploads/itens/a.png" }], "owner")).rejects.toMatchObject({ statusCode });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.fotoItemDoacao.createMany).not.toHaveBeenCalled();
  });
  test("assigns order from locked current photo set", async () => {
    const { repository, tx } = uploadRepository({ id: "item", usuario_id: "owner", status: "DISPONIVEL", fotos: [{ ordem: 4 }] });
    await repository.adicionarFotos("item", [{ url: "/uploads/itens/a.png", ordem: 1 }], "owner");
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.itemDoacao.findUnique.mock.invocationCallOrder[0]);
    expect(tx.fotoItemDoacao.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ ordem: 5 })] });
  });
});

test("cancelamento da conta só atinge anúncios disponíveis", async () => {
  const repository = new ItemDoacaoRepository();
  const updateManyAndReturn = jest.fn().mockResolvedValue([{ id: "item-1", titulo: "Livro" }]);
  Object.defineProperty(repository, "client", { value: { itemDoacao: { updateManyAndReturn } } });
  await expect(repository.cancelarItensDisponiveisPorUsuario("u1")).resolves.toEqual([{ id: "item-1", titulo: "Livro" }]);
  expect(updateManyAndReturn).toHaveBeenCalledWith({
    where: { usuario_id: "u1", status: "DISPONIVEL" },
    data: { status: "CANCELADO" },
    select: { id: true, titulo: true },
  });
});

describe("ItemDoacaoRepository - ordem das fotos", () => {
  function ordemRepository(record) {
    const repository = new ItemDoacaoRepository();
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: "item" }]),
      itemDoacao: { findUnique: jest.fn().mockResolvedValue(record) },
      fotoItemDoacao: { update: jest.fn().mockResolvedValue({}) },
    };
    attachClient(repository, { $transaction: callback => callback(tx) });
    return { repository, tx };
  }
  const fotos = [{ id: "f1", ordem: 1 }, { id: "f2", ordem: 2 }];

  test("grava a nova ordem sob lock", async () => {
    const { repository, tx } = ordemRepository({ id: "item", usuario_id: "owner", status: "DISPONIVEL", fotos });
    await repository.reordenarFotos("item", ["f2", "f1"], "owner");
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.fotoItemDoacao.update.mock.calls).toEqual([
      [{ where: { id: "f2" }, data: { ordem: 1 } }],
      [{ where: { id: "f1" }, data: { ordem: 2 } }],
    ]);
  });

  test.each([
    [{ usuario_id: "other", status: "DISPONIVEL", fotos }, ["f2", "f1"], 403],
    [{ usuario_id: "owner", status: "RESERVADO", fotos }, ["f2", "f1"], 400],
    [{ usuario_id: "owner", status: "DISPONIVEL", fotos }, ["f1"], 400],
    [{ usuario_id: "owner", status: "DISPONIVEL", fotos }, ["f1", "f1"], 400],
    [{ usuario_id: "owner", status: "DISPONIVEL", fotos }, ["f1", "x"], 400],
  ])("recusa dono, status ou lista inválidos", async (record, ids, statusCode) => {
    const { repository, tx } = ordemRepository(record);
    await expect(repository.reordenarFotos("item", ids, "owner")).rejects.toMatchObject({ statusCode });
    expect(tx.fotoItemDoacao.update).not.toHaveBeenCalled();
  });
});
