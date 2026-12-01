
import ItemDoacaoService from "../services/ItemDoacaoService.js";
import notificacaoService from "../services/NotificacaoService.js";
import prismaTransactionManager from "../infra/PrismaTransactionManager.js";
import {
  itemDoacaoRepository,
  categoriaRepository,
  interesseRepository,
  usuarioRepository,
} from "./repositories.all.container.js";

export const itemDoacaoService = new ItemDoacaoService(
  itemDoacaoRepository,
  categoriaRepository,
  interesseRepository,
  { usuarioRepository, notificacaoService, transactionManager: prismaTransactionManager },
);
