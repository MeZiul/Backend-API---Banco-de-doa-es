import { beforeEach, afterEach, describe, expect, jest, test } from "@jest/globals";
import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import express from "express";
import request from "supertest";
import { ImagemItemService } from "../../services/ImagemItemService.js";
import { canonicalItemImage } from "../../utils/itemImage.js";
import { uploadFotos } from "../../middlewares/uploadMiddleware.js";
import logger from "../../utils/logger.js";

const S3_ENV_KEYS = ["S3_ENDPOINT", "S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "S3_PUBLIC_URL"];
let directory, service, repository, png, savedS3Env;
const image = (buffer = png, mimetype = "image/png", originalname = "photo.html") => ({ buffer, mimetype, originalname });
beforeEach(async () => {
    savedS3Env = Object.fromEntries(S3_ENV_KEYS.map(key => [key, process.env[key]]));
    for (const key of S3_ENV_KEYS) delete process.env[key];
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "doai-upload-test-"));
    png = await sharp({ create: { width: 3, height: 2, channels: 3, background: "red" } }).png().toBuffer();
    repository = {
        buscarPorId: jest.fn().mockResolvedValue({ usuario_id: "owner", status: "DISPONIVEL", fotos: [] }),
        adicionarFotos: jest.fn().mockImplementation(async (id, fotos) => ({ fotos })),
        atualizar: jest.fn().mockResolvedValue({ fotos: [] }),
    };
    service = new ImagemItemService(repository, path.join(directory, "itens"));
});
afterEach(async () => {
    for (const key of S3_ENV_KEYS) {
        if (savedS3Env[key] === undefined) delete process.env[key];
        else process.env[key] = savedS3Env[key];
    }
    await fs.rm(directory, { recursive: true, force: true });
});

describe("Item images: untrusted bytes and compensation", () => {
    test.each(["jpeg", "png", "webp"])("decodes and reencodes %s with canonical extension and MIME", async format => {
        const buffer = await sharp(png).toFormat(format).toBuffer();
        const output = await service.adicionarFotos("item", [image(buffer, `image/${format}`)], "owner");
        const foto = output.fotos[0];
        expect(foto.url).toMatch(new RegExp(`^/uploads/itens/[a-f0-9]{32}\\.${format === "jpeg" ? "jpg" : format}$`));
        const saved = await fs.readFile(path.join(service.directory, path.basename(foto.url)));
        expect((await sharp(saved).metadata()).format).toBe(format);
        expect(foto.tamanho).toBe(saved.length);
        expect(foto.mime_type).toBe(`image/${format}`);
    });
    test.each([
        ["HTML", Buffer.from("<html><script>alert(1)</script></html>"), "image/jpeg"],
        ["SVG", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), "image/png"],
        ["fake signature", Buffer.from([255,216,255,0,0,0]), "image/jpeg"],
        ["oversized", Buffer.alloc(5 * 1024 * 1024 + 1), "image/png"],
    ])("rejects %s without filesystem writes", async (name, buffer, mime) => {
        await expect(service.adicionarFotos("item", [image(buffer, mime)], "owner")).rejects.toMatchObject({ statusCode: 400 });
        expect(await fs.readdir(directory)).toEqual([]);
        expect(repository.adicionarFotos).not.toHaveBeenCalled();
    });
    test("rejects MIME mismatch, truncated pixels and excessive dimensions", async () => {
        await expect(canonicalItemImage(image(png, "image/jpeg"))).rejects.toMatchObject({ statusCode: 400 });
        await expect(canonicalItemImage(image(png.subarray(0, png.length - 20)))).rejects.toMatchObject({ statusCode: 400 });
        const wide = await sharp({ create: { width: 4097, height: 1, channels: 3, background: "red" } }).png().toBuffer();
        await expect(canonicalItemImage(image(wide))).rejects.toMatchObject({ statusCode: 400 });
    });
    test("rejects PNG animation chunks before decoding", async () => {
        const animation = Buffer.concat([png.subarray(0, 8), Buffer.from([0,0,0,0]), Buffer.from("acTL"), Buffer.alloc(4), png.subarray(8)]);
        await expect(canonicalItemImage(image(animation))).rejects.toMatchObject({ statusCode: 400 });
    });
    test("removes appended HTML payload from accepted image", async () => {
        const marker = Buffer.from("<script>unsafe-marker</script>");
        const canonical = await canonicalItemImage(image(Buffer.concat([png, marker])));
        expect(canonical.buffer.includes(marker)).toBe(false);
    });
    test("checks ownership before any public directory or file is created", async () => {
        await expect(service.adicionarFotos("item", [image()], "other")).rejects.toMatchObject({ statusCode: 403 });
        expect(await fs.readdir(directory)).toEqual([]);
    });
    test("validates the whole batch before writing the first file", async () => {
        await expect(service.adicionarFotos("item", [image(), image(Buffer.from("html"))], "owner")).rejects.toMatchObject({ statusCode: 400 });
        expect(await fs.readdir(directory)).toEqual([]);
    });
    test.each([new Error("database failure"), null])("cleans its own newly written files on persistence failure %s", async result => {
        if (result) repository.adicionarFotos.mockRejectedValue(result);
        else repository.adicionarFotos.mockResolvedValue(null);
        await expect(service.adicionarFotos("item", [image(), image()], "owner")).rejects.toBeDefined();
        expect(await fs.readdir(service.directory)).toEqual([]);
    });
    test("rejects empty batches and aggregate count above five", async () => {
        await expect(service.adicionarFotos("item", [], "owner")).rejects.toMatchObject({ statusCode: 400 });
        repository.buscarPorId.mockResolvedValue({ usuario_id: "owner", status: "DISPONIVEL", fotos: Array(5).fill({}) });
        await expect(service.adicionarFotos("item", [image()], "owner")).rejects.toMatchObject({ statusCode: 400 });
    });
    test("removing a photo is blocked once the ad is no longer available", async () => {
        repository.buscarPorId.mockResolvedValue({ usuario_id: "owner", status: "RESERVADO", fotos: [{ _id: "photo", url: "/uploads/itens/abcdef.png" }] });
        await expect(service.removerFoto("item", "photo", "owner")).rejects.toMatchObject({ statusCode: 400 });
        expect(repository.atualizar).not.toHaveBeenCalled();
    });
    test("exact matching prevents partial filename deletion and database failure preserves file", async () => {
        await fs.mkdir(service.directory);
        await fs.writeFile(path.join(service.directory, "abcdef.png"), png);
        repository.buscarPorId.mockResolvedValue({ usuario_id: "owner", status: "DISPONIVEL", fotos: [{ _id: "photo", url: "/uploads/itens/abcdef.png" }] });
        await expect(service.removerFoto("item", "abc", "owner")).rejects.toMatchObject({ statusCode: 404 });
        repository.atualizar.mockRejectedValue(new Error("database failure"));
        await expect(service.removerFoto("item", "photo", "owner")).rejects.toThrow("database failure");
        expect(await fs.readFile(path.join(service.directory, "abcdef.png"))).toEqual(png);
    });
    test("multer bounds file size and count without disk storage", async () => {
        const app = express();
        app.post("/upload", uploadFotos.array("fotos", 5), (req, res) => res.json({ count: req.files.length }));
        app.use((err, req, res, next) => res.status(400).json({ code: err.code }));
        const large = await request(app).post("/upload").attach("fotos", Buffer.alloc(5 * 1024 * 1024 + 1), { filename: "large.png", contentType: "image/png" });
        expect(large.status).toBe(400);
        expect(large.body.code).toBe("LIMIT_FILE_SIZE");
        let six = request(app).post("/upload");
        for (let i = 0; i < 6; i++) six = six.attach("fotos", png, { filename: "x.png", contentType: "image/png" });
        expect((await six).status).toBe(400);
        const single = await request(app).post("/upload").attach("fotos", png, { filename: "x.html", contentType: "image/png" });
        expect(single.status).toBe(200);
        let five = request(app).post("/upload");
        for (let i = 0; i < 5; i++) five = five.attach("fotos", png, { filename: "x.png", contentType: "image/png" });
        expect((await five).status).toBe(200);
    });
});

describe("Item images: S3 bucket storage", () => {
    let s3Client, s3Service, fila;
    const publicUrl = "https://doai-imagens.web.fslab.dev";

    beforeEach(() => {
        s3Client = { send: jest.fn().mockResolvedValue({}) };
        fila = { upsert: jest.fn() };
        s3Service = new ImagemItemService(repository, path.join(directory, "itens"), {
            client: s3Client,
            bucket: "doai-imagens",
            publicUrl,
        }, () => fila);
    });

    test.each(["jpeg", "png", "webp"])("uploads %s to S3 under itens/ and returns public bucket URL", async format => {
        const buffer = await sharp(png).toFormat(format).toBuffer();
        const ext = format === "jpeg" ? "jpg" : format;
        const output = await s3Service.adicionarFotos("item", [image(buffer, `image/${format}`, `foto.${ext}`)], "owner");

        expect(s3Client.send).toHaveBeenCalledTimes(1);
        const cmd = s3Client.send.mock.calls[0][0];
        expect(cmd).toBeInstanceOf(PutObjectCommand);
        expect(cmd.input.Bucket).toBe("doai-imagens");
        expect(cmd.input.Key).toMatch(new RegExp(`^itens/[a-f0-9]{32}\\.${ext}$`));
        expect(cmd.input.ContentType).toBe(`image/${format}`);
        expect((await sharp(cmd.input.Body).metadata()).format).toBe(format);

        const foto = output.fotos[0];
        expect(foto).toEqual({
            url: `${publicUrl}/${cmd.input.Key}`,
            nome_original: `foto.${ext}`,
            tamanho: cmd.input.Body.length,
            mime_type: `image/${format}`,
        });
        expect(await fs.readdir(directory)).toEqual([]);
    });

    test("uploads batch of 5 images to S3 preserving fotos[] contract", async () => {
        const files = Array.from({ length: 5 }, (_, i) => image(png, "image/png", `f${i}.png`));
        const output = await s3Service.adicionarFotos("item", files, "owner");

        expect(s3Client.send).toHaveBeenCalledTimes(5);
        expect(output.fotos).toHaveLength(5);
        for (const [i, foto] of output.fotos.entries()) {
            expect(foto.url).toMatch(/^https:\/\/doai-imagens\.web\.fslab\.dev\/itens\/[a-f0-9]{32}\.png$/);
            expect(foto.nome_original).toBe(`f${i}.png`);
        }
    });

    test("validates whole batch before sending any object to S3", async () => {
        await expect(s3Service.adicionarFotos("item", [image(), image(Buffer.from("html"))], "owner"))
            .rejects.toMatchObject({ statusCode: 400 });
        expect(s3Client.send).not.toHaveBeenCalled();
        expect(repository.adicionarFotos).not.toHaveBeenCalled();
    });

    test("rolls back already uploaded S3 objects when a mid-batch PutObject fails", async () => {
        s3Client.send
            .mockResolvedValueOnce({})
            .mockRejectedValueOnce(new Error("S3 upload failure"))
            .mockResolvedValue({});

        await expect(s3Service.adicionarFotos("item", [image(), image(), image()], "owner"))
            .rejects.toThrow("S3 upload failure");

        expect(repository.adicionarFotos).not.toHaveBeenCalled();
        expect(s3Client.send).toHaveBeenCalledTimes(3);
        const putCmd = s3Client.send.mock.calls[0][0];
        const delCmd = s3Client.send.mock.calls[2][0];
        expect(delCmd).toBeInstanceOf(DeleteObjectCommand);
        expect(delCmd.input).toEqual({ Bucket: "doai-imagens", Key: putCmd.input.Key });
    });

    test.each([new Error("database failure"), null])("rolls back all uploaded S3 objects on persistence failure %s", async result => {
        if (result) repository.adicionarFotos.mockRejectedValue(result);
        else repository.adicionarFotos.mockResolvedValue(null);

        await expect(s3Service.adicionarFotos("item", [image(), image()], "owner")).rejects.toBeDefined();

        const putKeys = s3Client.send.mock.calls
            .map(c => c[0])
            .filter(cmd => cmd instanceof PutObjectCommand)
            .map(cmd => cmd.input.Key);
        const delCalls = s3Client.send.mock.calls
            .map(c => c[0])
            .filter(cmd => cmd instanceof DeleteObjectCommand)
            .map(cmd => cmd.input);

        expect(putKeys).toHaveLength(2);
        expect(delCalls).toEqual(putKeys.map(Key => ({ Bucket: "doai-imagens", Key })));
    });

    test("removes S3 object by photo id or filename and preserves object if DB removal fails", async () => {
        repository.buscarPorId.mockResolvedValue({
            usuario_id: "owner",
            status: "DISPONIVEL",
            fotos: [{ _id: "photo-1", url: `${publicUrl}/itens/abcdef1234.png` }],
        });

        await s3Service.removerFoto("item", "photo-1", "owner");
        expect(repository.atualizar).toHaveBeenCalledWith("item", { $pull: { fotos: { _id: "photo-1" } } });
        expect(s3Client.send).toHaveBeenCalledTimes(1);
        const delById = s3Client.send.mock.calls[0][0];
        expect(delById).toBeInstanceOf(DeleteObjectCommand);
        expect(delById.input).toEqual({ Bucket: "doai-imagens", Key: "itens/abcdef1234.png" });

        s3Client.send.mockClear();
        await s3Service.removerFoto("item", "abcdef1234.png", "owner");
        expect(s3Client.send).toHaveBeenCalledTimes(1);

        s3Client.send.mockClear();
        repository.atualizar.mockRejectedValueOnce(new Error("database failure"));
        await expect(s3Service.removerFoto("item", "photo-1", "owner")).rejects.toThrow("database failure");
        expect(s3Client.send).not.toHaveBeenCalled();
    });

    test("rejects foreign S3 URL or path traversal on removerFoto", async () => {
        repository.buscarPorId.mockResolvedValue({
            usuario_id: "owner",
            status: "DISPONIVEL",
            fotos: [{ _id: "photo-bad", url: "https://other-bucket.example/itens/evil.png" }],
        });
        await expect(s3Service.removerFoto("item", "photo-bad", "owner")).rejects.toMatchObject({ statusCode: 400 });

        repository.buscarPorId.mockResolvedValue({
            usuario_id: "owner",
            status: "DISPONIVEL",
            fotos: [{ _id: "photo-trav", url: `${publicUrl}/itens/../secret.png` }],
        });
        await expect(s3Service.removerFoto("item", "photo-trav", "owner")).rejects.toMatchObject({ statusCode: 400 });
        expect(repository.atualizar).not.toHaveBeenCalled();
        expect(s3Client.send).not.toHaveBeenCalled();
    });

    test("defaults S3Client region to garage with forcePathStyle and reuses lazy instance", async () => {
        process.env.S3_BUCKET = "doai-imagens";
        process.env.S3_PUBLIC_URL = publicUrl;
        process.env.S3_ENDPOINT = "https://s3.example.test";
        process.env.S3_ACCESS_KEY_ID = "mock-access";
        process.env.S3_SECRET_ACCESS_KEY = "mock-secret";
        delete process.env.S3_REGION;

        const envService = new ImagemItemService(repository, path.join(directory, "itens"));
        const config = envService._getS3();
        const secondConfig = envService._getS3();

        expect(config.bucket).toBe("doai-imagens");
        expect(config.publicUrl).toBe(publicUrl);
        expect(config.client.config.forcePathStyle).toBe(true);
        expect(await config.client.config.region()).toBe("garage");
        expect(secondConfig.client).toBe(config.client);
    });

    test("logs warning and resolves removerFoto when S3 DeleteObject fails after DB pull", async () => {
        const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});
        repository.buscarPorId.mockResolvedValue({
            usuario_id: "owner",
            status: "DISPONIVEL",
            fotos: [{ _id: "photo-1", url: `${publicUrl}/itens/abcdef1234.png` }],
        });
        s3Client.send.mockRejectedValueOnce(new Error("S3 delete timeout"));

        const result = await s3Service.removerFoto("item", "photo-1", "owner");

        expect(result).toEqual({ fotos: [] });
        expect(repository.atualizar).toHaveBeenCalledWith("item", { $pull: { fotos: { _id: "photo-1" } } });
        expect(warnSpy).toHaveBeenCalledTimes(1);
        expect(fila.upsert).toHaveBeenCalledWith(expect.objectContaining({
            create: { chave: "itens/abcdef1234.png", bucket: "doai-imagens", storage: "S3", tentativas: 1 },
        }));
    });

    test("logs warning when S3 DeleteObject fails during upload rollback and still rethrows original error", async () => {
        const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => {});
        repository.adicionarFotos.mockRejectedValueOnce(new Error("database failure"));
        s3Client.send
            .mockResolvedValueOnce({})
            .mockRejectedValueOnce(new Error("S3 rollback failure"));

        await expect(s3Service.adicionarFotos("item", [image()], "owner")).rejects.toThrow("database failure");

        expect(warnSpy).toHaveBeenCalledTimes(1);
    });
});
