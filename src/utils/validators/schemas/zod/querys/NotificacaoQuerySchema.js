import { z } from "zod-v3";

export const notificacaoQuerySchema = z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
});

export const notificacaoIdSchema = z.object({
    id: z.string().uuid("ID de notificação inválido."),
});

export const apagarNotificacoesSchema = z.object({
    ids: z.array(z.string().uuid("ID de notificação inválido.")).min(1, "Selecione ao menos uma notificação.").max(100),
}).strict();
