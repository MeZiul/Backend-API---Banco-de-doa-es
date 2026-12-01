import request from "supertest";
import { beforeAll, beforeEach, describe, expect, jest, test } from "@jest/globals";
import {
  createControllerTestApp,
  createRegularUser,
  createTestBearer,
  testIds,
} from "../test.js";
import NotificacaoRepository from "../../repositories/NotificacaoRepository.js";

jest.mock("../../repositories/NotificacaoRepository.js", () => ({
  __esModule: true,
  default: {
    listarDoUsuario: jest.fn(),
    contarNaoLidas: jest.fn(),
    marcarComoLida: jest.fn(),
    marcarTodasComoLidas: jest.fn(),
    apagar: jest.fn(),
    apagarTodas: jest.fn(),
    criar: jest.fn(),
    criarMuitas: jest.fn(),
  },
}));

let appUsuario;
const usuario = createRegularUser({ id: testIds.usuario });
const authorization = createTestBearer(usuario);

beforeAll(async () => {
  const { default: notificacaoRouter } = await import(
    "../../routes/notificacaoRoutes.js"
  );

  appUsuario = createControllerTestApp({
    user: usuario,
    registerRoutes: (app) => {
      app.use("/", notificacaoRouter);
    },
  });
});

beforeEach(() => {
  Object.values(NotificacaoRepository).forEach((mockFn) => {
    if (typeof mockFn?.mockReset === "function") mockFn.mockReset();
  });
});

describe("Rotas de Notificação (Repository mockado)", () => {
  test("GET /notificacoes retorna as notificações do usuário autenticado", async () => {
    const payload = { docs: [{ _id: testIds.administracao }] };
    NotificacaoRepository.listarDoUsuario.mockResolvedValue(payload);

    const res = await request(appUsuario)
      .get("/notificacoes?page=1&limit=10")
      .set("Authorization", authorization);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toEqual(payload);
  });

  test("preserva valores padrão e rejeita limite fracionário e ID inválido", async () => {
    NotificacaoRepository.listarDoUsuario.mockResolvedValue({ docs: [] });
    const ok = await request(appUsuario).get("/notificacoes").set("Authorization", authorization);
    expect(ok.status).toBe(200);
    expect(NotificacaoRepository.listarDoUsuario).toHaveBeenCalledWith(usuario.id, { page: 1, limit: 20 });

    const invalido = await request(appUsuario).get("/notificacoes?limit=1.25").set("Authorization", authorization);
    expect(invalido.status).toBe(400);
    const marcar = await request(appUsuario).patch("/notificacoes/invalida/ler").set("Authorization", authorization);
    expect(marcar.status).toBe(400);
    expect(NotificacaoRepository.marcarComoLida).not.toHaveBeenCalled();
  });

  test("GET /notificacoes/contador retorna a quantidade não lida", async () => {
    NotificacaoRepository.contarNaoLidas.mockResolvedValue(2);

    const res = await request(appUsuario)
      .get("/notificacoes/contador")
      .set("Authorization", authorization);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toEqual({ nao_lidas: 2 });
  });

  test("PATCH /notificacoes/:id/ler marca como lida", async () => {
    const payload = { _id: testIds.administracao, lida: true };
    NotificacaoRepository.marcarComoLida.mockResolvedValue(payload);

    const res = await request(appUsuario)
      .patch("/notificacoes/3f1c2b8e-9a4d-4c3b-8e2f-1a2b3c4d5e6f/ler")
      .set("Authorization", authorization);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toEqual(payload);
  });

  test("POST /notificacoes/ler-tudo marca todas como lidas", async () => {
    NotificacaoRepository.marcarTodasComoLidas.mockResolvedValue({
      matchedCount: 2,
      modifiedCount: 2,
    });

    const res = await request(appUsuario)
      .post("/notificacoes/ler-tudo")
      .set("Authorization", authorization);

    expect(res.statusCode).toBe(200);
    expect(res.body.data).toEqual({ mensagem: "Marcado como Lidas" });
  });
});

describe("Exclusão de notificações", () => {
  const idValido = "3f1c2b8e-9a4d-4c3b-8e2f-1a2b3c4d5e6f";

  test("DELETE /notificacoes/:id apaga só a notificação do próprio usuário", async () => {
    NotificacaoRepository.apagar.mockResolvedValue({ apagadas: 1 });
    const resposta = await request(appUsuario).delete(`/notificacoes/${idValido}`).set("Authorization", authorization);
    expect(resposta.status).toBe(200);
    expect(NotificacaoRepository.apagar).toHaveBeenCalledWith([idValido], usuario.id);
  });

  test("DELETE /notificacoes/:id responde 404 quando nada foi apagado", async () => {
    NotificacaoRepository.apagar.mockResolvedValue({ apagadas: 0 });
    const resposta = await request(appUsuario).delete(`/notificacoes/${idValido}`).set("Authorization", authorization);
    expect(resposta.status).toBe(404);
  });

  test("DELETE /notificacoes/:id recusa id inválido", async () => {
    const resposta = await request(appUsuario).delete("/notificacoes/nao-e-uuid").set("Authorization", authorization);
    expect(resposta.status).toBe(400);
    expect(NotificacaoRepository.apagar).not.toHaveBeenCalled();
  });

  test("POST /notificacoes/apagar apaga as selecionadas do usuário", async () => {
    NotificacaoRepository.apagar.mockResolvedValue({ apagadas: 2 });
    const ids = [idValido, "5b6c7d8e-1f2a-4b3c-9d4e-5f6a7b8c9d0e"];
    const resposta = await request(appUsuario).post("/notificacoes/apagar").set("Authorization", authorization).send({ ids });
    expect(resposta.status).toBe(200);
    expect(NotificacaoRepository.apagar).toHaveBeenCalledWith(ids, usuario.id);
  });

  test("POST /notificacoes/apagar recusa lista vazia ou com id inválido", async () => {
    for (const ids of [[], ["x"]]) {
      const resposta = await request(appUsuario).post("/notificacoes/apagar").set("Authorization", authorization).send({ ids });
      expect(resposta.status).toBe(400);
    }
    expect(NotificacaoRepository.apagar).not.toHaveBeenCalled();
  });

  test("DELETE /notificacoes limpa a caixa do usuário autenticado", async () => {
    NotificacaoRepository.apagarTodas.mockResolvedValue({ apagadas: 7 });
    const resposta = await request(appUsuario).delete("/notificacoes").set("Authorization", authorization);
    expect(resposta.status).toBe(200);
    expect(NotificacaoRepository.apagarTodas).toHaveBeenCalledWith(usuario.id);
  });
});
