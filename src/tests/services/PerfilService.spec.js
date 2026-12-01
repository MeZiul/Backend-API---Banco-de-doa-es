import { beforeEach, describe, expect, jest, test} from "@jest/globals";
import PerfilService from "../../services/PerfilService.js";
import PerfilRepository from "../../repositories/PerfilRepository.js";
import { createAdminUser } from "../test.js";


jest.mock("../../repositories/PerfilRepository.js", () => ({
    atualizar: jest.fn(),
    buscarPorId: jest.fn(),
    buscarPorEmail: jest.fn(),
}));

const autenticacaoService = {
    revogarSessoesUsuario: jest.fn(),
};
const transactionManager = {
    run: jest.fn((operation) => operation()),
};
let perfilService;
const ator = createAdminUser();
const administracaoRepository = { criar: jest.fn() };
const itemDoacaoRepository = { buscarEmAndamentoPorUsuario: jest.fn(), cancelarItensDisponiveisPorUsuario: jest.fn() };
const interesseRepository = { listarAtivosPorItem: jest.fn() };
const notificacaoService = { criarNotificacoesComSeguranca: jest.fn() };
const fotoPerfilService = { apagarArquivo: jest.fn() };

describe("PerfilService", () => {
    beforeEach(async () => {
        jest.clearAllMocks();
        autenticacaoService.revogarSessoesUsuario.mockResolvedValue(undefined);
        itemDoacaoRepository.buscarEmAndamentoPorUsuario.mockReset().mockResolvedValue([]);
        itemDoacaoRepository.cancelarItensDisponiveisPorUsuario.mockReset().mockResolvedValue([]);
        transactionManager.run.mockImplementation((operation) => operation());
        perfilService = new PerfilService({
            perfilRepository: PerfilRepository,
            autenticacaoService,
            transactionManager,
            administracaoRepository, itemDoacaoRepository, interesseRepository, notificacaoService, fotoPerfilService,
        });
    });

    test("deve alterar perfil do usuário com sucesso", async () => {
        const usuarioMock = { _id: "123", perfil: "ADMINISTRADOR", situacao: "ATIVO" };
        PerfilRepository.atualizar.mockResolvedValue(usuarioMock);

        const res = await perfilService.alterarAcessoUsuario("123", { perfil: "ADMINISTRADOR" }, ator);

        expect(res.perfil).toBe("ADMINISTRADOR");
        expect(administracaoRepository.criar).toHaveBeenCalledWith(expect.objectContaining({
            administrador_id: ator.id, tipo_acao: "ALTERACAO_ACESSO_USUARIO", tipo_alvo: "USUARIO", alvo_id: "123",
        }));
        expect(PerfilRepository.atualizar).toHaveBeenCalledWith("123", { perfil: "ADMINISTRADOR" });
        expect(autenticacaoService.revogarSessoesUsuario).toHaveBeenCalledWith("123");
        expect(autenticacaoService.revogarSessoesUsuario.mock.invocationCallOrder[0])
            .toBeGreaterThan(PerfilRepository.atualizar.mock.invocationCallOrder[0]);
        expect(transactionManager.run).toHaveBeenCalledTimes(1);
    });

    test("deve revogar sessões ao alterar a situação do usuário", async () => {
        PerfilRepository.atualizar.mockResolvedValue({ _id: "123", situacao: "SUSPENSO" });

        await perfilService.alterarAcessoUsuario("123", { situacao: "SUSPENSO" }, ator);

        expect(autenticacaoService.revogarSessoesUsuario).toHaveBeenCalledWith("123");
    });

    test("deve lançar 400 se nenhum dado for enviado", async () => {
        await expect(perfilService.alterarAcessoUsuario("123", {}, ator))
            .rejects.toMatchObject({ statusCode: 400 });
    });

    test("deve lançar 404 se o usuário não for encontrado", async () => {
        PerfilRepository.atualizar.mockResolvedValue(null);
        await expect(perfilService.alterarAcessoUsuario("inexistente", { situacao: "INATIVO" }, ator))
            .rejects.toMatchObject({ statusCode: 404 });
        expect(autenticacaoService.revogarSessoesUsuario).not.toHaveBeenCalled();
    });

    test("deve retornar o perfil do usuário autenticado", async () => {
        const usuarioMock = { _id: "123", email: "usuario@doai.com" };
        PerfilRepository.buscarPorId.mockResolvedValue(usuarioMock);

        await expect(perfilService.buscarPerfil("123")).resolves.toEqual(usuarioMock);
    });

    test("deve atualizar somente o perfil do usuário autenticado", async () => {
        const usuarioMock = { _id: "123", email: "usuario@doai.com" };
        const atualizado = { ...usuarioMock, cidade: "Cuiabá" };
        PerfilRepository.buscarPorId.mockResolvedValue(usuarioMock);
        PerfilRepository.atualizar.mockResolvedValue(atualizado);

        await expect(perfilService.atualizarPerfil("123", { cidade: "Cuiabá" }))
            .resolves.toEqual(atualizado);
        expect(PerfilRepository.atualizar).toHaveBeenCalledWith("123", { cidade: "Cuiabá" });
        expect(autenticacaoService.revogarSessoesUsuario).not.toHaveBeenCalled();
    });

    test("deve desativar o perfil sem apagar o histórico", async () => {
        const foto = "/uploads/perfil/teste.webp";
        const consumirCodigo = jest.fn();
        PerfilRepository.buscarPorId.mockResolvedValue({ _id: "123", situacao: "ATIVO", foto_perfil: foto });
        PerfilRepository.atualizar.mockResolvedValue({ _id: "123", situacao: "INATIVO" });
        itemDoacaoRepository.cancelarItensDisponiveisPorUsuario.mockResolvedValue([{ id: "item", titulo: "Livro" }]);
        interesseRepository.listarAtivosPorItem.mockResolvedValue([{ usuario_interessado_id: "interessado" }]);

        await expect(perfilService.desativarPerfil("123", consumirCodigo)).resolves.toEqual({
            message: "Conta desativada com sucesso.",
        });
        expect(PerfilRepository.atualizar).toHaveBeenCalledWith("123", { situacao: "INATIVO", foto_perfil: null });
        expect(transactionManager.run).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
        expect(itemDoacaoRepository.cancelarItensDisponiveisPorUsuario).toHaveBeenCalledWith("123");
        expect(consumirCodigo).toHaveBeenCalled();
        expect(fotoPerfilService.apagarArquivo).toHaveBeenCalledWith(foto);
        expect(notificacaoService.criarNotificacoesComSeguranca).toHaveBeenCalledWith([
            expect.objectContaining({ usuario_id: "interessado", referencia_id: "item", tipo: "ITEM_CANCELADO" }),
        ]);
        expect(autenticacaoService.revogarSessoesUsuario).toHaveBeenCalledWith("123");
        expect(transactionManager.run).toHaveBeenCalledTimes(1);
    });

    test("mantém conta, doações e código quando há entrega em andamento", async () => {
        PerfilRepository.buscarPorId.mockResolvedValue({ _id: "123", situacao: "ATIVO" });
        itemDoacaoRepository.buscarEmAndamentoPorUsuario.mockResolvedValue([{ id: "reservado" }]);
        const consumirCodigo = jest.fn();
        await expect(perfilService.desativarPerfil("123", consumirCodigo)).rejects.toMatchObject({ statusCode: 400 });
        expect(consumirCodigo).not.toHaveBeenCalled();
        expect(PerfilRepository.atualizar).not.toHaveBeenCalled();
        expect(itemDoacaoRepository.cancelarItensDisponiveisPorUsuario).not.toHaveBeenCalled();
    });

    test("não deve revogar nem alterar uma conta que já está inativa", async () => {
        PerfilRepository.buscarPorId.mockResolvedValue({ _id: "123", situacao: "INATIVO" });

        await expect(perfilService.desativarPerfil("123"))
            .rejects.toMatchObject({ statusCode: 400 });

        expect(PerfilRepository.atualizar).not.toHaveBeenCalled();
        expect(autenticacaoService.revogarSessoesUsuario).not.toHaveBeenCalled();
    });

    test("deve propagar falha ao revogar sessões durante a alteração de acesso", async () => {
        const erroRevogacao = new Error("falha controlada na revogação");
        PerfilRepository.atualizar.mockResolvedValue({ _id: "123", perfil: "ADMINISTRADOR" });
        autenticacaoService.revogarSessoesUsuario.mockRejectedValue(erroRevogacao);

        await expect(
            perfilService.alterarAcessoUsuario("123", { perfil: "ADMINISTRADOR" }, ator),
        ).rejects.toBe(erroRevogacao);
    });
});
