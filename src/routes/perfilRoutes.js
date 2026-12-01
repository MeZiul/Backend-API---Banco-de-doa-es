import express from 'express';

import PerfilController from '../controllers/PerfilController.js';
import AuthMiddleware from "../middlewares/AuthMiddleware.js";
import EnsureAdminMiddleware from "../middlewares/EnsureAdminMiddleware.js";
import EnsureActiveUserMiddleware from "../middlewares/EnsureActiveUserMiddleware.js";
import PreventEscalationMiddleware from "../middlewares/PreventEscalationMiddleware.js";
import { asyncWrapper } from "../utils/helpers/index.js";
import EnsureCompleteRegistrationMiddleware from "../middlewares/EnsureCompleteRegistrationMiddleware.js";
import { uploadFotos } from "../middlewares/uploadMiddleware.js";

const router = express.Router();
const activeUserOnly = [AuthMiddleware, EnsureCompleteRegistrationMiddleware];

router
    .get("/perfil", AuthMiddleware, asyncWrapper(PerfilController.buscar))
    .put("/perfil", ...activeUserOnly, asyncWrapper(PerfilController.atualizar))
    .post("/perfil/foto", ...activeUserOnly, uploadFotos.single("foto"), asyncWrapper(PerfilController.enviarFoto))
    .delete("/perfil/foto", ...activeUserOnly, asyncWrapper(PerfilController.removerFoto))
    .patch("/perfil/completar-cadastro", AuthMiddleware, asyncWrapper(PerfilController.completarCadastro))
    .get("/perfil/desativacao", AuthMiddleware, asyncWrapper(PerfilController.requisitosDesativacao))
    .post("/perfil/desativacao/codigo", AuthMiddleware, asyncWrapper(PerfilController.solicitarCodigoDesativacao))
    .delete("/perfil", AuthMiddleware, asyncWrapper(PerfilController.desativar))
    .patch(
        "/admin/usuarios/:id/perfil",
        ...activeUserOnly,
        EnsureActiveUserMiddleware,
        EnsureAdminMiddleware,
        PreventEscalationMiddleware,
        asyncWrapper(PerfilController.gerenciarAcesso)
    );

export default router;