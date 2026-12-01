import ReporteProblemaService from "../services/ReporteProblemaService.js";
import CommonResponse from "../utils/helpers/CommonResponse.js";

class ReporteProblemaController {
    criar = async (req, res) => {
        const reporte = await ReporteProblemaService.criar(req.body, req.user?.id ?? null);
        return CommonResponse.success(res, reporte, 201, "Recebemos seu relato. Obrigado por ajudar a melhorar a Doaí!");
    }

    listar = async (req, res) => {
        return CommonResponse.success(res, await ReporteProblemaService.listar(req.query));
    }

    atualizar = async (req, res) => {
        const reporte = await ReporteProblemaService.atualizar(req.params.id, req.body);
        return CommonResponse.success(res, reporte, 200, "Reporte atualizado.");
    }
}

export default new ReporteProblemaController();
