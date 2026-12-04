import express from "express";
import { asyncWrapper } from "../utils/helpers/index.js";
import UsuarioController from "../controllers/UsuarioController.js";
import AuthMiddleware, { SessionAuthMiddleware } from "../middlewares/AuthMiddleware.js";
import authorize from "../middlewares/authorize.js";
import EnsureCompleteRegistrationMiddleware from "../middlewares/EnsureCompleteRegistrationMiddleware.js";

import { registrationLimiter } from "../middlewares/rateLimiters.js";

const router = express.Router();
const ControllerUser = new UsuarioController();
const activeUserOnly = [AuthMiddleware, EnsureCompleteRegistrationMiddleware];

// Perfil público: visitante vê a versão pública; com sessão, dono e administrador veem mais.
const autenticacaoOpcional = (req, res, next) => {
  if (!req.headers.authorization) return next();
  return SessionAuthMiddleware(req, res, () => next());
};

router
  .post("/usuario", registrationLimiter, asyncWrapper(ControllerUser.cadastrar))

  .get("/usuario", ...activeUserOnly, asyncWrapper(ControllerUser.listar))

  .get("/usuario/:id/itens", autenticacaoOpcional, asyncWrapper(ControllerUser.listarItens))

  .get("/usuario/:id/avaliacoes", autenticacaoOpcional, asyncWrapper(ControllerUser.listarAvaliacoes))

  .patch("/usuario/:id/suspender", ...activeUserOnly, authorize("ADMINISTRADOR"), asyncWrapper(ControllerUser.suspender))

  .patch("/usuario/:id/reativar", ...activeUserOnly, authorize("ADMINISTRADOR"), asyncWrapper(ControllerUser.reativar))


  .get("/usuario/:id", autenticacaoOpcional, asyncWrapper(ControllerUser.buscarPorId))

  .put("/usuario/:id", ...activeUserOnly, asyncWrapper(ControllerUser.atualizar))

  .patch("/usuario/:id", ...activeUserOnly, asyncWrapper(ControllerUser.atualizarParcial))

  .delete("/usuario/:id", ...activeUserOnly, asyncWrapper(ControllerUser.excluir));

export default router;