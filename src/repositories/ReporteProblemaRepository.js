import BaseRepository from "./base/BaseRepository.js";

class ReporteProblemaRepository extends BaseRepository {
  constructor() {
    super("reporteProblema");
  }

  listar({ page, limit, status, categoria }) {
    return this.listarComPaginacao(
      { ...(status ? { status } : {}), ...(categoria ? { categoria } : {}) },
      {
        page,
        limit,
        sort: { data_criacao: -1 },
        include: { usuario: { select: { id: true, nome: true, email: true } } },
      },
    );
  }

  contarPorStatus() {
    return this.delegate.groupBy({ by: ["status"], _count: { _all: true } });
  }
}

export default new ReporteProblemaRepository();
