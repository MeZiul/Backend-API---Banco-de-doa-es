function httpUrl(env, nome) {
    try {
        const url = new URL(env[nome]?.trim());
        if (["https:", "http:"].includes(url.protocol) && !url.username && !url.password && !url.search && !url.hash) {
            return url.href.replace(/\/+$/, "");
        }
    } catch {
        // A mensagem informa apenas o nome da variável.
    }
    throw new Error(`${nome} deve ser uma URL HTTP(S) válida quando S3_BUCKET está configurado.`);
}

export function lerConfiguracaoS3(env = process.env) {
    const bucket = env.S3_BUCKET?.trim();
    if (!bucket) return null;

    const publicUrl = httpUrl(env, "S3_PUBLIC_URL");
    const endpoint = httpUrl(env, "S3_ENDPOINT");
    const accessKeyId = env.S3_ACCESS_KEY_ID?.trim();
    const secretAccessKey = env.S3_SECRET_ACCESS_KEY?.trim();
    if (!accessKeyId || !secretAccessKey) {
        throw new Error("S3_ACCESS_KEY_ID e S3_SECRET_ACCESS_KEY são obrigatórios quando S3_BUCKET está configurado.");
    }

    return { bucket, publicUrl, cliente: {
        region: env.S3_REGION?.trim() || "garage",
        endpoint,
        forcePathStyle: true,
        credentials: { accessKeyId, secretAccessKey },
    } };
}
