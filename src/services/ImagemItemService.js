import ItemDoacaoRepository from "../repositories/ItemDoacaoRepository.js";
import { CustomError } from "../utils/helpers/index.js";
import { DeleteObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { itemUploadsDir } from "../config/uploads.js";
import { canonicalItemImage } from "../utils/itemImage.js";
import logger from "../utils/logger.js";

export class ImagemItemService {
    constructor(repository, directory = itemUploadsDir, s3 = null) {
        this.repository = repository;
        this.directory = directory;
        this.s3 = s3;
        this._s3Client = null;
    }

    _getS3() {
        if (this.s3) {
            return {
                client: this.s3.client,
                bucket: this.s3.bucket,
                publicUrl: this.s3.publicUrl.replace(/\/+$/, ""),
            };
        }
        const bucket = process.env.S3_BUCKET?.trim();
        if (!bucket) return null;
        const publicUrl = process.env.S3_PUBLIC_URL?.trim().replace(/\/+$/, "");
        if (!publicUrl) throw new Error("S3_PUBLIC_URL não configurado.");

        if (!this._s3Client) {
            const endpoint = process.env.S3_ENDPOINT?.trim() || undefined;
            const region = process.env.S3_REGION?.trim() || "garage";
            const accessKeyId = process.env.S3_ACCESS_KEY_ID?.trim();
            const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY?.trim();

            this._s3Client = new S3Client({
                region,
                endpoint,
                forcePathStyle: true,
                ...(accessKeyId && secretAccessKey ? { credentials: { accessKeyId, secretAccessKey } } : {}),
            });
        }

        return { client: this._s3Client, bucket, publicUrl };
    }

    async adicionarFotos(idItem, arquivos, usuarioAutenticadoId) {
        if (!arquivos?.length || arquivos.length > 5) {
            throw new CustomError({ statusCode: 400, customMessage: "Envie de uma a cinco imagens." });
        }
        const item = await this.repository.buscarPorId(idItem);
        if (!item) throw new CustomError({ statusCode: 404, customMessage: "Item não encontrado." });
        if (String(item.usuario_id) !== String(usuarioAutenticadoId)) {
            throw new CustomError({ statusCode: 403, customMessage: "Você não tem permissão para adicionar fotos a este item." });
        }
        if (item.status !== "DISPONIVEL") {
            throw new CustomError({ statusCode: 400, customMessage: `Não é possível alterar imagens. Status atual: ${item.status}.` });
        }
        if (item.fotos.length + arquivos.length > 5) {
            throw new CustomError({ statusCode: 400, customMessage: "O máximo permitido é 5 fotos por item." });
        }

        // Validate the entire batch before any public file is created.
        const imagens = [];
        for (const arquivo of arquivos) imagens.push(await canonicalItemImage(arquivo));
        const s3 = this._getS3();
        if (s3) {
            const enviados = [];
            try {
                const fotos = [];
                for (const [index, imagem] of imagens.entries()) {
                    const filename = `${crypto.randomBytes(16).toString("hex")}.${imagem.extension}`;
                    const key = `itens/${filename}`;
                    await s3.client.send(new PutObjectCommand({
                        Bucket: s3.bucket,
                        Key: key,
                        Body: imagem.buffer,
                        ContentType: imagem.mimetype,
                    }));
                    enviados.push(key);
                    fotos.push({
                        url: `${s3.publicUrl}/${key}`,
                        nome_original: arquivos[index].originalname,
                        tamanho: imagem.size,
                        mime_type: imagem.mimetype,
                    });
                }
                const atualizado = await this.repository.adicionarFotos(idItem, fotos, usuarioAutenticadoId);
                if (!atualizado) throw new CustomError({ statusCode: 404, customMessage: "Item não encontrado." });
                return atualizado;
            } catch (error) {
                await Promise.all(enviados.map(Key =>
                    s3.client.send(new DeleteObjectCommand({ Bucket: s3.bucket, Key })).catch(cleanupError => {
                        logger.warn("Falha ao remover objeto S3 durante rollback de upload.", {
                            key: Key,
                            error: cleanupError?.message ?? String(cleanupError),
                        });
                    })
                ));
                throw error;
            }
        }

        const escritos = [];
        try {
            await fs.mkdir(this.directory, { recursive: true });
            const fotos = [];
            for (const [index, imagem] of imagens.entries()) {
                const filename = `${crypto.randomBytes(16).toString("hex")}.${imagem.extension}`;
                const caminho = path.join(this.directory, filename);
                const handle = await fs.open(caminho, "wx");
                escritos.push(caminho);
                try { await handle.writeFile(imagem.buffer); } finally { await handle.close(); }
                fotos.push({ url: `/uploads/itens/${filename}`, nome_original: arquivos[index].originalname,
                    tamanho: imagem.size, mime_type: imagem.mimetype });
            }
            // The repository rechecks authorization, status and count under a database row lock.
            const atualizado = await this.repository.adicionarFotos(idItem, fotos, usuarioAutenticadoId);
            if (!atualizado) throw new CustomError({ statusCode: 404, customMessage: "Item não encontrado." });
            return atualizado;
        } catch (error) {
            await Promise.all(escritos.map(caminho => fs.unlink(caminho).catch(cleanupError => {
                if (cleanupError.code !== "ENOENT") throw cleanupError;
            })));
            throw error;
        }
    }

    async removerFoto(idItem, fotoId, usuarioId) {
        const item = await this.repository.buscarPorId(idItem);
        if (!item) throw new CustomError({ statusCode: 404, customMessage: "Item não encontrado." });
        if (String(item.usuario_id) !== String(usuarioId)) throw new CustomError({ statusCode: 403, customMessage: "Acesso negado." });
        const s3 = this._getS3();
        const s3Prefix = s3 ? `${s3.publicUrl}/itens/` : null;
        const foto = item.fotos.find(f => String(f._id ?? f.id) === String(fotoId) ||
            f.url === `/uploads/itens/${fotoId}` ||
            (s3Prefix && f.url === `${s3Prefix}${fotoId}`));
        if (!foto) throw new CustomError({ statusCode: 404, customMessage: "Foto não encontrada no registro do item." });

        let filename;
        let isS3 = false;
        if (s3Prefix && foto.url.startsWith(s3Prefix)) {
            filename = foto.url.slice(s3Prefix.length);
            isS3 = true;
        } else if (foto.url.startsWith("/uploads/itens/")) {
            filename = foto.url.slice("/uploads/itens/".length);
        } else {
            throw new CustomError({ statusCode: 400, customMessage: "Caminho de imagem inválido." });
        }

        if (!filename || path.basename(filename) !== filename || filename.includes("/") || filename.includes("\\")) {
            throw new CustomError({ statusCode: 400, customMessage: "Caminho de imagem inválido." });
        }
        // Preserve the physical file if database removal fails.
        const atualizado = await this.repository.atualizar(idItem, { $pull: { fotos: { _id: foto._id ?? foto.id } } });
        if (!atualizado) throw new CustomError({ statusCode: 404, customMessage: "Item não encontrado." });
        if (isS3) {
            const key = `itens/${filename}`;
            await s3.client.send(new DeleteObjectCommand({ Bucket: s3.bucket, Key: key })).catch(deleteError => {
                logger.warn("Falha ao remover objeto S3 após exclusão da foto no banco.", {
                    key,
                    error: deleteError?.message ?? String(deleteError),
                });
            });
        } else {
            await fs.unlink(path.join(this.directory, filename)).catch(error => { if (error.code !== "ENOENT") throw error; });
        }
        return atualizado;
    }
}

export default new ImagemItemService(new ItemDoacaoRepository());
