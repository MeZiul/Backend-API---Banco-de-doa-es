import commonResponses from "../schemas/swaggerCommonResponses.js";

const perfilPaths = {
    "/perfil": {
        get: {
            tags: ["Perfil"],
            summary: "Consultar o próprio perfil",
            security: [{ bearerAuth: [] }],
            responses: {
                200: commonResponses[200]("#/components/schemas/UsuarioCompleto"),
                401: commonResponses[401](),
                404: commonResponses[404](),
                498: commonResponses[498](),
                500: commonResponses[500](),
            },
        },
        put: {
            tags: ["Perfil"],
            summary: "Atualizar o próprio perfil",
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    "application/json": {
                        schema: { $ref: "#/components/schemas/PerfilAtualizarRequisicao" },
                    },
                },
            },
            responses: {
                200: commonResponses[200]("#/components/schemas/UsuarioCompleto"),
                400: commonResponses[400](),
                401: commonResponses[401](),
                409: commonResponses[409](),
                498: commonResponses[498](),
                500: commonResponses[500](),
            },
        },
        delete: {
            tags: ["Perfil"],
            summary: "Desativar a própria conta",
            description: "Altera a situação da conta para INATIVO e preserva o histórico.",
            security: [{ bearerAuth: [] }],
            responses: {
                204: { description: "Conta desativada com sucesso." },
                400: commonResponses[400](),
                401: commonResponses[401](),
                498: commonResponses[498](),
                500: commonResponses[500](),
            },
        },
    },
    "/perfil/foto": {
        post: {
            tags: ["Perfil"],
            summary: "Enviar foto de perfil",
            description: `Define ou troca a foto do usuário autenticado.

Regras de negócio:
- Exige autenticação e cadastro completo.
- Multipart com o campo 'foto': JPEG, PNG ou WebP estático, até 5MB e 4096 pixels por lado.
- A imagem é decodificada e regravada sem metadados; a foto anterior enviada por esta rota é apagada.`,
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: { "multipart/form-data": { schema: { type: "object", required: ["foto"], properties: { foto: { type: "string", format: "binary" } } } } }
            },
            responses: {
                200: commonResponses[200]("#/components/schemas/UsuarioCompleto"),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                498: commonResponses[498](),
                500: commonResponses[500]()
            }
        },
        delete: {
            tags: ["Perfil"],
            summary: "Remover foto de perfil",
            description: `Remove a foto do usuário autenticado; o perfil volta a exibir as iniciais.`,
            security: [{ bearerAuth: [] }],
            responses: {
                200: commonResponses[200]("#/components/schemas/UsuarioCompleto"),
                401: commonResponses[401](),
                403: commonResponses[403](),
                498: commonResponses[498](),
                500: commonResponses[500]()
            }
        }
    },
    "/perfil/completar-cadastro": {
        patch: {
            tags: ["Perfil"],
            summary: "Completar o cadastro do usuário autenticado",
            description: `
Permite concluir o cadastro de um usuário autenticado
que ainda não possui todos os dados obrigatórios.

Regras de negócio:

- Exige uma sessão válida.
- O usuário deve estar ativo.
- O cadastro ainda não pode estar completo.
- O CPF deve ser válido e não pertencer a outro usuário.
- O aceite dos termos de uso é obrigatório.
- Não permite alterar nome, e-mail, senha ou perfil.
- A data e a versão dos termos são definidas pelo servidor.
- Após a conclusão, o usuário poderá acessar as
  funcionalidades restritas da plataforma.
        `,
            security: [{ bearerAuth: [] }],
            requestBody: {
                required: true,
                content: {
                    "application/json": {
                        schema: {
                            $ref: "#/components/schemas/PerfilCompletarCadastroRequisicao"
                        }
                    }
                }
            },
            responses: {
                200: commonResponses[200]("#/components/schemas/UsuarioCompleto"),
                400: commonResponses[400](),
                401: commonResponses[401](),
                403: commonResponses[403](),
                404: commonResponses[404](),
                409: commonResponses[409](),
                498: commonResponses[498](),
                500: commonResponses[500]()
            }
        }
    },
    "/admin/usuarios/{id}/perfil": {
        patch: {
            tags: ["Perfil"],
            summary: "Gerenciar acesso e situação de um usuário",
            description: `Permite a um administrador alterar o nível hierárquico ou a situação cadastral de um usuário no sistema.

Regras de negócio:
- A rota exige autenticação válida via token.
- É estritamente restrita a usuários que possuam o perfil 'ADMINISTRADOR' (validação hierárquica no middleware de rota).
- É obrigatório informar o novo 'perfil' (USUARIO, ADMINISTRADOR) ou a nova 'situacao' (ATIVO, INATIVO, SUSPENSO) no corpo da requisição. Se ambos estiverem ausentes, o sistema retorna erro 400.
- Caso o usuário alvo (ID da URL) não exista na base de dados, a operação é abortada retornando erro 404 (Not Found).
- Um administrador pode promover um usuário a ADMINISTRADOR ou rebaixar outro administrador a USUARIO; não pode alterar o próprio perfil por esta rota (403).
- A alteração reflete imediatamente nos privilégios de acesso do usuário alvo: as sessões dele são revogadas e ele precisa entrar de novo.`,
            security: [{ bearerAuth: [] }],
            parameters: [
                {
                    name: "id",
                    in: "path",
                    required: true,
                    schema: { type: "string" },
                    description: "ID do usuário que receberá a alteração de acesso"
                }
            ],
            requestBody: {
                required: true,
                content: {
                    "application/json": {
                        schema: { $ref: "#/components/schemas/PerfilGerenciarRequisicao" }
                    }
                }
            },
            responses: {
                200: commonResponses[200]("#/components/schemas/UsuarioCompleto"),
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

export default perfilPaths;