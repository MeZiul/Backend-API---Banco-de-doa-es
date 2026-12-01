import { z } from 'zod'

export const cancelarItemSchema = z.object({
    motivo: z.string({
        error: "O motivo do cancelamento é obrigatório."
    }).min(10, "O motivo deve ter pelo menos 10 caracteres.")
});
