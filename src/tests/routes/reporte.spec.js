import express from "express";
import request from "supertest";
import errorHandler from "../../utils/helpers/errorHandler.js";
import { beforeAll, beforeEach, describe, expect, jest, test } from "@jest/globals";
import {
  createAdminUser,
  createControllerTestApp,
  createRegularUser,
  createTestBearer,
  testIds,
} from "../test.js";
import ReporteProblemaRepository from "../../repositories/ReporteProblemaRepository.js";

jest.mock("../../repositories/ReporteProblemaRepository.js", () => ({
  __esModule: true,
  default: {
    criar: jest.fn(),
    listar: jest.fn(),
    contarPorStatus: jest.fn(),
    atualizar: jest.fn(),
  },
}));

const usuario = createRegularUser({ id: testIds.usuario });
const admin = createAdminUser({ id: testIds.admin });
const idReporte = "3f1c2b8e-9a4d-4c3b-8e2f-1a2b3c4d5e6f";
const relato = { categoria: "ERRO_TELA", descricao: "O botão de publicar não responde no celular.", pagina: "/doacoes/nova" };
let app;
let appVisitante;

beforeAll(async () => {
  const { default: reporteRouter } = await import("../../routes/reporteRoutes.js");
  app = createControllerTestApp({ user: usuario, registerRoutes: (a) => a.use("/", reporteRouter) });
  // Sem nenhum usuário injetado: o visitante real da Central de Ajuda.
  appVisitante = express().use(express.json()).use("/", reporteRouter).use(errorHandler);
});

beforeEach(() => {
  Object.values(ReporteProblemaRepository).forEach((fn) => fn.mockReset());
  ReporteProblemaRepository.criar.mockImplementation(async (dados) => ({ _id: idReporte, status: "NOVO", ...dados }));
});

describe("Reportes de problema", () => {
  test("visitante sem sessão consegue relatar; o relato fica sem usuário", async () => {
    const resposta = await request(appVisitante).post("/reportes").send(relato);
    expect(resposta.status).toBe(201);
    expect(ReporteProblemaRepository.criar).toHaveBeenCalledWith(expect.objectContaining({ ...relato, usuario_id: null }));
  });

  test("Bearer inválido vincula o relato de login a nenhum usuário", async () => {
    const resposta = await request(appVisitante).post("/reportes").set("Authorization", "Bearer token-invalido")
      .send({ ...relato, categoria: "LOGIN_CONTA" });
    expect(resposta.status).toBe(201);
    expect(ReporteProblemaRepository.criar).toHaveBeenCalledWith(expect.objectContaining({ usuario_id: null, categoria: "LOGIN_CONTA" }));
  });

  test("com sessão, o relato fica ligado à conta", async () => {
    const resposta = await request(app).post("/reportes").set("Authorization", createTestBearer(usuario)).send(relato);
    expect(resposta.status).toBe(201);
    expect(ReporteProblemaRepository.criar).toHaveBeenCalledWith(expect.objectContaining({ usuario_id: usuario.id }));
  });

  test("uma conta suspensa ainda pode reportar problemas de login", async () => {
    const suspenso = createRegularUser({ situacao: "SUSPENSO" });
    const resposta = await request(appVisitante).post("/reportes").set("Authorization", createTestBearer(suspenso))
      .send({ ...relato, categoria: "LOGIN_CONTA" });
    expect(resposta.status).toBe(201);
    expect(ReporteProblemaRepository.criar).toHaveBeenCalledWith(expect.objectContaining({ usuario_id: suspenso.id }));
  });

  test("recusa relato sem descrição, categoria inválida ou campo desconhecido", async () => {
    for (const corpo of [
      { categoria: "ERRO_TELA", descricao: "curto" },
      { categoria: "NAO_EXISTE", descricao: "Descrição suficientemente longa." },
      { ...relato, status: "RESOLVIDO" },
      { ...relato, email_contato: "nao-e-email" },
    ]) {
      const resposta = await request(app).post("/reportes").send(corpo);
      expect(resposta.status).toBe(400);
    }
    expect(ReporteProblemaRepository.criar).not.toHaveBeenCalled();
  });

  test("usuário comum não lista nem altera relatos", async () => {
    const bearer = createTestBearer(usuario);
    expect((await request(app).get("/admin/reportes").set("Authorization", bearer)).status).toBe(403);
    expect((await request(app).patch(`/admin/reportes/${idReporte}`).set("Authorization", bearer).send({ status: "RESOLVIDO" })).status).toBe(403);
    expect(ReporteProblemaRepository.listar).not.toHaveBeenCalled();
    expect(ReporteProblemaRepository.atualizar).not.toHaveBeenCalled();
  });

  test("admin lista com filtros e recebe a contagem por status", async () => {
    ReporteProblemaRepository.listar.mockResolvedValue({ docs: [{ _id: idReporte }], totalDocs: 1, page: 1, totalPages: 1 });
    ReporteProblemaRepository.contarPorStatus.mockResolvedValue([{ status: "NOVO", _count: { _all: 3 } }]);
    const resposta = await request(app)
      .get("/admin/reportes?status=NOVO&categoria=ERRO_TELA")
      .set("Authorization", createTestBearer(admin));
    expect(resposta.status).toBe(200);
    expect(ReporteProblemaRepository.listar).toHaveBeenCalledWith(expect.objectContaining({ status: "NOVO", categoria: "ERRO_TELA", page: 1, limit: 20 }));
    expect(resposta.body.data.por_status).toEqual({ NOVO: 3 });
  });

  test("admin altera status e nota; id inexistente responde 404", async () => {
    ReporteProblemaRepository.atualizar.mockResolvedValueOnce({ _id: idReporte, status: "RESOLVIDO" }).mockResolvedValueOnce(null);
    const bearer = createTestBearer(admin);
    const ok = await request(app).patch(`/admin/reportes/${idReporte}`).set("Authorization", bearer).send({ status: "RESOLVIDO", nota_admin: "Corrigido no !105." });
    expect(ok.status).toBe(200);
    expect(ReporteProblemaRepository.atualizar).toHaveBeenCalledWith(idReporte, { status: "RESOLVIDO", nota_admin: "Corrigido no !105." });
    const ausente = await request(app).patch(`/admin/reportes/${idReporte}`).set("Authorization", bearer).send({ status: "DESCARTADO" });
    expect(ausente.status).toBe(404);
  });
});
