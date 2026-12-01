import AdministracaoRepository from "../repositories/AdministracaoRepository.js";
import fotoPerfilService from "../services/FotoPerfilService.js";
import notificacaoService from "../services/NotificacaoService.js";
import { itemDoacaoRepository, interesseRepository } from "./repositories.all.container.js";
import PerfilRepository from "../repositories/PerfilRepository.js";
import PerfilService from "../services/PerfilService.js";
import prismaTransactionManager from "../infra/PrismaTransactionManager.js";
import { autenticacaoService } from "./services.autenticacao.container.js";

export const perfilService = new PerfilService({
    perfilRepository: PerfilRepository,
    administracaoRepository: new AdministracaoRepository(),
    itemDoacaoRepository,
    interesseRepository,
    notificacaoService,
    fotoPerfilService,
    autenticacaoService,
    transactionManager: prismaTransactionManager,
});
