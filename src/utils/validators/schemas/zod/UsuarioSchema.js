import { z } from "zod-v3";
import objectIdSchema from "./ObjectIdSchema.js";
export {
  AdministracaoUsuarioQuerySchema,
  UsuarioIdSchema,
  UsuarioQuerySchema,
} from "./querys/UsuarioQuerySchema.js";

const senhaRegex =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;

const UsuarioSchema = z
  .object({
    nome: z.string().min(3, "Nome deve ter no mínimo 3 caracteres."),
    email: z
      .string()
      .email("Formato de email inválido.")
      .min(1, "Campo email é obrigatório."),
    cpf: z.string().min(11, "CPF inválido."),
    senha: z
      .string()
      .min(8, "A senha deve ter pelo menos 8 caracteres.")
      .refine((s) => senhaRegex.test(s), {
        message:
          "A senha deve conter pelo menos 1 letra maiúscula, 1 letra minúscula, 1 número e 1 caractere especial.",
      }),
    cidade: z.string().min(2, "Cidade é obrigatória."),
    uf: z.string().length(2, "UF deve ter 2 caracteres.").toUpperCase(),
    telefone: z.string().optional(),
    bio: z.string().max(500).optional(),
  })
  .strict();

const UsuarioUpdateSchema = UsuarioSchema.omit({ senha: true, cpf: true })
  .partial()
  .extend({
    senha: z
      .string()
      .min(8, "A senha deve ter pelo menos 8 caracteres.")
      .refine((s) => senhaRegex.test(s), {
        message:
          "A senha deve conter pelo menos 1 letra maiúscula, 1 letra minúscula, 1 número e 1 caractere especial.",
      })
      .optional(),
    foto_perfil: z.string().optional(),
  })
  .strict();

const UFS_VALIDAS = [
  "AC", "AL", "AP", "AM", "BA", "CE",
  "DF", "ES", "GO", "MA", "MT", "MS",
  "MG", "PA", "PB", "PR", "PE", "PI",
  "RJ", "RN", "RS", "RO", "RR", "SC",
  "SP", "SE", "TO",
];
const UsuarioCompletarCadastroSchema = UsuarioSchema.pick({
  cpf: true,
  telefone: true,
  cidade: true,
  uf: true

})
  .extend({
    cpf: z
      .string()
      .transform((cpf) => cpf.replace(/\D/g, ""))
      .refine((cpf) => cpf.length === 11, {
        message: "CPF inválido"
      }),

    telefone: z
      .string()
      .transform((telefone) => telefone.replace(/\D/g, ""))
      .refine((telefone) => /^\d{10,11}$/.test(telefone), {
        message: "Telefone inválido"
      }),

    termos: z.literal(true, {
      errorMap: () => ({
        message: "É necessário aceitar os termos de uso"
      })
    }),
    uf: z.string()
      .trim()
      .toUpperCase()
      .refine((uf) => UFS_VALIDAS.includes(uf), {
        message: "UF inválida"
      })
  })
  .strict();

const UsuarioLoginSchema = z.object({
  email: z.string().email("Formato de email inválido.").min(1),
  senha: z.string().min(1, "Senha é obrigatória."),
});

const UsuarioEsqueciSenhaSchema = z.object({
  email: z.string().email("Formato de email inválido.").min(1),
});

const UsuarioRedefinirSenhaSchema = z.object({
  token: z.string().min(1, "Token é obrigatório."),
  novaSenha: z
    .string()
    .min(8, "A senha deve ter pelo menos 8 caracteres.")
    .refine((s) => senhaRegex.test(s), {
      message:
        "A senha deve conter pelo menos 1 letra maiúscula, 1 letra minúscula, 1 número e 1 caractere especial.",
    }),
});

const UsuarioExcluirSchema = z.object({
  senha: z.string().min(1, "Senha é obrigatória."),
});

const UsuarioSuspenderSchema = z.object({
  motivo: z.string().min(3, "Motivo é obrigatório."),
  suspensao_ate: z.string().min(1, "Data de suspensão é obrigatória."),
});

const UsuarioResponseSchema = z
  .object({
    _id: objectIdSchema,
    nome: z.string(),
    email: z.string().email(),
    cpf: z.string().nullable(),
    cidade: z.string().nullable(),
    uf: z.string().nullable(),
    cadastro_completo: z.boolean().default(true),
    termos_aceitos_em: z.date().nullable().optional(),
    versao_termos: z.string().nullable().optional(),
    email_verificado: z.boolean(),
    telefone: z.string().nullable().optional(),
    foto_perfil: z.string().nullable().optional(),
    bio: z.string().nullable().optional(),
    perfil: z.enum(["USUARIO", "ADMINISTRADOR"]),
    situacao: z.enum(["ATIVO", "SUSPENSO", "INATIVO"]),
    motivo_suspensao: z.string().nullable().optional(),
    suspensao_ate: z.string().datetime().nullable().optional(),
    media_avaliacoes: z.number(),
    total_avaliacoes: z.number(),
    total_doacoes: z.number(),
    data_cadastro: z.string().datetime(),
    data_atualizacao: z.string().datetime(),
  })
  .strict();

export {
  UsuarioSchema,
  UsuarioUpdateSchema,
  UsuarioLoginSchema,
  UsuarioEsqueciSenhaSchema,
  UsuarioRedefinirSenhaSchema,
  UsuarioExcluirSchema,
  UsuarioSuspenderSchema,
  UsuarioResponseSchema,
  UsuarioCompletarCadastroSchema
};

const UsuarioSeedSchema = z
  .object({
    nome: z.string().min(3, "Nome inválido."),
    email: z.string().email("E-mail inválido."),
    cpf: z.string().regex(/^\d{11}$/, "CPF inválido."),
    senha: z.string().min(1, "Senha obrigatória."),
    cidade: z.string().min(2, "Cidade obrigatória."),
    uf: z.string().length(2).toUpperCase().refine((uf) => UFS_VALIDAS.includes(uf), { message: "UF inválida." }),
    telefone: z.string().nullable(),
    foto_perfil: z.string().nullable(),
    bio: z.string().max(500).nullable(),
    perfil: z.enum(["USUARIO", "ADMINISTRADOR"]),
    situacao: z.enum(["ATIVO", "SUSPENSO", "INATIVO"]),
    motivo_suspensao: z.string().nullable(),
    suspensao_ate: z.date().nullable(),
    email_verificado: z.boolean(),
    cadastro_completo: z.boolean(),
    termos_aceitos_em: z.date().nullable(),
    versao_termos: z.string().nullable(),
    media_avaliacoes: z.number().min(0).max(5),
    total_avaliacoes: z.number().int().nonnegative(),
    total_doacoes: z.number().int().nonnegative(),
  })
  .strict()
  .superRefine((usuario, ctx) => {
    if (usuario.situacao === "SUSPENSO") {
      if (!usuario.motivo_suspensao?.trim()) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["motivo_suspensao"], message: "Usuário suspenso deve possuir justificativa." });
      }

      if (!usuario.suspensao_ate) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["suspensao_ate"], message: "Usuário suspenso deve possuir prazo." });
      }
    }

    if (Boolean(usuario.termos_aceitos_em) !== Boolean(usuario.versao_termos)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["termos_aceitos_em"], message: "Data de aceite e versão dos termos devem ser consistentes." });
    }
  });


export { UsuarioSeedSchema };
