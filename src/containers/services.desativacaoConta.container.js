import { DesativacaoContaService } from "../services/DesativacaoContaService.js";
import { perfilService } from "./services.perfil.container.js";

export const desativacaoContaService = new DesativacaoContaService({
    validarSemDoacoesEmAndamento: perfilService.validarSemDoacoesEmAndamento,
    desativar: perfilService.desativarPerfil,
});
