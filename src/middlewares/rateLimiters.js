import rateLimit from "express-rate-limit";

// IPs internos isentos dos limitadores (ex.: o servidor do front, que faz toda a
// renderização a partir de um único IP). Com TRUST_PROXY_HOPS=0, req.ip é o endereço
// do socket e não pode ser forjado por cabeçalho.
// Limitadores ligados por padrão; RATE_LIMIT_ATIVO=false desliga numa emergência.
// Os limites contam por visitante (req.ip vem do front via TRUST_PROXY_IPS) e foram
// dimensionados para uma turma inteira atrás do mesmo IP (NAT da faculdade).
export function limitesAtivos(valor = process.env.RATE_LIMIT_ATIVO) {
    return valor !== "false";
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
    limit: 60,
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
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: ignorarLimite,
    message: {
        message: "Muitas tentativas de cadastro. Tente novamente mais tarde."
    }
});

export const forgotPasswordLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 30,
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
    limit: 40,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: ignorarLimite,
    message: {
        message: "Muitas tentativas de redefinição. Tente novamente mais tarde."
    }
});

// Relatos de problema pela Central de Ajuda: generoso para uma turma no mesmo NAT, mas barra spam.
export const reporteLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: ignorarLimite,
    message: {
        message: "Muitos relatos enviados. Tente novamente mais tarde."
    }
});
