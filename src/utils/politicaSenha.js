export const MAX_SENHA_BYTES = 72;
export const SENHA_FORTE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
export const MENSAGEM_SENHA_FORTE = "A senha deve conter pelo menos 1 letra maiúscula, 1 letra minúscula, 1 número e 1 caractere especial.";
export const MENSAGEM_LIMITE_SENHA = `A senha deve ter no máximo ${MAX_SENHA_BYTES} bytes.`;
export const senhaDentroDoLimite = (senha) => Buffer.byteLength(senha, "utf8") <= MAX_SENHA_BYTES;
