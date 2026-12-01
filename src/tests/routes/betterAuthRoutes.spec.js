import http from "node:http";
import express from "express";
import request from "supertest";
import { expect, jest, test } from "@jest/globals";
import { registerBetterAuthRoutes } from "../../routes/betterAuthRoutes.js";

jest.mock("../mocks/betterAuth.js", () => ({
  auth: {
    handler: async (req) => Response.json({ path: new URL(req.url).pathname, body: await req.text() }),
    $context: Promise.resolve({ isTrustedOrigin: () => true }),
  },
}));
jest.mock("better-auth/node", () => ({
  toNodeHandler: ({ handler }) => jest.requireActual("better-call/node").toNodeHandler(handler),
}));

const app = express();
registerBetterAuthRoutes(app);
const limite = 64 * 1024;

function enviarChunks(chunks) {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const req = http.request({
        hostname: "127.0.0.1",
        port: server.address().port,
        path: "/api/auth/teste",
        method: "POST",
        headers: { "content-type": "text/plain", "transfer-encoding": "chunked" },
      }, (res) => {
        const partes = [];
        res.on("data", (parte) => partes.push(parte));
        res.on("end", () => server.close(() => resolve({
          statusCode: res.statusCode, body: JSON.parse(Buffer.concat(partes).toString()),
        })));
        res.on("error", (erro) => server.close(() => reject(erro)));
      });
      req.on("error", (erro) => server.close(() => reject(erro)));
      for (const chunk of chunks) req.write(chunk);
      req.end();
    });
    server.on("error", reject);
  });
}

test("rejeita corpo acima de 64 KiB com Content-Length", async () => {
  const res = await request(app).post("/api/auth/teste").type("text/plain").send("é".repeat(limite / 2 + 1));
  expect(res.statusCode).toBe(413);
  expect(res.body.code).toBe("PAYLOAD_TOO_LARGE");
});

test("rejeita corpo chunked acima de 64 KiB sem Content-Length", async () => {
  const res = await enviarChunks(["a".repeat(limite / 2), "b".repeat(limite / 2), "c"]);
  expect(res.statusCode).toBe(413);
  expect(res.body.code).toBe("PAYLOAD_TOO_LARGE");
});

test("repassa JSON de até 64 KiB ao adaptador Node do Better Call", async () => {
  const body = JSON.stringify({ dado: "a".repeat(limite - JSON.stringify({ dado: "" }).length) });
  expect(Buffer.byteLength(body)).toBe(limite);
  const res = await request(app).post("/api/auth/teste").type("application/json").send(body);
  expect(res.statusCode).toBe(200);
  expect(res.body).toEqual({ path: "/api/auth/teste", body });
});

test("preserva formulário URL-encoded e GET sem corpo", async () => {
  const form = await request(app).post("/api/auth/teste").type("form").send("dado=a%2Bb");
  const semCorpo = await request(app).get("/api/auth/teste");
  expect(form.body).toEqual({ path: "/api/auth/teste", body: "dado=a%2Bb" });
  expect(semCorpo.body).toEqual({ path: "/api/auth/teste", body: "" });
});
