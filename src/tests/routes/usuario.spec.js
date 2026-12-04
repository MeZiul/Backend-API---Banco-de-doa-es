import express from "express";
import request from "supertest";
import {
  beforeAll,
  beforeEach,
  describe,
  expect,
  jest,
  test,
} from "@jest/globals";
import CustomError from "../../utils/helpers/CustomError.js";
import errorHandler from "../../utils/helpers/errorHandler.js";
import { createAdminUser, createRegularUser, createTestBearer, testIds } from "../test.js";

const mockUsuarioService = {
  cadastrar: jest.fn(),
  listar: jest.fn(),
  buscarPorId: jest.fn(),
  atualizar: jest.fn(),
  excluir: jest.fn(),
  listarItens: jest.fn(),
  listarAvaliacoes: jest.fn(),
};

const mockAdministracaoService = { bloquearUsuario: jest.fn(), desbloquearUsuario: jest.fn() };

jest.mock("../../containers/services.index.js", () => ({
  usuarioService: mockUsuarioService,
  administracaoService: mockAdministracaoService,
}));

let app;

const bearer = (user) =>
  createTestBearer(user);
const usuarioAuth = () => bearer(createRegularUser({ id: testIds.usuario }));
const adminAuth = () => bearer(createAdminUser());

beforeAll(async () => {
  const { default: usuarioRoutes } =
    await import("../../routes/usuarioRoutes.js");
  app = express();
  app.use(express.json());
  app.use(usuarioRoutes);
  app.use(errorHandler);
});

beforeEach(() => {
  Object.values({ ...mockUsuarioService, ...mockAdministracaoService }).forEach((fn) => fn.mockReset());
});

describe("Rotas de Usuario", () => {
  describe("POST /usuario — cadastrar (publico)", () => {
    test("retorna 201 com usuario criado — RF-001", async () => {
      const payload = {
        _id: testIds.usuario,
        nome: "Teste Silva",
        email: "teste@email.com",
        perfil: "USUARIO",
        situacao: "ATIVO",
      };
      mockUsuarioService.cadastrar.mockResolvedValue({
        toObject: () => payload,
      });

      const res = await request(app).post("/usuario").send({
        nome: "Teste Silva",
        email: "teste@email.com",
        cpf: "123.456.789-09",
        senha: "Teste@123",
        cidade: "Porto Velho",
        uf: "RO",
      });

      expect(res.statusCode).toBe(201);
      expect(res.body.data.email).toBe("teste@email.com");
      expect(res.body.data.senha).toBeUndefined();
    });

    test.each([
      "E-mail já cadastrado. Faça login ou recupere sua senha.",
      "CPF já cadastrado. Faça login ou recupere sua senha.",
    ])("preserva a mensagem 409 de conflito: %s", async (mensagem) => {
      mockUsuarioService.cadastrar.mockRejectedValue(new CustomError({
        statusCode: 409,
        customMessage: mensagem,
      }));

      const res = await request(app).post("/usuario").send({
        nome: "Usuario",
        email: "existe@email.com",
        cpf: "123.456.789-09",
        senha: "Teste@123",
        cidade: "Porto Velho",
        uf: "RO",
      });

      expect(res.statusCode).toBe(409);
      expect(res.body.message).toBe(mensagem);
    });

    test("retorna 400 se campos obrigatorios ausentes", async () => {
      const res = await request(app)
        .post("/usuario")
        .send({ email: "teste@email.com" });
      expect(res.statusCode).toBe(400);
    });
  });

  test("o limitador de cadastro retorna 429 antes do controller", async () => {
    jest.replaceProperty(process, "env", { ...process.env, RATE_LIMIT_ATIVO: "true", RATE_LIMIT_IPS_LIVRES: "" });
    let res;
    for (let i = 0; i < 61; i += 1) {
      res = await request(app).post("/usuario").send({});
      if (res.statusCode === 429) break;
    }
    expect(res.statusCode).toBe(429);
    expect(res.body.message).toBe("Muitas tentativas de cadastro. Tente novamente mais tarde.");
  });

  describe("GET /usuario — listar", () => {
    test("exige autenticacao", async () => {
      const res = await request(app).get("/usuario");
      expect(res.statusCode).toBe(498);
    });

    test("retorna 200 com lista paginada — RF-014", async () => {
      mockUsuarioService.listar.mockResolvedValue({
        docs: [{ _id: testIds.usuario, nome: "Teste" }],
        totalDocs: 1,
        page: 1,
      });

      const res = await request(app)
        .get("/usuario")
        .set("Authorization", usuarioAuth());

      expect(res.statusCode).toBe(200);
      expect(res.body.data.docs).toHaveLength(1);
    });
  });

  describe("GET /usuario/:id — buscar por ID", () => {
    test("retorna 200 com usuario encontrado — RF-014", async () => {
      mockUsuarioService.buscarPorId.mockResolvedValue({
        _id: testIds.usuario,
        nome: "Teste",
      });

      const res = await request(app)
        .get(`/usuario/${testIds.usuario}`)
        .set("Authorization", usuarioAuth());

      expect(res.statusCode).toBe(200);
      expect(res.body.data._id).toBe(testIds.usuario);
    });

    test("retorna 404 se usuario nao existe", async () => {
      mockUsuarioService.buscarPorId.mockRejectedValue(
        new CustomError({
          statusCode: 404,
          customMessage: "Usuário não encontrado.",
        }),
      );

      const res = await request(app)
        .get(`/usuario/${testIds.usuario}`)
        .set("Authorization", usuarioAuth());

      expect(res.statusCode).toBe(404);
    });
  });

  describe("PUT /usuario/:id — atualizar", () => {
    test("retorna 200 com usuario atualizado — RF-004", async () => {
      const payload = { _id: testIds.usuario, nome: "Novo Nome" };
      mockUsuarioService.atualizar.mockResolvedValue({
        toObject: () => payload,
      });

      const res = await request(app)
        .put(`/usuario/${testIds.usuario}`)
        .set("Authorization", usuarioAuth())
        .send({ nome: "Novo Nome" });

      expect(res.statusCode).toBe(200);
      expect(res.body.data.nome).toBe("Novo Nome");
    });

    test("retorna 403 se usuario tenta atualizar outro — RN-USR-012", async () => {
      mockUsuarioService.atualizar.mockRejectedValue(
        new CustomError({
          statusCode: 403,
          customMessage: "Você não tem permissão para atualizar este usuário.",
        }),
      );

      const res = await request(app)
        .put(`/usuario/${testIds.usuario}`)
        .set("Authorization", usuarioAuth())
        .send({ nome: "Novo Nome" });

      expect(res.statusCode).toBe(403);
    });
  });

  describe("PATCH /usuario/:id — atualizar parcial", () => {
    test("retorna 200 com usuario atualizado", async () => {
      const payload = { _id: testIds.usuario, bio: "Nova bio" };
      mockUsuarioService.atualizar.mockResolvedValue({
        toObject: () => payload,
      });

      const res = await request(app)
        .patch(`/usuario/${testIds.usuario}`)
        .set("Authorization", usuarioAuth())
        .send({ bio: "Nova bio" });

      expect(res.statusCode).toBe(200);
      expect(res.body.data.bio).toBe("Nova bio");
    });
  });

  describe("DELETE /usuario/:id — excluir", () => {
    test("retorna 204 ao excluir conta — RF-020", async () => {
      mockUsuarioService.excluir.mockResolvedValue({
        message: "Conta excluída com sucesso.",
      });

      const res = await request(app)
        .delete(`/usuario/${testIds.usuario}`)
        .set("Authorization", usuarioAuth())
        .send({ senha: "Teste@123" });

      expect(res.statusCode).toBe(204);
    });

    test("retorna 401 se senha incorreta — RN-USR-018", async () => {
      mockUsuarioService.excluir.mockRejectedValue(
        new CustomError({ statusCode: 401, customMessage: "Senha incorreta." }),
      );

      const res = await request(app)
        .delete(`/usuario/${testIds.usuario}`)
        .set("Authorization", usuarioAuth())
        .send({ senha: "SenhaErrada" });

      expect(res.statusCode).toBe(401);
    });

    test("retorna 400 se tiver itens em andamento — RN-USR-019", async () => {
      mockUsuarioService.excluir.mockRejectedValue(
        new CustomError({
          statusCode: 400,
          customMessage:
            "Você possui doações em andamento. Finalize-as antes de excluir a conta.",
        }),
      );

      const res = await request(app)
        .delete(`/usuario/${testIds.usuario}`)
        .set("Authorization", usuarioAuth())
        .send({ senha: "Teste@123" });

      expect(res.statusCode).toBe(400);
    });
  });

  describe("GET /usuario/:id/itens — listar itens", () => {
    test("retorna 200 com itens do usuario — RF-015", async () => {
      mockUsuarioService.listarItens.mockResolvedValue([
        { _id: testIds.item, titulo: "Sofa" },
      ]);

      const res = await request(app)
        .get(`/usuario/${testIds.usuario}/itens`)
        .set("Authorization", usuarioAuth());

      expect(res.statusCode).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(mockUsuarioService.listarItens).toHaveBeenCalledWith(testIds.usuario, {}, expect.objectContaining({ id: expect.any(String) }));
    });

    test("ativa paginação com page ou limit e valida status", async () => {
      const pagina = { docs: [{ _id: testIds.item }], page: 2, totalDocs: 3, limit: 1 };
      mockUsuarioService.listarItens.mockResolvedValue(pagina);
      const rota = `/usuario/${testIds.usuario}/itens`;
      const ok = await request(app).get(rota).query({ page: 2, limit: 1, status: "DOADO" }).set("Authorization", usuarioAuth());
      expect(ok.body.data).toEqual(pagina);
      expect(mockUsuarioService.listarItens).toHaveBeenCalledWith(testIds.usuario, { page: 2, limit: 1, status: "DOADO" }, expect.anything());
      for (const query of [{ limit: 101 }, { page: 0 }, { status: "INVALIDO" }]) {
        const falha = await request(app).get(rota).query(query).set("Authorization", usuarioAuth());
        expect(falha.statusCode).toBe(400);
      }
      expect(mockUsuarioService.listarItens).toHaveBeenCalledTimes(1);
    });

    test("visitante sem sessão acessa a vitrine pública do perfil", async () => {
      mockUsuarioService.listarItens.mockResolvedValue([]);
      const res = await request(app).get(`/usuario/${testIds.usuario}/itens`);
      expect(res.statusCode).toBe(200);
      expect(mockUsuarioService.listarItens).toHaveBeenCalledWith(testIds.usuario, {}, undefined);
    });

    test("retorna 404 se usuario nao existe", async () => {
      mockUsuarioService.listarItens.mockRejectedValue(
        new CustomError({
          statusCode: 404,
          customMessage: "Usuário não encontrado.",
        }),
      );

      const res = await request(app)
        .get(`/usuario/${testIds.usuario}/itens`)
        .set("Authorization", usuarioAuth());

      expect(res.statusCode).toBe(404);
    });
  });

  describe("GET /usuario/:id/avaliacoes — listar avaliacoes", () => {
    test("retorna 200 com avaliacoes do usuario", async () => {
      mockUsuarioService.listarAvaliacoes.mockResolvedValue({ docs: [] });

      const res = await request(app)
        .get(`/usuario/${testIds.usuario}/avaliacoes`)
        .set("Authorization", usuarioAuth());

      expect(res.statusCode).toBe(200);
    });
  });

  describe("PATCH /usuario/:id/suspender — admin", () => {
    test("retorna 403 se nao for admin — RN-USR-025", async () => {
      const res = await request(app)
        .patch(`/usuario/${testIds.usuario}/suspender`)
        .set("Authorization", usuarioAuth())
        .send({
          motivo: "Violacao",
          suspensao_ate: "2026-12-31T00:00:00.000Z",
        });

      expect(res.statusCode).toBe(403);
      expect(mockAdministracaoService.bloquearUsuario).not.toHaveBeenCalled();
    });

    test("retorna 200 ao suspender usuario — RN-USR-025", async () => {
      mockAdministracaoService.bloquearUsuario.mockResolvedValue({
        _id: testIds.usuario,
        situacao: "SUSPENSO",
      });

      const res = await request(app)
        .patch(`/usuario/${testIds.usuario}/suspender`)
        .set("Authorization", adminAuth())
        .send({
          motivo: "Violacao dos termos",
          suspensao_ate: "2026-12-31T00:00:00.000Z",
        });

      expect(res.statusCode).toBe(200);
      expect(res.body.data.situacao).toBe("SUSPENSO");
      expect(mockAdministracaoService.bloquearUsuario).toHaveBeenCalledWith(
        testIds.usuario, { justificativa: "Violacao dos termos", suspensao_ate: new Date("2026-12-31T00:00:00Z") },
        expect.objectContaining({ id: testIds.admin }),
      );
    });
  });

  test("rota de suspensão rejeita data ISO impossível antes de moderar", async () => {
    const res = await request(app).patch(`/usuario/${testIds.usuario}/suspender`).set("Authorization", adminAuth())
      .send({ motivo: "Violacao", suspensao_ate: "2026-02-30" });
    expect(res.statusCode).toBe(400);
    expect(mockAdministracaoService.bloquearUsuario).not.toHaveBeenCalled();
  });

  test.each(["put", "patch"])("%s genérico rejeita senha, e-mail e foto", async (method) => {
    const res = await request(app)[method](`/usuario/${testIds.usuario}`).set("Authorization", usuarioAuth())
      .send({ nome: "Pessoa", senha: "Nova@123", email: "novo@example.invalid", foto_perfil: "/arbitrario" });
    expect(res.statusCode).toBe(400);
    expect(mockUsuarioService.atualizar).not.toHaveBeenCalled();
  });

  describe("PATCH /usuario/:id/reativar — admin", () => {
    test("retorna 200 ao reativar usuario suspenso — RN-USR-026", async () => {
      mockAdministracaoService.desbloquearUsuario.mockResolvedValue({
        _id: testIds.usuario,
        situacao: "ATIVO",
      });

      const res = await request(app)
        .patch(`/usuario/${testIds.usuario}/reativar`)
        .set("Authorization", adminAuth());

      expect(res.statusCode).toBe(200);
      expect(res.body.data.situacao).toBe("ATIVO");
      expect(mockAdministracaoService.desbloquearUsuario).toHaveBeenCalledWith(
        testIds.usuario, {}, expect.objectContaining({ id: testIds.admin }),
      );
    });

    test("retorna 400 se usuario nao esta suspenso — RN-USR-026", async () => {
      mockAdministracaoService.desbloquearUsuario.mockRejectedValue(
        new CustomError({
          statusCode: 400,
          customMessage: "Apenas usuários suspensos podem ser reativados.",
        }),
      );

      const res = await request(app)
        .patch(`/usuario/${testIds.usuario}/reativar`)
        .set("Authorization", adminAuth());

      expect(res.statusCode).toBe(400);
    });
  });
});
