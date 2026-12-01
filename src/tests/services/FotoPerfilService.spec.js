import { afterEach, beforeEach, describe, expect, jest, test } from "@jest/globals";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import logger from "../../utils/logger.js";
import { reprocessarRemocoes } from "../../services/RemocaoObjetoService.js";
import { FotoPerfilService } from "../../services/FotoPerfilService.js";

const S3_ENV_KEYS = ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_PUBLIC_URL"];
let directory, service, repository, png, salvo;

beforeEach(async () => {
    salvo = Object.fromEntries(S3_ENV_KEYS.map(key => [key, process.env[key]]));
    for (const key of S3_ENV_KEYS) delete process.env[key];
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "doai-perfil-test-"));
    png = await sharp({ create: { width: 4, height: 4, channels: 3, background: "blue" } }).png().toBuffer();
    repository = {
        buscarPorId: jest.fn().mockResolvedValue({ _id: "u1", foto_perfil: null }),
        atualizar: jest.fn().mockImplementation(async (id, dados) => ({ _id: id, ...dados })),
    };
    service = new FotoPerfilService(repository, directory);
});

afterEach(async () => {
    for (const key of S3_ENV_KEYS) {
        if (salvo[key] === undefined) delete process.env[key];
        else process.env[key] = salvo[key];
    }
    await fs.rm(directory, { recursive: true, force: true });
});

const arquivo = (buffer = png, mimetype = "image/png") => ({ buffer, mimetype, originalname: "eu.png" });

describe("Foto de perfil", () => {
    test("grava a imagem e salva a URL pública no perfil do próprio usuário", async () => {
        const usuario = await service.definir("u1", arquivo());
        expect(usuario.foto_perfil).toMatch(/^\/uploads\/perfil\/[0-9a-f]{32}\.png$/);
        expect(repository.atualizar).toHaveBeenCalledWith("u1", { foto_perfil: usuario.foto_perfil });
        await expect(fs.readdir(directory)).resolves.toHaveLength(1);
    });

    test("recusa arquivo que não é imagem e não grava nada", async () => {
        await expect(service.definir("u1", arquivo(Buffer.from("<html>"), "image/png"))).rejects.toMatchObject({ statusCode: 400 });
        expect(repository.atualizar).not.toHaveBeenCalled();
        await expect(fs.readdir(directory).catch(() => [])).resolves.toHaveLength(0);
    });

    test("recusa envio sem arquivo", async () => {
        await expect(service.definir("u1", undefined)).rejects.toMatchObject({ statusCode: 400 });
    });

    test("trocar a foto apaga o arquivo anterior", async () => {
        const primeira = await service.definir("u1", arquivo());
        repository.buscarPorId.mockResolvedValue({ _id: "u1", foto_perfil: primeira.foto_perfil });
        const segunda = await service.definir("u1", arquivo());
        const arquivos = await fs.readdir(directory);
        expect(arquivos).toEqual([path.basename(segunda.foto_perfil)]);
    });

    test("remover limpa o campo e apaga o arquivo; URL externa (Google) não é tocada", async () => {
        const enviada = await service.definir("u1", arquivo());
        repository.buscarPorId.mockResolvedValue({ _id: "u1", foto_perfil: enviada.foto_perfil });
        await service.remover("u1");
        expect(repository.atualizar).toHaveBeenLastCalledWith("u1", { foto_perfil: null });
        await expect(fs.readdir(directory)).resolves.toHaveLength(0);

        repository.buscarPorId.mockResolvedValue({ _id: "u1", foto_perfil: "https://lh3.googleusercontent.com/a/foto" });
        await expect(service.remover("u1")).resolves.toMatchObject({ foto_perfil: null });
    });

    test("se o banco falhar, o arquivo novo é desfeito", async () => {
        repository.atualizar.mockRejectedValueOnce(new Error("banco indisponível"));
        await expect(service.definir("u1", arquivo())).rejects.toThrow("banco indisponível");
        await expect(fs.readdir(directory)).resolves.toHaveLength(0);
    });
});

test("remoção de perfil com falha S3 fica pendente e uma nova execução conclui", async () => {
    const s3 = { bucket: "teste", publicUrl: "https://publico.example.test", client: { send: jest.fn() } };
    s3.client.send.mockRejectedValueOnce(new Error("timeout inicial"))
        .mockRejectedValueOnce(new Error("timeout no retry"))
        .mockRejectedValueOnce(Object.assign(new Error("já removido"), { name: "NoSuchKey" }));
    let pendencia;
    const fila = {
        upsert: jest.fn(async ({ create }) => { pendencia = { id: "p1", ...create }; }),
        findMany: jest.fn(async () => pendencia ? [pendencia] : []),
        updateMany: jest.fn(async ({ data }) => { pendencia.tentativas += data.tentativas.increment; }),
        deleteMany: jest.fn(async () => { pendencia = null; }),
    };
    service = new FotoPerfilService(repository, directory, s3, () => fila);
    repository.buscarPorId.mockResolvedValue({ _id: "u1", foto_perfil: `${s3.publicUrl}/perfil/foto.png` });

    await expect(service.remover("u1")).resolves.toMatchObject({ foto_perfil: null });
    expect(pendencia).toMatchObject({ chave: "perfil/foto.png", storage: "S3", bucket: "teste", tentativas: 1 });
    await reprocessarRemocoes(s3, fila);
    expect(pendencia.tentativas).toBe(2);
    await reprocessarRemocoes(s3, fila);
    expect(pendencia).toBeNull();
    await reprocessarRemocoes(s3, fila);
    expect(s3.client.send).toHaveBeenCalledTimes(3);
});

test("falha no rollback da foto registra aviso e preserva o erro original", async () => {
    const send = jest.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("cleanup indisponível"));
    service = new FotoPerfilService(repository, directory, { bucket: "teste", publicUrl: "https://publico.example.test", client: { send } });
    const warn = jest.spyOn(logger, "warn").mockImplementation(() => {});
    repository.atualizar.mockRejectedValueOnce(new Error("banco indisponível"));
    await expect(service.definir("u1", arquivo())).rejects.toThrow("banco indisponível");
    expect(warn).toHaveBeenCalledWith("Falha ao desfazer o upload da foto de perfil.");
    warn.mockRestore();
});

test("falha ao registrar pendência de remoção loga erro sem propagar exceção", async () => {
    const s3 = { bucket: "teste", publicUrl: "https://publico.example.test", client: { send: jest.fn().mockRejectedValueOnce(new Error("timeout S3")) } };
    const fila = {
        upsert: jest.fn().mockRejectedValueOnce(new Error("banco indisponível")),
    };
    const warn = jest.spyOn(logger, "warn").mockImplementation(() => {});
    const logError = jest.spyOn(logger, "error").mockImplementation(() => {});
    service = new FotoPerfilService(repository, directory, s3, () => fila);
    repository.buscarPorId.mockResolvedValue({ _id: "u1", foto_perfil: `${s3.publicUrl}/perfil/foto.png` });

    await expect(service.remover("u1")).resolves.toMatchObject({ foto_perfil: null });
    expect(logError).toHaveBeenCalledWith(
        "Falha ao registrar pendência de remoção de objeto.",
        expect.objectContaining({ chave: "perfil/foto.png", storage: "S3" }),
    );
    warn.mockRestore();
    logError.mockRestore();
});
