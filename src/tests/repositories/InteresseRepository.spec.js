import { describe, expect, jest, test } from "@jest/globals";
import InteresseRepository from "../../repositories/InteresseRepository.js";
import { testIds } from "../test.js";

function attachClient(repository, client) {
  Object.defineProperty(repository, "client", { value: client, configurable: true });
}

describe("InteresseRepository", () => {
  test("atualiza somente quando o status esperado ainda é atual", async () => {
    const repository = new InteresseRepository();
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const findUnique = jest.fn().mockResolvedValue({
      id: testIds.administracao,
      status: "ACEITO",
    });
    const tx = { interesse: { updateMany, findUnique } };
    attachClient(repository, { $transaction: (callback) => callback(tx) });

    const resultado = await repository.atualizarSeStatus(
      testIds.administracao,
      "PENDENTE",
      { status: "ACEITO" },
    );

    expect(updateMany).toHaveBeenCalledWith({
      where: { id: testIds.administracao, status: "PENDENTE" },
      data: { status: "ACEITO" },
    });
    expect(resultado).toMatchObject({ _id: testIds.administracao, status: "ACEITO" });
  });

  test("restaura somente recusas produzidas pelo aceite que falhou", async () => {
    const repository = new InteresseRepository();
    const updateMany = jest.fn().mockResolvedValue({ count: 2 });
    attachClient(repository, { interesse: { updateMany } });
    const dataResposta = new Date();

    const resultado = await repository.restaurarRecusadosDoAceite(
      testIds.item,
      testIds.administracao,
      dataResposta,
    );

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        item_id: testIds.item,
        status: "RECUSADO",
        data_resposta: dataResposta,
        id: { not: testIds.administracao },
      },
      data: { status: "PENDENTE", data_resposta: null },
    });
    expect(resultado.modifiedCount).toBe(2);
  });

  test("lista somente recusas produzidas pelo aceite concluído", async () => {
    const repository = new InteresseRepository();
    const dataResposta = new Date();
    const findMany = jest.fn().mockResolvedValue([]);
    attachClient(repository, { interesse: { findMany } });

    await repository.listarRecusadosDoAceite(
      testIds.item,
      testIds.administracao,
      dataResposta,
    );

    expect(findMany).toHaveBeenCalledWith({
      where: {
        item_id: testIds.item,
        status: "RECUSADO",
        data_resposta: dataResposta,
        id: { not: testIds.administracao },
      },
    });
  });
});

test("retira e-mail dos participantes e protege o telefone se o aceite mudou", async () => {
  const repository = new InteresseRepository();
  const participante = { id: testIds.usuario, nome: "Pessoa", cidade: "Vilhena", uf: "RO", telefone: "69999999999" };
  const findUnique = jest.fn(async ({ include }) => {
    const projetar = ({ select }) => Object.fromEntries(Object.keys(select).filter((campo) => select[campo]).map((campo) => [campo, participante[campo]]));
    return { id: testIds.item, status: findUnique.mock.calls.length === 1 ? "ACEITO" : "CANCELADO",
      usuario_interessado: projetar(include.usuario_interessado),
      usuario_doador: projetar(include.usuario_doador),
    };
  });
  const findMany = jest.fn().mockResolvedValue([]);
  attachClient(repository, { interesse: { findUnique, findMany } });
  const listar = jest.spyOn(repository, "listarComPaginacao").mockResolvedValue({});

  const aceito = await repository.buscarPorIdDetalhado(testIds.item, { incluirTelefone: true });
  const cancelado = await repository.buscarPorIdDetalhado(testIds.item, { incluirTelefone: true });
  await repository.listarPorItem(testIds.item);
  await repository.listar({});

  for (const campo of ["usuario_interessado_id", "usuario_doador_id"]) {
    expect(aceito[campo]).toMatchObject({ nome: "Pessoa", cidade: "Vilhena", uf: "RO", telefone: "69999999999" });
    expect(aceito[campo]).not.toHaveProperty("email");
    expect(cancelado[campo]).not.toHaveProperty("telefone");
  }
  for (const relacao of ["usuario_doador", "usuario_interessado"]) {
    expect(findMany.mock.calls[0][0].include[relacao].select).not.toHaveProperty("email");
  }
  expect(listar.mock.calls[0][1].populate.map(({ select }) => select)).toEqual(["nome cidade uf", "nome cidade uf"]);
});
