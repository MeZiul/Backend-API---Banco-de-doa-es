import { expect, test } from "@jest/globals";
import { UsuarioSchema, UsuarioRedefinirSenhaSchema } from "../../utils/validators/schemas/zod/UsuarioSchema.js";
import { confirmarDesativacaoSchema, solicitarCodigoDesativacaoSchema } from "../../utils/validators/schemas/zod/GerenciarPerfilSchema.js";

const cadastro = { nome: "Pessoa", cpf: "52998224725", email: "pessoa@example.test", cidade: "Vilhena", uf: "ro", telefone: "(69) 99999-0000" };
const exata = "Aa1!" + "a".repeat(68);
const multibyte = "Aa1!" + "é".repeat(35);

test("cadastro e reset legados aceitam 72 bytes e rejeitam o excesso mesmo em UTF-8", () => {
  expect(UsuarioSchema.parse({ ...cadastro, senha: exata })).toMatchObject({ senha: exata, uf: "RO", telefone: "69999990000" });
  expect(UsuarioRedefinirSenhaSchema.parse({ token: "teste", novaSenha: exata }).novaSenha).toBe(exata);
  expect(() => UsuarioSchema.parse({ ...cadastro, senha: multibyte })).toThrow(/72 bytes/);
  expect(() => UsuarioRedefinirSenhaSchema.parse({ token: "teste", novaSenha: multibyte })).toThrow(/72 bytes/);
});

test("valida UF e telefone no cadastro e preserva telefone opcional", () => {
  expect(UsuarioSchema.safeParse({ ...cadastro, senha: exata, telefone: "" }).success).toBe(true);
  expect(UsuarioSchema.safeParse({ ...cadastro, senha: exata, telefone: "99999-0000" }).success).toBe(false);
  expect(UsuarioSchema.safeParse({ ...cadastro, senha: exata, uf: "XX" }).success).toBe(false);
});

test("desativação limita senha em bytes sem bloquear conta que só usa código", () => {
  expect(solicitarCodigoDesativacaoSchema.safeParse({}).success).toBe(true);
  expect(() => solicitarCodigoDesativacaoSchema.parse({ senha: multibyte })).toThrow(/72 bytes/);
  expect(() => confirmarDesativacaoSchema.parse({ codigo: "123456", senha: multibyte })).toThrow(/72 bytes/);
});
