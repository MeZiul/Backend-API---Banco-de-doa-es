import commonResponses from "../schemas/swaggerCommonResponses.js";

const categorias = ["ERRO_TELA", "LENTIDAO", "LOGIN_CONTA", "ANUNCIO", "NOTIFICACAO", "SUGESTAO", "OUTRO"];
const status = ["NOVO", "EM_ANALISE", "RESOLVIDO", "DESCARTADO"];

const reportesPaths = {
    "/reportes": {
        post: {
            tags: ["Reportes"],
            summary: "Relatar um problema",
            description: `Recebe um relato da Central de Ajuda.

Regras de negócio:
- Aberto a visitantes; com sessão válida, o relato fica ligado à conta.
- 'descricao' é obrigatória (10 a 2000 caracteres); os demais campos são opcionais e limitados.
- Limite de 30 relatos por hora por visitante.`,
            requestBody: {
                required: true,
                content: { "application/json": { schema: { type: "object", required: ["categoria", "descricao"], properties: {
                    categoria: { type: "string", enum: categorias },
                    descricao: { type: "string", minLength: 10, maxLength: 2000 },
                    pagina: { type: "string", maxLength: 300 },
                    passos: { type: "string", maxLength: 2000 },
                    email_contato: { type: "string", format: "email" },
                    navegador: { type: "string", maxLength: 500 },
                } } } }
            },
            responses: {
                201: commonResponses[201](),
                400: commonResponses[400](),
                429: { description: "Muitos relatos enviados." },
                500: commonResponses[500]()
            }
        }
    },
    "/admin/reportes": {
        get: {
            tags: ["Reportes"],
            summary: "Listar relatos de problema (admin)",
            description: "Lista paginada, do mais recente ao mais antigo, com filtros por status e categoria e a contagem por status.",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "page", in: "query", schema: { type: "integer", default: 1 } },
                { name: "limit", in: "query", schema: { type: "integer", default: 20, maximum: 100 } },
                { name: "status", in: "query", schema: { type: "string", enum: status } },
                { name: "categoria", in: "query", schema: { type: "string", enum: categorias } }
            ],
            responses: {
                200: commonResponses[200](),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                498: commonResponses[498](),
                500: commonResponses[500]()
            }
        }
    },
    "/admin/reportes/{id}": {
        patch: {
            tags: ["Reportes"],
            summary: "Atualizar status ou nota de um relato (admin)",
            security: [{ bearerAuth: [] }],
            parameters: [
                { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }
            ],
            requestBody: {
                required: true,
                content: { "application/json": { schema: { type: "object", properties: {
                    status: { type: "string", enum: status },
                    nota_admin: { type: "string", maxLength: 1000 },
                } } } }
            },
            responses: {
                200: commonResponses[200](),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                404: commonResponses[404](),
                498: commonResponses[498](),
                500: commonResponses[500]()
            }
        }
    }
};

export default reportesPaths;
