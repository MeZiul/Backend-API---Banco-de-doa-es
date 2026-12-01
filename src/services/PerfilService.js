import { notificarInteressadosDoCancelamento } from "../utils/helpers/notificationHelper.js";
import { CustomError, ensureAdmin, getActorId } from "../utils/helpers/index.js";

class PerfilService {
    constructor({
        perfilRepository,
        autenticacaoService,
        transactionManager,
        administracaoRepository,
        itemDoacaoRepository,
        interesseRepository,
        notificacaoService,
        fotoPerfilService,
    }) {
        this.repository = perfilRepository;
        this.autenticacaoService = autenticacaoService;
        this.transactionManager = transactionManager;
        this.administracaoRepository = administracaoRepository;
        this.itemDoacaoRepository = itemDoacaoRepository;
        this.interesseRepository = interesseRepository;
        this.notificacaoService = notificacaoService;
        this.fotoPerfilService = fotoPerfilService;
    }

    alterarAcessoUsuario = async (usuarioId, dadosControle, ator) => {
        ensureAdmin(ator);
        if (!dadosControle.perfil && !dadosControle.situacao) {
            throw new CustomError({
                statusCode: 400,
                customMessage: "É necessário informar o novo 'perfil' ou a nova 'situacao' para atualização."
            });
        }

        return this.transactionManager.run(async () => {
            const usuarioAtualizado = await this.repository.atualizar(usuarioId, dadosControle);

            if (!usuarioAtualizado) {
                throw new CustomError({
                    statusCode: 404,
                    customMessage: "Usuário alvo não encontrado."
                });
            }

            await this.administracaoRepository.criar({
                administrador_id: getActorId(ator),
                tipo_acao: "ALTERACAO_ACESSO_USUARIO",
                tipo_alvo: "USUARIO",
                alvo_id: usuarioId,
                acao_tomada: Object.entries(dadosControle).map(([campo, valor]) => `${campo}=${valor}`).join(", "),
                data_acao: new Date(),
            });
            await this.autenticacaoService.revogarSessoesUsuario(usuarioId);
            return usuarioAtualizado;
        });
    }

    buscarPerfil = async (usuarioId) => {
        const usuario = await this.repository.buscarPorId(usuarioId);

        if (!usuario) {
            throw new CustomError({
                statusCode: 404,
                customMessage: "Usuário não encontrado.",
            });
        }

        return usuario;
    }

    atualizarPerfil = async (usuarioId, dados) => {
        const usuario = await this.buscarPerfil(usuarioId);
        const { email, foto_perfil, ...dadosPermitidos } = dados;
        if (email !== undefined && email.trim().toLowerCase() !== usuario.email.trim().toLowerCase()) {
            throw new CustomError({
                statusCode: 400,
                customMessage: "A alteração de e-mail requer confirmação e não pode ser feita por esta rota.",
            });
        }
        if (Object.keys(dadosPermitidos).length === 0) return usuario;
        return this.repository.atualizar(usuarioId, dadosPermitidos);
    }

    validarSemDoacoesEmAndamento = async (usuarioId) => {
        const itens = await this.itemDoacaoRepository.buscarEmAndamentoPorUsuario(usuarioId);
        if (itens.length > 0) {
            throw new CustomError({
                statusCode: 400,
                customMessage: "Você possui doações em andamento. Finalize-as antes de desativar a conta.",
            });
        }
    }

    desativarPerfil = async (usuarioId, consumirCodigo) => {
        const { foto, itens } = await this.transactionManager.run(async () => {
            const usuario = await this.buscarPerfil(usuarioId);
            if (usuario.situacao === "INATIVO") {
                throw new CustomError({ statusCode: 400, customMessage: "A conta já está inativa." });
            }

            await this.validarSemDoacoesEmAndamento(usuarioId);
            const itens = await this.itemDoacaoRepository.cancelarItensDisponiveisPorUsuario(usuarioId);
            await this.repository.atualizar(usuarioId, { situacao: "INATIVO", foto_perfil: null });
            await this.autenticacaoService.revogarSessoesUsuario(usuarioId);
            if (consumirCodigo) await consumirCodigo();
            return { foto: usuario.foto_perfil, itens };
        }, { isolationLevel: "Serializable" });

        if (foto) await this.fotoPerfilService.apagarArquivo(foto);
        for (const item of itens) {
            await notificarInteressadosDoCancelamento(this.interesseRepository, this.notificacaoService, item.id, item.titulo);
        }
        return { message: "Conta desativada com sucesso." };
    }
}

export default PerfilService;
