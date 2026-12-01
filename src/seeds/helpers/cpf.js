// Centraliza a geração de CPFs sintéticos utilizados pelos dois seeds
// Calcula os dígitos verificadores de um CPF
// Uso exclusivo para geração de dados sintéticos em ambientes de desenvolvimento e testes

export function gerarCpf(base) {
    if (typeof base !== "string" || !/^\d{9}$/.test(base)) {
        throw new Error("A base do CPF deve conter exatamente nove dígitos.");
    }

    if (/^(\d)\1{8}$/.test(base)) {
        throw new Error("A base do CPF não pode conter apenas dígitos repetidos.");
    }

    const digitos = base.split("").map(Number);

    for (const fator of [10, 11]) {
        const soma = digitos.reduce((total, digito, indice) =>
            total + digito * (fator - indice), 0
        );

        const resto = soma % 11;

        digitos.push(resto < 2 ? 0 : 11 - resto);
    }

    return digitos.join("");
}

//Verifica o formato e os dígitos verificadores
export function validarCpf(cpf) {
    if (typeof cpf !== "string" || !/^\d{11}$/.test(cpf)) {
        return false;
    }

    if (/^(\d)\1{10}$/.test(cpf)) {
        return false;
    }

    try {
        return gerarCpf(cpf.slice(0, 9)) === cpf;
    } catch {
        return false;
    }
}

// Gera uma sequência determinística de CPFs distintos
export function gerarCpfs(quantidade, baseInicial = 920000001) {
    if (!Number.isSafeInteger(quantidade) || quantidade < 1) {
        throw new Error("Quantidade de CPFs inválida.");
    }

    if (!Number.isSafeInteger(baseInicial) || baseInicial < 0 || baseInicial + quantidade - 1 > 999999999) {
        throw new Error("Intervalo de geração de CPFs inválido.");
    }

    return Array.from({ length: quantidade }, (_, indice) => {
        const base = String(baseInicial + indice).padStart(9, "0");

        return gerarCpf(base);
    });
}