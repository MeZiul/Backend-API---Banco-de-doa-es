import { DesativacaoContaService } from "../services/DesativacaoContaService.js";
import { perfilService } from "./services.perfil.container.js";

export const desativacaoContaService = new DesativacaoContaService({
    desativar: (usuarioId) => perfilService.desativarPerfil(usuarioId),
});
