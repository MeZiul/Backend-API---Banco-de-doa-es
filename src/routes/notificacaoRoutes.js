import express from "express";
import NotificacaoController from "../controllers/NotificacaoController.js";
import AuthMiddleware from "../middlewares/AuthMiddleware.js";
import asyncWrapper from "../middlewares/asyncWrapper.js";
import { validate } from "../middlewares/validateMiddleware.js";
import { apagarNotificacoesSchema, notificacaoIdSchema, notificacaoQuerySchema } from "../utils/validators/schemas/zod/querys/NotificacaoQuerySchema.js"
import EnsureCompleteRegistrationMiddleware from "../middlewares/EnsureCompleteRegistrationMiddleware.js";

const router = express.Router();

router.use("/notificacoes", AuthMiddleware, EnsureCompleteRegistrationMiddleware);

router.get("/notificacoes",
    validate(notificacaoQuerySchema, 'query'),
    asyncWrapper(NotificacaoController.listar)
);

//Retorna quantidade não lida
router.get("/notificacoes/contador",
    asyncWrapper(NotificacaoController.contarNaoLidas)
);

//Marca uma específica como lida
router.patch(
    "/notificacoes/:id/ler",
    validate(notificacaoIdSchema, "params"),
    asyncWrapper(NotificacaoController.marcarComoLida)

);

//Marca todas como lidas
router.post(
    "/notificacoes/ler-tudo",
    asyncWrapper(NotificacaoController.marcarTodasComoLidas)
);

//Apaga as notificações selecionadas (até 100 por vez)
router.post(
    "/notificacoes/apagar",
    validate(apagarNotificacoesSchema, 'body'),
    asyncWrapper(NotificacaoController.apagarSelecionadas)
);

//Apaga uma notificação específica
router.delete(
    "/notificacoes/:id",
    validate(notificacaoIdSchema, 'params'),
    asyncWrapper(NotificacaoController.apagar)
);

//Limpa a caixa de entrada
router.delete(
    "/notificacoes",
    asyncWrapper(NotificacaoController.apagarTodas)
);

export default router;
