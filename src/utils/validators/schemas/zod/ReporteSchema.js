import { z } from "zod-v3";

export const CATEGORIAS_REPORTE = ["ERRO_TELA", "LENTIDAO", "LOGIN_CONTA", "ANUNCIO", "NOTIFICACAO", "SUGESTAO", "OUTRO"];
export const STATUS_REPORTE = ["NOVO", "EM_ANALISE", "RESOLVIDO", "DESCARTADO"];

const opcional = (max) => z.string().trim().max(max).optional().transform((valor) => valor || null);

export const criarReporteSchema = z.object({
    categoria: z.enum(CATEGORIAS_REPORTE, { errorMap: () => ({ message: "Escolha o tipo do problema." }) }),
    descricao: z.string().trim().min(10, "Descreva o problema com pelo menos 10 caracteres.").max(2000),
    pagina: opcional(300),
    passos: opcional(2000),
    email_contato: z.string().trim().email("E-mail de contato inválido.").max(254).optional().or(z.literal("")).transform((valor) => valor || null),
    navegador: opcional(500),
}).strict();

export const reporteQuerySchema = z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    status: z.enum(STATUS_REPORTE).optional(),
    categoria: z.enum(CATEGORIAS_REPORTE).optional(),
});

export const reporteIdSchema = z.object({
    id: z.string().uuid("ID de reporte inválido."),
});

export const atualizarReporteSchema = z.object({
    status: z.enum(STATUS_REPORTE).optional(),
    nota_admin: z.string().trim().max(1000).optional(),
}).strict().refine((dados) => dados.status || dados.nota_admin !== undefined, {
    message: "Informe o novo status ou a nota.",
});
