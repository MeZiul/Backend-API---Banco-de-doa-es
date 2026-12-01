function parseTrustProxyHops(value = process.env.TRUST_PROXY_HOPS) {
    if (value === undefined || value === null || value === "") {
        return 0;
    }

    const normalizedValue = String(value).trim();

    if (!/^\d+$/.test(normalizedValue)) {
        throw new Error("TRUST_PROXY_HOPS deve ser um número inteiro maior ou igual a zero.");
    }

    return Number.parseInt(normalizedValue, 10);
}

// TRUST_PROXY_IPS: IPs internos (ex.: servidor do front) cujo X-Forwarded-For vale como IP do
// visitante. Qualquer outra origem tem o X-Forwarded-For ignorado e req.ip é o socket.
function parseTrustProxyIps(value = process.env.TRUST_PROXY_IPS) {
    return String(value ?? "").split(",").map((ip) => ip.trim()).filter(Boolean);
}

function configureTrustProxy(app, value = process.env.TRUST_PROXY_HOPS, ips = process.env.TRUST_PROXY_IPS) {
    const confiaveis = parseTrustProxyIps(ips);
    if (confiaveis.length > 0) {
        app.set("trust proxy", confiaveis);
        return confiaveis;
    }
    const hops = parseTrustProxyHops(value);
    app.set("trust proxy", hops);
    return hops;
}

export { configureTrustProxy, parseTrustProxyHops, parseTrustProxyIps };
