import { z } from 'zod-v3';
import { MENSAGEM_LIMITE_SENHA, senhaDentroDoLimite } from '../../../politicaSenha.js';

const senhaOpcional = z.string().refine(senhaDentroDoLimite, MENSAGEM_LIMITE_SENHA).optional();

export const atualizarPerfilSchema = z.object({
    nome: z.string().min(3, "Nome deve ter no mínimo 3 caracteres.").optional(),
    email: z.string().trim().email("Formato de email inválido.").optional(),
    cidade: z.string().min(2, "Cidade é obrigatória.").optional(),
    uf: z.string().length(2, "UF deve ter 2 caracteres.").transform((uf) => uf.toUpperCase()).optional(),
    telefone: z.string().optional(),
    bio: z.string().max(500, "Bio deve ter no máximo 500 caracteres.").optional(),
}).strict().refine((dados) => Object.keys(dados).length > 0, {
    message: "Informe ao menos um campo para atualizar o perfil.",
});

export const solicitarCodigoDesativacaoSchema = z.object({
    senha: senhaOpcional,
}).strict();

export const confirmarDesativacaoSchema = z.object({
    senha: senhaOpcional,
    codigo: z.string().regex(/^\d{6}$/, "Informe o código de 6 dígitos enviado por e-mail."),
}).strict();

export const gerenciarPerfilSchema = z.object({
    perfil: z.enum(['USUARIO', 'ADMINISTRADOR'], {
        errorMap: () => ({ message: "Perfil de acesso inválido. Use USUARIO ou ADMINISTRADOR." })
    }).optional(),
    situacao: z.enum(['ATIVO', 'SUSPENSO', 'INATIVO'], {
        errorMap: () => ({ message: "Situação inválida. Use ATIVO, SUSPENSO ou INATIVO." })
    }).optional()
});
