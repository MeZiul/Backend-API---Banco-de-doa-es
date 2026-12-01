import rateLimit from "express-rate-limit";

// IPs internos isentos dos limitadores (ex.: o servidor do front, que faz toda a
// renderização a partir de um único IP). Com TRUST_PROXY_HOPS=0, req.ip é o endereço
// do socket e não pode ser forjado por cabeçalho.
// Limitadores desligados por padrão; RATE_LIMIT_ATIVO=true religa.
export function limitesAtivos(valor = process.env.RATE_LIMIT_ATIVO) {
    return valor === "true";
}

export function ignorarLimite(req) {
    return !limitesAtivos() || ipLivre(req);
}

export function ipLivre(req, lista = process.env.RATE_LIMIT_IPS_LIVRES) {
    if (!lista || !req?.ip) return false;
    return lista.split(",").map((ip) => ip.trim()).filter(Boolean).includes(req.ip);
}

export const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: ignorarLimite,
    message: {
        message:
            "Muitas tentativas de login. Tente novamente mais tarde."
    }
});

export const registrationLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: ignorarLimite,
    message: {
        message: "Muitas tentativas de cadastro. Tente novamente mais tarde."
    }
});

export const forgotPasswordLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: ignorarLimite,
    message: {
        message:
            "Muitas solicitações de recuperação de senha. Tente novamente mais tarde."
    }
});

export const passwordResetLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: ignorarLimite,
    message: {
        message: "Muitas tentativas de redefinição. Tente novamente mais tarde."
    }
});
