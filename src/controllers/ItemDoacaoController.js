// src/controllers/ItemDoacaoController.js
import { itemDoacaoService } from "../containers/services.itemDoacao.container.js";
import CommonResponse from "../utils/helpers/CommonResponse.js";

class ItemDoacaoController {
  criar = async (req, res) => {
    const itemCriado = await itemDoacaoService.criar(req.body, req.user);

    return CommonResponse.created(res, itemCriado, "Item cadastrado com sucesso!");
  };

  listar = async (req, res) => {
    const {
      busca,
      categoria_id,
      cidade,
      condicao_item,
      uf,
      page,
      limit,
      ordenacao
    } = req.query;
    const filtros = { busca, categoria_id, cidade, condicao_item, uf };
    const resultado = await itemDoacaoService.listarDisponiveis({
      filtros,
      page,
      limit,
      ordenacao
    });

    return CommonResponse.success(res, resultado);
  };

  buscarPorId = async (req, res) => {
    const { id } = req.params;
    const item = await itemDoacaoService.buscarDetalhes(id);

    return CommonResponse.success(res, item);
  };

  atualizar = async (req, res) => {
    const { id } = req.params;
    const itemAtualizado = await itemDoacaoService.atualizar(id, req.body, req.user.id);

    return CommonResponse.success(res, itemAtualizado, 200, "Item atualizado com sucesso!");
  };

  deletar = async (req, res) => {
    const { id } = req.params;
    const itemCancelado = await itemDoacaoService.deletar(id, req.user.id);

    return CommonResponse.success(res, itemCancelado, 200, "Item cancelado com sucesso.");
  };
  confirmarEntrega = async (req, res) => {
    const { id } = req.params;
    const item = await itemDoacaoService.confirmarEntrega(id, req.user.id);

    return CommonResponse.success(res, item);
  };

  confirmarRecebimento = async (req, res) => {
    const { id } = req.params;
    const item = await itemDoacaoService.confirmarRecebimento(id, req.user.id);

    return CommonResponse.success(res, item);
  };

  cancelarItem = async (req, res) => {
    const { id } = req.params;
    const { motivo } = req.body;
    const itemCancelado = await itemDoacaoService.cancelarItem(id, motivo, req.user);

    return CommonResponse.success(res, itemCancelado);
  };

  listarInteresses = async (req, res) => {
    const { id } = req.params;
    const interessados = await itemDoacaoService.listarInteresses(id, req.user);

    return CommonResponse.success(res, interessados);
  };

}

export default new ItemDoacaoController();
