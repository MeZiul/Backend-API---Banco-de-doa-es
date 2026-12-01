import express from "express";
import multer from "multer";
import request from "supertest";
import { expect, jest, test } from "@jest/globals";
import { validate } from "../../middlewares/validateMiddleware.js";
import CommonResponse from "../../utils/helpers/CommonResponse.js";
import errorHandler from "../../utils/helpers/errorHandler.js";
import { z } from "zod-v3";

const app = express();
app.use(express.json({ limit: 64 }));
app.post("/json", (req, res) => res.json(req.body));
app.post("/fotos", multer().array("fotos"), (_req, res) => res.sendStatus(204));
app.get("/query", validate(z.object({ page: z.coerce.number().default(1), nome: z.string().trim() }), "query"), (req, res) => res.json(req.query));
app.use(errorHandler);

test("Express 5 mantém defaults, transforms e descarta campos desconhecidos da query", async () => {
    const res = await request(app).get("/query").query({ nome: "  Livro  ", extra: "x" });
    expect(res.body).toEqual({ page: 1, nome: "Livro" });
});

test.each([["{malformado", 400, /JSON inválido/], [JSON.stringify({ dado: "x".repeat(65) }), 413, /excede/]])(
    "Express devolve CommonResponse com HTTP %s", async (body, status, mensagem) => {
        const res = await request(app).post("/json").type("json").send(body);
        expect(res.statusCode).toBe(status);
        expect(res.body).toEqual({ message: expect.stringMatching(mensagem), data: null, errors: [] });
    },
);

test("Multer repassa o campo do upload em erro", async () => {
    const respostaErro = jest.spyOn(CommonResponse, "error");
    const res = await request(app).post("/fotos").attach("fotoInesperada", Buffer.from("imagem"), "foto.png");
    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ message: "Campo de arquivo inesperado", data: null });
    expect(respostaErro).toHaveBeenCalledWith(expect.anything(), 400, "uploadError", "fotoInesperada", expect.any(Array), expect.any(String));
});
