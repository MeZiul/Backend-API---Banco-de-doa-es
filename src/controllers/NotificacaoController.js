import NotificacaoService from "../services/NotificacaoService.js";
import CommonResponse from "../utils/helpers/CommonResponse.js";

class NotificacaoController {

    listar = async (req, res) => {
        const { page, limit } = req.query;

        const resultado = await NotificacaoService.listar(
            req.user.id,
            page,
            limit
        );

        return CommonResponse.success(res, resultado);
    }

    contarNaoLidas = async (req, res) => {
        const resultado = await NotificacaoService.contarNaoLidas(req.user.id);
        return CommonResponse.success(res, resultado);
    }

    marcarComoLida = async (req, res) => {
        const resultado = await NotificacaoService.marcarComoLida(req.params.id, req.user.id);
        return CommonResponse.success(res, resultado, 200, "Notificação marcada como lida.");
    }

    marcarTodasComoLidas = async (req, res) => {
        const resultado = await NotificacaoService.marcarTodasComoLidas(req.user.id);
        return CommonResponse.success(res, resultado, 200, resultado.mensagem);
    }

    apagar = async (req, res) => {
        const resultado = await NotificacaoService.apagar(req.params.id, req.user.id);
        return CommonResponse.success(res, resultado, 200, "Notificação apagada.");
    }

    apagarSelecionadas = async (req, res) => {
        const resultado = await NotificacaoService.apagarSelecionadas(req.body.ids, req.user.id);
        return CommonResponse.success(res, resultado, 200, "Notificações apagadas.");
    }

    apagarTodas = async (req, res) => {
        const resultado = await NotificacaoService.apagarTodas(req.user.id);
        return CommonResponse.success(res, resultado, 200, "Caixa de entrada limpa.");
    }

}

export default new NotificacaoController();
