import { desativacaoContaService, perfilService, usuarioService } from "../containers/services.index.js";
import FotoPerfilService from "../services/FotoPerfilService.js";
import CommonResponse from "../utils/helpers/CommonResponse.js";
import { atualizarPerfilSchema, confirmarDesativacaoSchema, gerenciarPerfilSchema, solicitarCodigoDesativacaoSchema } from "../utils/validators/schemas/zod/GerenciarPerfilSchema.js";
import { UsuarioCompletarCadastroSchema } from "../utils/validators/schemas/zod/UsuarioSchema.js";
class PerfilController {

    buscar = async (req, res, next) => {
        try {
            const usuario = await perfilService.buscarPerfil(req.user.id);
            return CommonResponse.success(res, usuario);
        } catch (error) {
            next(error);
        }
    }

    atualizar = async (req, res, next) => {
        try {
            const dados = atualizarPerfilSchema.parse(req.body);
            const usuario = await perfilService.atualizarPerfil(req.user.id, dados);
            return CommonResponse.success(res, usuario);
        } catch (error) {
            next(error);
        }
    }

    completarCadastro = async (req, res, next) => {
        try {
            // Valida os dados complementares recebidos
            const dados = UsuarioCompletarCadastroSchema.parse(req.body);

            // Utiliza exclusivamente o ID do usuário autenticado
            const usuario = await usuarioService.completarCadastro(req.user.id, dados);

            return CommonResponse.success(res, usuario);
        } catch (error) {
            next(error);
        }
    }

    enviarFoto = async (req, res, next) => {
        try {
            const usuario = await FotoPerfilService.definir(req.user.id, req.file);
            return CommonResponse.success(res, usuario, 200, "Foto de perfil atualizada.");
        } catch (error) {
            next(error);
        }
    }

    removerFoto = async (req, res, next) => {
        try {
            const usuario = await FotoPerfilService.remover(req.user.id);
            return CommonResponse.success(res, usuario, 200, "Foto de perfil removida.");
        } catch (error) {
            next(error);
        }
    }

    requisitosDesativacao = async (req, res, next) => {
        try {
            return CommonResponse.success(res, await desativacaoContaService.requisitos(req.user.id));
        } catch (error) {
            next(error);
        }
    }

    solicitarCodigoDesativacao = async (req, res, next) => {
        try {
            const { senha } = solicitarCodigoDesativacaoSchema.parse(req.body ?? {});
            const resultado = await desativacaoContaService.solicitarCodigo(req.user.id, senha);
            return CommonResponse.success(res, resultado, 200, "Enviamos um código para o seu e-mail.");
        } catch (error) {
            next(error);
        }
    }

    desativar = async (req, res, next) => {
        try {
            const dados = confirmarDesativacaoSchema.parse(req.body ?? {});
            await desativacaoContaService.confirmar(req.user.id, dados);
            return res.status(204).send();
        } catch (error) {
            next(error);
        }
    }

    gerenciarAcesso = async (req, res) => {
        try {
            const { id } = req.params;

            const dadosValidados = gerenciarPerfilSchema.parse(req.body);

            const usuarioAtualizado = await perfilService.alterarAcessoUsuario(id, dadosValidados);


            return CommonResponse.success(res, usuarioAtualizado);

        } catch (error) {
            console.error("❌ ERRO REAL NO PERFIL:", error);
            return this._handleError(res, error, "Erro ao atualizar controle de acesso.");
        }
    }

    _handleError(res, error, defaultMessage) {
        if (error.name === "ZodError") {
            return CommonResponse.error(
                res,
                400,
                'validationError',
                null,
                error.errors.map(e => ({ campo: e.path[0], mensagem: e.message })),
                "Erro de validação nos dados enviados."
            );
        }
        if (error.isOperational || error.statusCode) {
            return CommonResponse.error(
                res,
                error.statusCode || 400,
                error.errorType || 'perfilAcessoError',
                null,
                error.details || [],
                error.customMessage || error.message
            );
        }
        return CommonResponse.serverError(res, defaultMessage);
    }
}

export default new PerfilController();
