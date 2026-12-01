import { describe, expect, test } from "@jest/globals";
import { cancelarItemSchema } from "../../utils/validators/schemas/zod/CancelarItemSchema.js";
import { itemDoacaoSchema } from "../../utils/validators/schemas/zod/ItemDoacaoSchema.js";

describe("mensagens de obrigatoriedade nos schemas Zod 4", () => {
  test("cancelarItemSchema exige motivo com mensagem em português", () => {
    const resultado = cancelarItemSchema.safeParse({});
    expect(resultado.success).toBe(false);
    expect(resultado.error.issues[0].message).toBe("O motivo do cancelamento é obrigatório.");
  });

  test("itemDoacaoSchema exige categoria_id com mensagem em português", () => {
    const resultado = itemDoacaoSchema.safeParse({
      titulo: "Mesa de madeira",
      descricao: "Mesa de jantar em ótimo estado",
      condicao_item: "USADO_BOM",
    });
    expect(resultado.success).toBe(false);
    expect(resultado.error.issues[0].message).toBe("A categoria é obrigatória.");
  });
});
