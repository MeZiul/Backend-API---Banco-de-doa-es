import request from "supertest";
import { expect, jest, test } from "@jest/globals";
import app from "../../app.js";

const mockConsultar = jest.fn();
jest.mock("../../config/prisma.js", () => ({ getPrisma: () => ({ $queryRaw: mockConsultar }) }));

test("GET /health responde 200 e consulta o PostgreSQL", async () => {
    mockConsultar.mockResolvedValue([{ "?column?": 1 }]);
    const res = await request(app).get("/health");
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(mockConsultar).toHaveBeenCalledWith(expect.arrayContaining(["SELECT 1"]));
});

test("GET /health responde 503 sem expor detalhes do banco", async () => {
    mockConsultar.mockRejectedValue(new Error("detalhe da conexão"));
    const res = await request(app).get("/health");
    expect(res.statusCode).toBe(503);
    expect(res.body).toEqual({ status: "indisponivel" });
});
