import { CustomError } from "../utils/helpers/index.js";
import { notificarInteressadosDoCancelamento } from "../utils/helpers/notificationHelper.js";
import { normalizarCPF, validarCPF } from "../utils/verificarCPF.js";

const VERSAO_TERMOS = "1.0";
const STATUS_ITENS_PUBLICOS = ["DISPONIVEL", "DOADO"];

class UsuarioService {
  constructor({
    usuarioRepository,
    itemDoacaoRepository,
    avaliacaoRepository,
    autenticacaoService,
    fotoPerfilService,
    interesseRepository,
    notificacaoService,
    transactionManager = { run: (operation) => operation() },
  }) {
    this.repository = usuarioRepository;
    this.itemDoacaoRepository = itemDoacaoRepository;
    this.avaliacaoRepository = avaliacaoRepository;
    this.autenticacaoService = autenticacaoService;
    this.fotoPerfilService = fotoPerfilService;
    this.interesseRepository = interesseRepository;
    this.notificacaoService = notificacaoService;
    this.transactionManager = transactionManager;
  }

  async cadastrar(dados) {
    const emailExiste = await this.repository.buscarPorEmail(dados.email);
    if (emailExiste) {
      throw new CustomError({
        statusCode: 409,
        errorType: 'emailAlreadyExists',
        field: 'email',
        customMessage: 'E-mail já cadastrado. Faça login ou recupere sua senha.'
      });
    }

    const cpfValidado = await validarCPF(dados.cpf);
    if (!cpfValidado) {
      throw new CustomError({
        statusCode: 400,
        customMessage: "CPF inválido.",
      });
    }

    const cpf = normalizarCPF(dados.cpf);
    const cpfExiste = await this.repository.buscarPorCpf(cpf);
    if (cpfExiste) {
      throw new CustomError({
        statusCode: 409,
        errorType: 'cpfAlreadyExists',
        field: 'cpf',
        customMessage: 'CPF já cadastrado. Faça login ou recupere sua senha.'
      });
    }

    let authUser;
    try {
      authUser = await this.autenticacaoService.cadastrar({ ...dados, cpf });
    } catch (error) {
      // Better Auth pode ocultar o erro unique do Prisma durante um cadastro concorrente.
      const cpfCadastrado = await this.repository.buscarPorCpf(cpf);
      if (cpfCadastrado) {
        throw new CustomError({
          statusCode: 409,
          errorType: 'cpfAlreadyExists',
          field: 'cpf',
          customMessage: 'CPF já cadastrado. Faça login ou recupere sua senha.'
        });
      }
      throw error;
    }
    const usuarioCriado = await this.repository.buscarPorId(authUser.id);

    if (!usuarioCriado) {
      throw new CustomError({
        statusCode: 409,
        customMessage:
          "E-mail já cadastrado. Faça login ou recupere sua senha.",
      });
    }

    return usuarioCriado;
  }

  async completarCadastro(id, dados) {
    const usuario = await this.ensureExists(id);

    // Somente contas ativas podem concluir o cadastro
    if (usuario.situacao !== "ATIVO") {
      throw new CustomError({ statusCode: 403, customMessage: "Esta conta não possui permissão para completar o cadastro" });
    }

    // Impede que a operação seja utilizada para alterar um cadastro concluído
    if (usuario.cadastro_completo) {
      throw new CustomError({ statusCode: 409, customMessage: "O cadastro deste usuário já está completo" });
    }

    // Confirma o aceite dos termos
    if (dados.termos !== true) {
      throw new CustomError({ statusCode: 400, field: "termos", customMessage: "É necessário aceitar os termos de uso" });
    }

    // Valida e normaliza o CPF
    if (!validarCPF(dados.cpf)) {
      throw new CustomError({ statusCode: 400, field: "cpf", customMessage: "CPF inválido" });
    }

    const cpf = normalizarCPF(dados.cpf);
    const cpfExiste = await this.repository.buscarPorCpf(cpf);

    // Permite um CPF que já pertença ao próprio usuário
    if (cpfExiste && String(cpfExiste._id) !== String(id)) {
      throw new CustomError({ statusCode: 409, errorType: "cpfAlreadyExists", field: "cpf", customMessage: "CPF já cadastrado" });
    }

    let usuarioAtualizado;

    try {
      usuarioAtualizado = await this.repository.completarCadastro(id, {
        cpf,
        telefone: dados.telefone,
        cidade: dados.cidade,
        uf: dados.uf,
        termos_aceitos_em: new Date(),
        versao_termos: VERSAO_TERMOS,
      });
    } catch (error) {
      // Trata conflitos de unicidade durante requisições simultâneas
      if (error?.code === 11000 || error?.code === "P2002") {
        throw new CustomError({ statusCode: 409, errorType: "cpfAlreadyExists", field: "cpf", customMessage: "CPF já cadastrado" });
      }

      throw error;
    }

    // Protege contra alterações concorrentes no estado da conta
    if (!usuarioAtualizado) {
      throw new CustomError({ statusCode: 409, customMessage: "Não foi possível completar o cadastro. Verifique a situação atual da conta" });
    }

    return usuarioAtualizado;
  }

  async atualizar(id, dados, actor = null) {
    await this.ensureExists(id);

    if (actor && actor.perfil !== "ADMINISTRADOR" && actor.id !== id) {
      throw new CustomError({
        statusCode: 403,
        customMessage: "Você não tem permissão para atualizar este usuário.",
      });
    }

    const { senha, email, foto_perfil, cpf, perfil, situacao, ...dadosPermitidos } = dados;
    return this.repository.atualizar(id, dadosPermitidos);
  }

  async excluir(id, senha, actor) {
    if (actor?.id !== id) {
      throw new CustomError({
        statusCode: 403,
        customMessage: "Somente o titular pode excluir a própria conta com senha.",
      });
    }

    const { foto, itens } = await this.transactionManager.run(async () => {
      const usuario = await this.ensureExists(id);
      const senhaCorreta = await this.autenticacaoService.verificarSenhaUsuario(id, senha);
      if (!senhaCorreta) {
        throw new CustomError({ statusCode: 401, customMessage: "Senha incorreta" });
      }

      const itensEmAndamento = await this.itemDoacaoRepository.buscarEmAndamentoPorUsuario(id);
      if (itensEmAndamento.length > 0) {
        throw new CustomError({
          statusCode: 400,
          customMessage: "Você possui doações em andamento. Finalize-as antes de excluir a conta.",
        });
      }

      await this.repository.atualizar(id, {
        situacao: "INATIVO",
        nome: "Usuário Removido",
        email: `removido_${id}@exemplo.com`,
        cpf: `removido_${id}`,
        telefone: null,
        foto_perfil: null,
        bio: null,
      });
      const itensCancelados = await this.itemDoacaoRepository.cancelarItensDisponiveisPorUsuario(id);
      await this.autenticacaoService.revogarSessoesUsuario(id);
      return {
        foto: usuario.foto_perfil,
        itens: Array.isArray(itensCancelados) ? itensCancelados : [],
      };
    }, { isolationLevel: "Serializable" });

    if (foto) await this.fotoPerfilService.apagarArquivo(foto);
    if (this.interesseRepository && this.notificacaoService) {
      for (const item of itens) {
        await notificarInteressadosDoCancelamento(
          this.interesseRepository,
          this.notificacaoService,
          item.id,
          item.titulo,
        );
      }
    }
    return { message: "Conta excluída com sucesso." };
  }

  async listar({ filtros, page, limit, actor }) {
    const resultado = await this.repository.listar({ filtros, page, limit });
    if (actor?.perfil !== "ADMINISTRADOR") {
      resultado.docs = resultado.docs.map((usuario) => ({
        id: usuario._id,
        nome: usuario.nome,
        foto: usuario.foto_perfil,
        bio: usuario.bio,
        cidade: usuario.cidade,
        uf: usuario.uf,
        situacao: usuario.situacao,
        media_avaliacoes: usuario.media_avaliacoes,
        total_avaliacoes: usuario.total_avaliacoes,
        total_doacoes: usuario.total_doacoes,
        data_cadastro: usuario.data_cadastro,
      }));
    }

    return resultado;
  }

  async buscarPorId(id, actor = null) {
    const usuario = await this.ensureExists(id);
    if (this.podeVerTudo(id, actor)) {
      return usuario;
    }
    this.ensurePublico(usuario);
    return {
      id: usuario._id,
      nome: usuario.nome,
      foto: usuario.foto_perfil,
      bio: usuario.bio,
      cidade: usuario.cidade,
      uf: usuario.uf,
      situacao: usuario.situacao,
      media_avaliacoes: usuario.media_avaliacoes,
      total_avaliacoes: usuario.total_avaliacoes,
      total_doacoes: usuario.total_doacoes,
      data_cadastro: usuario.data_cadastro,
    };
  }

  async listarItens(id, filtros = {}, actor = null) {
    const usuario = await this.ensureExists(id);
    if (this.podeVerTudo(id, actor)) {
      return this.itemDoacaoRepository.listarPorUsuario(id, filtros);
    }
    this.ensurePublico(usuario);
    // Visitantes só veem o que já é público: anúncios disponíveis e doações concluídas.
    const publicos = STATUS_ITENS_PUBLICOS.includes(filtros.status) ? [filtros.status] : STATUS_ITENS_PUBLICOS;
    return this.itemDoacaoRepository.listarPorUsuario(id, { ...filtros, status: publicos });
  }

  async listarAvaliacoes(id, actor = null) {
    const usuario = await this.ensureExists(id);
    if (!this.podeVerTudo(id, actor)) this.ensurePublico(usuario);
    return this.avaliacaoRepository.listar({
      filtros: { avaliado_id: id },
      page: 1,
      limit: 20,
    });
  }
  podeVerTudo(id, actor) {
    return actor?.perfil === "ADMINISTRADOR" || String(actor?.id ?? "") === String(id);
  }

  ensurePublico(usuario) {
    if (usuario.situacao === "INATIVO") {
      throw new CustomError({ statusCode: 404, customMessage: "Usuário não encontrado." });
    }
  }

  async ensureExists(id) {
    const usuario = await this.repository.buscarPorId(id);
    if (!usuario) {
      throw new CustomError({
        statusCode: 404,
        customMessage: "Usuário não encontrado.",
      });
    }
    return usuario;
  }
}

export default UsuarioService;
