import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import PerfilRepository from "../repositories/PerfilRepository.js";
import { perfilUploadsDir } from "../config/uploads.js";
import { canonicalItemImage } from "../utils/itemImage.js";
import { CustomError } from "../utils/helpers/index.js";
import logger from "../utils/logger.js";
import { ImagemItemService } from "./ImagemItemService.js";

const PREFIXO_LOCAL = "/uploads/perfil/";

// Reaproveita a configuração de S3 e a validação de imagem dos itens; só muda o destino.
export class FotoPerfilService extends ImagemItemService {
    constructor(repository, directory = perfilUploadsDir, s3 = null) {
        super(repository, directory, s3);
    }

    async definir(usuarioId, arquivo) {
        if (!arquivo) throw new CustomError({ statusCode: 400, customMessage: "Envie uma imagem no campo 'foto'." });
        const usuario = await this.repository.buscarPorId(usuarioId);
        if (!usuario) throw new CustomError({ statusCode: 404, customMessage: "Usuário não encontrado." });

        const imagem = await canonicalItemImage(arquivo);
        const filename = `${crypto.randomBytes(16).toString("hex")}.${imagem.extension}`;
        const s3 = this._getS3();
        let url;
        let desfazer;
        if (s3) {
            const Key = `perfil/${filename}`;
            await s3.client.send(new PutObjectCommand({ Bucket: s3.bucket, Key, Body: imagem.buffer, ContentType: imagem.mimetype }));
            url = `${s3.publicUrl}/${Key}`;
            desfazer = () => s3.client.send(new DeleteObjectCommand({ Bucket: s3.bucket, Key }));
        } else {
            await fs.mkdir(this.directory, { recursive: true });
            const caminho = path.join(this.directory, filename);
            await fs.writeFile(caminho, imagem.buffer, { flag: "wx" });
            url = `${PREFIXO_LOCAL}${filename}`;
            desfazer = () => fs.unlink(caminho);
        }

        let atualizado;
        try {
            atualizado = await this.repository.atualizar(usuarioId, { foto_perfil: url });
        } catch (error) {
            await desfazer().catch(() => {});
            throw error;
        }
        await this._apagarArquivo(usuario.foto_perfil);
        return atualizado;
    }

    async remover(usuarioId) {
        const usuario = await this.repository.buscarPorId(usuarioId);
        if (!usuario) throw new CustomError({ statusCode: 404, customMessage: "Usuário não encontrado." });
        const atualizado = await this.repository.atualizar(usuarioId, { foto_perfil: null });
        await this._apagarArquivo(usuario.foto_perfil);
        return atualizado;
    }

    // Só apaga arquivos que esta própria rota criou; URLs externas (ex.: foto do Google) ficam intactas.
    async _apagarArquivo(url) {
        if (!url) return;
        try {
            const s3 = this._getS3();
            const prefixoS3 = s3 ? `${s3.publicUrl}/perfil/` : null;
            if (prefixoS3 && url.startsWith(prefixoS3)) {
                const nome = url.slice(prefixoS3.length);
                if (path.basename(nome) === nome) await s3.client.send(new DeleteObjectCommand({ Bucket: s3.bucket, Key: `perfil/${nome}` }));
            } else if (url.startsWith(PREFIXO_LOCAL)) {
                const nome = url.slice(PREFIXO_LOCAL.length);
                if (path.basename(nome) === nome) await fs.unlink(path.join(this.directory, nome));
            }
        } catch (error) {
            if (error?.code !== "ENOENT") logger.warn("Falha ao apagar a foto de perfil anterior.", { error: error?.message ?? String(error) });
        }
    }
}

export default new FotoPerfilService(PerfilRepository);
