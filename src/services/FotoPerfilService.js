import { DeleteObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import PerfilRepository from "../repositories/PerfilRepository.js";
import { perfilUploadsDir } from "../config/uploads.js";
import { canonicalItemImage } from "../utils/itemImage.js";
import { CustomError } from "../utils/helpers/index.js";
import logger from "../utils/logger.js";
import { removerObjetoOuRegistrar } from "./RemocaoObjetoService.js";
import { ImagemItemService } from "./ImagemItemService.js";

const PREFIXO_LOCAL = "/uploads/perfil/";

// Reaproveita a configuração de S3 e a validação de imagem dos itens; só muda o destino.
export class FotoPerfilService extends ImagemItemService {
    constructor(repository, directory = perfilUploadsDir, s3 = null, filaRemocoes) {
        super(repository, directory, s3, filaRemocoes);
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
            await desfazer().catch((erro) => {
                if (erro.code !== "ENOENT") logger.warn("Falha ao desfazer o upload da foto de perfil.");
            });
            throw error;
        }
        await this.apagarArquivo(usuario.foto_perfil);
        return atualizado;
    }

    async remover(usuarioId) {
        const usuario = await this.repository.buscarPorId(usuarioId);
        if (!usuario) throw new CustomError({ statusCode: 404, customMessage: "Usuário não encontrado." });
        const atualizado = await this.repository.atualizar(usuarioId, { foto_perfil: null });
        await this.apagarArquivo(usuario.foto_perfil);
        return atualizado;
    }

    // Só apaga arquivos que esta própria rota criou; URLs externas (ex.: foto do Google) ficam intactas.
    async apagarArquivo(url) {
        if (!url) return;
        const s3 = this._getS3();
        const prefixoS3 = s3 ? `${s3.publicUrl}/perfil/` : null;
        const noS3 = prefixoS3 && url.startsWith(prefixoS3);
        const prefixo = noS3 ? prefixoS3 : PREFIXO_LOCAL;
        if (!url.startsWith(prefixo)) return;
        const nome = url.slice(prefixo.length);
        if (!nome || nome.includes("/") || nome.includes("\\") || [".", ".."].includes(nome)) return;
        await removerObjetoOuRegistrar(`perfil/${nome}`, {
            s3: noS3 ? s3 : null, diretorio: this.directory,
        }, this.filaRemocoes);
    }
}

export default new FotoPerfilService(PerfilRepository);
