import ReporteProblemaRepository from "../repositories/ReporteProblemaRepository.js";
import { CustomError } from "../utils/helpers/index.js";

export class ReporteProblemaService {
    constructor(repository) {
        this.repository = repository;
    }

    criar = async (dados, usuarioId = null) => {
        const reporte = await this.repository.criar({ ...dados, usuario_id: usuarioId });
        return { _id: reporte._id ?? reporte.id, status: reporte.status };
    }

    listar = async (filtros) => {
        const [lista, contagem] = await Promise.all([
            this.repository.listar(filtros),
            this.repository.contarPorStatus(),
        ]);
        const porStatus = Object.fromEntries(contagem.map((linha) => [linha.status, linha._count._all]));
        return { ...lista, por_status: porStatus };
    }

    atualizar = async (id, dados) => {
        const atualizado = await this.repository.atualizar(id, dados);
        if (!atualizado) throw new CustomError({ statusCode: 404, customMessage: "Reporte não encontrado." });
        return atualizado;
    }
}

export default new ReporteProblemaService(ReporteProblemaRepository);
