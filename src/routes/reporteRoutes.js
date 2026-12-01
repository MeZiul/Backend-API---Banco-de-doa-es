import express from "express";
import ReporteProblemaController from "../controllers/ReporteProblemaController.js";
import AuthMiddleware, { SessionAuthMiddleware } from "../middlewares/AuthMiddleware.js";
import authorize from "../middlewares/authorize.js";
import EnsureCompleteRegistrationMiddleware from "../middlewares/EnsureCompleteRegistrationMiddleware.js";
import { reporteLimiter } from "../middlewares/rateLimiters.js";
import { validate } from "../middlewares/validateMiddleware.js";
import { asyncWrapper } from "../utils/helpers/index.js";
import { atualizarReporteSchema, criarReporteSchema, reporteIdSchema, reporteQuerySchema } from "../utils/validators/schemas/zod/ReporteSchema.js";

const router = express.Router();
const adminOnly = [AuthMiddleware, EnsureCompleteRegistrationMiddleware, authorize("ADMINISTRADOR")];

// Visitantes também podem relatar; com sessão, o relato fica ligado à conta.
const autenticacaoOpcional = (req, res, next) => {
    if (!req.headers.authorization) return next();
    return SessionAuthMiddleware(req, res, () => next());
};

router
    .post("/reportes", reporteLimiter, autenticacaoOpcional, validate(criarReporteSchema, "body"), asyncWrapper(ReporteProblemaController.criar))
    .get("/admin/reportes", ...adminOnly, validate(reporteQuerySchema, "query"), asyncWrapper(ReporteProblemaController.listar))
    .patch("/admin/reportes/:id", ...adminOnly, validate(reporteIdSchema, "params"), validate(atualizarReporteSchema, "body"), asyncWrapper(ReporteProblemaController.atualizar));

export default router;
