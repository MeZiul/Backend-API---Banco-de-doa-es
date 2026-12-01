import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import fs from "node:fs/promises";
import path from "node:path";
import { getPrisma } from "../config/prisma.js";
import { uploadsRoot } from "../config/uploads.js";
import logger from "../utils/logger.js";

const filaPadrao = () => getPrisma().objetoPendenteRemocao;
const CHAVE_OBJETO = /^(itens|perfil)\/[^/\\]+$/;

async function apagarObjeto({ storage, chave, bucket }, { s3, diretorio }) {
    if (!CHAVE_OBJETO.test(chave) || [".", ".."].includes(path.posix.basename(chave))) {
        throw new Error("Chave de storage inválida.");
    }
    if (storage === "S3" && (!s3 || s3.bucket !== bucket)) {
        throw new Error("Bucket da pendência indisponível.");
    }

    try {
        if (storage === "S3") {
            await s3.client.send(new DeleteObjectCommand({ Bucket: bucket, Key: chave }));
        } else {
            const arquivo = diretorio ? path.join(diretorio, path.posix.basename(chave)) : path.join(uploadsRoot, chave);
            await fs.unlink(arquivo);
        }
    } catch (error) {
        if (error.code !== "ENOENT" && error.name !== "NoSuchKey") throw error;
    }
}

export async function removerObjetoOuRegistrar(chave, destino, fila = filaPadrao) {
    const objeto = { storage: destino.s3 ? "S3" : "LOCAL", chave, bucket: destino.s3?.bucket ?? "" };
    try {
        await apagarObjeto(objeto, destino);
    } catch (error) {
        logger.warn("Falha ao remover objeto. Registrando para nova tentativa.", { chave, storage: objeto.storage });
        try {
            await fila().upsert({
                where: { storage_bucket_chave: objeto },
                create: { ...objeto, tentativas: 1 },
                update: {},
            });
        } catch (queueError) {
            logger.error("Falha ao registrar pendência de remoção de objeto.", {
                chave,
                storage: objeto.storage,
                erro: queueError?.message,
            });
        }
    }
}

export async function reprocessarRemocoes(s3, fila = filaPadrao()) {
    const pendencias = await fila.findMany({
        where: { OR: [{ storage: "LOCAL" }, ...(s3 ? [{ storage: "S3", bucket: s3.bucket }] : [])] },
        orderBy: [{ tentativas: "asc" }, { criado_em: "asc" }],
        take: 50,
    });
    for (const pendencia of pendencias) {
        const where = { id: pendencia.id };
        try {
            await apagarObjeto(pendencia, { s3 });
        } catch (error) {
            await fila.updateMany({ where, data: { tentativas: { increment: 1 } } });
            logger.warn("Nova tentativa de remover objeto falhou.", { chave: pendencia.chave, storage: pendencia.storage });
            continue;
        }
        await fila.deleteMany({ where });
    }
}

export function iniciarReprocessamentoDeObjetos(s3) {
    let executando = false;
    const executar = async () => {
        if (executando) return;
        executando = true;
        try {
            await reprocessarRemocoes(s3);
        } catch {
            logger.warn("Falha ao consultar pendências de remoção de objetos.");
        } finally {
            executando = false;
        }
    };
    void executar();
    setInterval(executar, 60_000).unref();
}
