import rateLimit from "express-rate-limit";

function lerLimite(variavel, padrao) {
    const valor = Number(process.env[variavel]);

    return Number.isSafeInteger(valor) && valor > 0 ? valor : padrao;
}

export const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: lerLimite("LOGIN_RATE_LIMIT", 10),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        message:
            "Muitas tentativas de login. Tente novamente mais tarde."
    }
});

export const registrationLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: ("REGISTRATION_RATE_LIMIT", 5),
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: {
        message: "Muitas tentativas de cadastro. Tente novamente mais tarde."
    }
});

export const forgotPasswordLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 5,
    standardHeaders: "draft-8",
    legacyHeaders: false,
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
    message: {
        message: "Muitas tentativas de redefinição. Tente novamente mais tarde."
    }
});
