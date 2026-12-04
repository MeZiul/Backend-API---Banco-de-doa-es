import "dotenv/config";
import bcrypt from "bcryptjs";
import fakebr from "faker-br";
import { fileURLToPath } from "url";
import { gerarCpf, gerarCpfs, validarCpf } from "./helpers/cpf.js";

// ── Conexão ──────────────────────────────────────────────────────────────────
import DbConect from "../config/DbConnect.js";

// ── Prisma (adaptador de seed para preservar os builders legados) ──────────────
import { getPrisma, getDatabaseUrl, runInTransaction } from "../config/prisma.js";
import { createLegacySeedModel } from "./prismaSeedModel.js";

const Usuario = createLegacySeedModel("usuario");
const Categoria = createLegacySeedModel("categoria");
const ItemDoacao = createLegacySeedModel("itemDoacao");
const Avaliacao = createLegacySeedModel("avaliacao");
const Interesse = createLegacySeedModel("interesse");
const Denuncia = createLegacySeedModel("denuncia");
const Notificacao = createLegacySeedModel("notificacao");

// ── Schemas de validação ──────────────────────────────────────────────────────
import { UsuarioSeedSchema } from "../utils/validators/schemas/zod/UsuarioSchema.js";

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────
const SENHA_PURA = "Senha@123";
const senhaHash = bcrypt.hashSync(SENHA_PURA, 12);
const adminHash = bcrypt.hashSync(process.env.ADMIN_SENHA || "Admin@123", 12);

function validarAmbienteSeed() {
  const banco = new URL(getDatabaseUrl());

  const hostsPermitidos = ["localhost", "127.0.0.1", "postgres", "postgres-test"];

  const bancosPermitidos = ["/doai", "/doai_test"];

  if (!["postgresql:", "postgres:"].includes(banco.protocol)) {
    throw new Error("[SEED] Protocolo de banco inválido.");
  }

  if (!hostsPermitidos.includes(banco.hostname)) {
    throw new Error("[SEED] Execução bloqueada: servidor de banco não permitido.");
  }

  if (!bancosPermitidos.includes(banco.pathname)) {
    throw new Error("[SEED] Execução bloqueada: banco de dados não permitido.");
  }

  if (process.env.ALLOW_DEMO_SEED_RESET !== "true") {
    throw new Error("[SEED] Operação destrutiva não autorizada. " + "Defina ALLOW_DEMO_SEED_RESET=true explicitamente.");
  }

  console.log(`[SEED] Banco autorizado: ${banco.hostname}${banco.pathname}`);
}

function futureDate(daysFromNow) {
  return new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000);
}

function pastDate(daysAgo) {
  return new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
}

function sameId(a, b) {
  return a?.toString?.() === b?.toString?.();
}

// ─────────────────────────────────────────────────────────────────────────────
// 1) CATEGORIAS
// ─────────────────────────────────────────────────────────────────────────────
const CATEGORIAS_DATA = [
  { nome: "Roupas e Acessorios", icone: "shirt", ordem: 1, ativo: true, descricao: "Roupas, calcados e acessorios em geral" },
  { nome: "Alimentos", icone: "apple", ordem: 2, ativo: true, descricao: "Alimentos nao pereciveis e cestas basicas" },
  { nome: "Moveis", icone: "armchair", ordem: 3, ativo: true, descricao: "Moveis e utensilios para casa" },
  { nome: "Eletronicos", icone: "monitor", ordem: 4, ativo: true, descricao: "Computadores, celulares e eletronicos em geral" },
  { nome: "Brinquedos", icone: "toy-brick", ordem: 5, ativo: true, descricao: "Brinquedos e jogos infantis" },
  { nome: "Livros e Materiais Educativos", icone: "book-open", ordem: 6, ativo: true, descricao: "Livros, revistas e materiais escolares" },
  { nome: "Utensilios Domesticos", icone: "cooking-pot", ordem: 7, ativo: true, descricao: "Panelas, pratos e utensilios de cozinha" },
  { nome: "Higiene e Beleza", icone: "sparkles", ordem: 8, ativo: true, descricao: "Produtos de higiene pessoal e beleza" },
  { nome: "Calcados", icone: "footprints", ordem: 9, ativo: true, descricao: "Sapatos, tenis e sandalias" },
  { nome: "Outros", icone: "package", ordem: 10, ativo: false, descricao: "Itens que nao se encaixam nas demais categorias" },
];

async function seedCategorias() {
  const resultado = await Categoria.insertMany(CATEGORIAS_DATA);

  console.log(`[OK] ${resultado.length} categorias inseridas`);

  return resultado;
}

// ─────────────────────────────────────────────────────────────────────────────
// 2) USUÁRIOS
// ─────────────────────────────────────────────────────────────────────────────
function usuarioBase(overrides = {}) {
  return {
    telefone: null,
    foto_perfil: null,
    bio: null,
    perfil: "USUARIO",
    situacao: "ATIVO",
    motivo_suspensao: null,
    suspensao_ate: null,
    email_verificado: true,
    cadastro_completo: true,
    termos_aceitos_em: pastDate(30),
    versao_termos: "1.0",
    media_avaliacoes: 0,
    total_avaliacoes: 0,
    total_doacoes: 0,

    ...overrides
  };
}

function buildUsuariosFixos() {
  return [
    // 01 — Administrador
    usuarioBase({
      nome: process.env.ADMIN_NOME || "Administrador Doaí",
      email: process.env.ADMIN_EMAIL || "admin@example.test",
      cpf: gerarCpf("920000001"),
      senha: adminHash,
      cidade: "Porto Velho",
      uf: "RO",
      telefone: "69999990001",
      perfil: "ADMINISTRADOR"
    }),

    // 02 — Doador ativo
    usuarioBase({
      nome: "Carlos Silva",
      email: "carlos@example.test",
      cpf: gerarCpf("920000002"),
      senha: senhaHash,
      cidade: "Porto Velho",
      uf: "RO",
      telefone: "69999990002",
      bio: "Gosto de ajudar quem precisa."
    }),

    // 03 — Doadora ativa
    usuarioBase({
      nome: "Ana Souza",
      email: "ana@example.test",
      cpf: gerarCpf("920000003"),
      senha: senhaHash,
      cidade: "Manaus",
      uf: "AM",
      telefone: "92999990003",
      bio: "Adoro doar roupas e móveis."
    }),

    // 04 — Usuário ativo
    usuarioBase({
      nome: "Pedro Costa",
      email: "pedro@example.test",
      cpf: gerarCpf("920000004"),
      senha: senhaHash,
      cidade: "Belém",
      uf: "PA",
      telefone: "91999990004",
      bio: "Acredito no reaproveitamento de materiais."
    }),

    // 05 — Doadora ativa
    usuarioBase({
      nome: "Maria Lima",
      email: "maria@example.test",
      cpf: gerarCpf("920000005"),
      senha: senhaHash,
      cidade: "Porto Velho",
      uf: "RO",
      telefone: "69999990005",
      bio: "Sempre tenho itens para doar."
    }),

    // 06 — Doador e interessado
    usuarioBase({
      nome: "João Oliveira",
      email: "joao@example.test",
      cpf: gerarCpf("920000006"),
      senha: senhaHash,
      cidade: "Rio Branco",
      uf: "AC",
      telefone: "68999990006",
      bio: "Participo de iniciativas de doação."
    }),

    // 07 — Usuário suspenso
    usuarioBase({
      nome: "Roberto Suspenso",
      email: "roberto@example.test",
      cpf: gerarCpf("920000007"),
      senha: senhaHash,
      cidade: "Porto Velho",
      uf: "RO",
      telefone: "69999990007",
      situacao: "SUSPENSO",
      motivo_suspensao: "Violação dos termos de uso da plataforma.",
      suspensao_ate: futureDate(7)
    }),

    // 08 — Usuário inativo
    usuarioBase({
      nome: "Usuário Inativo",
      email: "inativo@example.test",
      cpf: gerarCpf("920000008"),
      senha: senhaHash,
      cidade: "Porto Velho",
      uf: "RO",
      telefone: "69999990008",
      situacao: "INATIVO"
    })
  ];
}

function gerarNomeBrasileiro() {
  const nome = fakebr.name.firstName();
  const meio = fakebr.name.lastName();
  return `${nome} ${meio} ${fakebr.name.lastName()}`;
}

function gerarEmailFake(nomeCompleto, indice) {
  const partes = nomeCompleto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .split(/\s+/);

  const primeiroNome = partes[0]
    .replace(/[^a-z0-9]/g, "");

  const ultimoNome = partes[partes.length - 1]
    .replace(/[^a-z0-9]/g, "");

  const identificador = String(indice + 1).padStart(3, "0");

  return `${primeiroNome}.${ultimoNome}.${identificador}@example.test`;
}

function buildUsuariosAleatorios(quantidade = 20) {
  const localidades = [
    { cidade: "Porto Velho", uf: "RO", ddd: "69" },
    { cidade: "Vilhena", uf: "RO", ddd: "69" },
    { cidade: "Ji-Paraná", uf: "RO", ddd: "69" },
    { cidade: "Manaus", uf: "AM", ddd: "92" },
    { cidade: "Belém", uf: "PA", ddd: "91" },
    { cidade: "Rio Branco", uf: "AC", ddd: "68" },
    { cidade: "Cuiabá", uf: "MT", ddd: "65" },
    { cidade: "Campo Grande", uf: "MS", ddd: "67" },
    { cidade: "Goiânia", uf: "GO", ddd: "62" },
    { cidade: "Palmas", uf: "TO", ddd: "63" }
  ];

  const biografias = [
    "Acredito na solidariedade e no consumo consciente.",
    "Gosto de ajudar pessoas da minha comunidade.",
    "Busco dar uma nova utilidade aos meus objetos.",
    "Participo de iniciativas sociais e comunitárias.",
    "Acredito que pequenas doações fazem a diferença.",
    null
  ];

  const cpfs = gerarCpfs(quantidade, 930000001);

  return Array.from({ length: quantidade }, (_, indice) => {
    const nome = gerarNomeBrasileiro();
    const localidade = localidades[indice % localidades.length];

    const suspenso = indice % 10 === 9;
    const inativo = !suspenso && indice % 15 === 14;

    const situacao = suspenso
      ? "SUSPENSO"
      : inativo
        ? "INATIVO"
        : "ATIVO";

    const numeroTelefone = String(indice + 1)
      .padStart(8, "0");

    return usuarioBase({
      nome,
      email: gerarEmailFake(nome, indice),
      cpf: cpfs[indice],
      senha: senhaHash,
      cidade: localidade.cidade,
      uf: localidade.uf,
      telefone: `${localidade.ddd}9${numeroTelefone}`,
      bio: biografias[indice % biografias.length],
      situacao,
      motivo_suspensao: suspenso ? "Suspensão temporária para demonstração." : null,
      suspensao_ate: suspenso ? futureDate(7) : null
    });
  });
}

async function seedUsuarios() {
  const fixos = buildUsuariosFixos();
  const aleatorios = buildUsuariosAleatorios(20);
  const todos = [...fixos, ...aleatorios];
  const validacao = UsuarioSeedSchema.array().safeParse(todos);

  if (!validacao.success) {
    throw new Error("[SEED] Validação de usuários falhou:\n" + JSON.stringify(validacao.error.issues, null, 2));
  }

  const dados = validacao.data;
  const emails = new Set();
  const cpfs = new Set();

  for (const usuario of dados) {
    const email = usuario.email.toLowerCase();

    if (!validarCpf(usuario.cpf)) {
      throw new Error(`[SEED] CPF inválido para ${usuario.nome}.`);
    }

    if (emails.has(email)) {
      throw new Error(`[SEED] E-mail duplicado: ${email}`);
    }

    if (cpfs.has(usuario.cpf)) {
      throw new Error(`[SEED] CPF duplicado para ${usuario.nome}.`);
    }

    emails.add(email);
    cpfs.add(usuario.cpf);
  }

  const usuarios = await Usuario.insertMany(
    dados.map(({ senha: _senha, ...usuario }) => ({
      ...usuario,
      email: usuario.email.toLowerCase()
    }))
  );

  await seedContasCredenciais(usuarios, dados);

  console.log(`[OK] ${usuarios.length} usuários inseridos ` + `(${fixos.length} fixos + ${aleatorios.length} adicionais)`);

  return usuarios;
}

async function seedContasCredenciais(usuarios, dadosOriginais) {
  const senhaPorEmail = new Map(
    dadosOriginais.map((usuario) => [usuario.email.toLowerCase(), usuario.senha]),
  );

  const contas = usuarios.map((usuario) => {
    const senha = senhaPorEmail.get(usuario.email.toLowerCase());

    if (!senha) {
      throw new Error(`[SEED] Credencial não encontrada para ${usuario.email}.`);
    }

    return {
      issuer: "local:credential",
      accountId: String(usuario._id),
      providerId: "credential",
      userId: String(usuario._id),
      password: senha
    };
  });

  const resultado = await getPrisma().account.createMany({ data: contas });

  if (resultado.count !== usuarios.length) {
    throw new Error("[SEED] Quantidade de credenciais incompatível " + "com a quantidade de usuários.");
  }

  console.log(`[OK] ${resultado.count} credenciais Better Auth inseridas`);

  return resultado;
}

// ─────────────────────────────────────────────────────────────────────────────
// 3) ITENS DE DOACAO
// ─────────────────────────────────────────────────────────────────────────────
function buildItens(usuarios, categorias) {
  const [admin, carlos, ana, pedro, maria, joao] = usuarios;

  const catMap = {};
  for (const c of categorias) catMap[c.nome] = c;

  return [
    {
      usuario_id: carlos._id,
      titulo: "Camisetas masculinas tamanho M",
      descricao: "Lote com 5 camisetas em bom estado, lavadas e passadas.",
      categoria_id: catMap["Roupas e Acessorios"]._id,
      condicao_item: "USADO_BOM",
      cidade: "Porto Velho",
      uf: "RO",
      bairro: "Centro",
      condicoes_doacao: "Somente retirada no local.",
      status: "DISPONIVEL"
    },
    {
      usuario_id: ana._id,
      titulo: "Sofa 3 lugares",
      descricao: "Sofa de couro sintetico, usado mas bem conservado.",
      categoria_id: catMap["Moveis"]._id,
      condicao_item: "USADO_REGULAR",
      cidade: "Manaus",
      uf: "AM",
      status: "DISPONIVEL"
    },
    {
      usuario_id: pedro._id,
      titulo: "Notebook Dell i5 8GB",
      descricao: "Notebook funcionando, bateria boa, carregador incluso.",
      categoria_id: catMap["Eletronicos"]._id,
      condicao_item: "SEMINOVO",
      cidade: "Belem",
      uf: "PA",
      status: "DISPONIVEL"
    },
    {
      usuario_id: maria._id,
      titulo: "Kit de livros infantis",
      descricao: "10 livros para criancas de 5 a 10 anos em otimo estado.",
      categoria_id: catMap["Livros e Materiais Educativos"]._id,
      condicao_item: "USADO_BOM",
      cidade: "Porto Velho",
      uf: "RO",
      condicoes_doacao: "Pode ser entregue ou retirado.",
      status: "DISPONIVEL"
    },
    {
      usuario_id: joao._id,
      titulo: "Cesta basica completa",
      descricao: "Cesta com arroz, feijao, oleo, acucar e macarrao.",
      categoria_id: catMap["Alimentos"]._id,
      condicao_item: "NOVO",
      cidade: "Rio Branco",
      uf: "AC",
      status: "DISPONIVEL"
    },
    {
      usuario_id: carlos._id,
      titulo: "Panelas de aluminio",
      descricao: "Jogo com 5 panelas em bom estado.",
      categoria_id: catMap["Utensilios Domesticos"]._id,
      condicao_item: "USADO_BOM",
      cidade: "Porto Velho",
      uf: "RO",
      status: "DISPONIVEL"
    },
    {
      usuario_id: joao._id,
      titulo: "Tenis esportivo numero 42",
      descricao: "Tenis em bom estado, numero 42.",
      categoria_id: catMap["Calcados"]._id,
      condicao_item: "USADO_BOM",
      cidade: "Rio Branco",
      uf: "AC",
      status: "DISPONIVEL"
    },
    {
      usuario_id: carlos._id,
      titulo: "Bicicleta infantil aro 16",
      descricao: "Bicicleta com rodinhas, aro 16, cor azul.",
      categoria_id: catMap["Brinquedos"]._id,
      condicao_item: "USADO_BOM",
      cidade: "Porto Velho",
      uf: "RO",
      status: "RESERVADO"
    },
    {
      usuario_id: ana._id,
      titulo: "Fogao 4 bocas",
      descricao: "Fogao funcionando perfeitamente, entrega apenas em Manaus.",
      categoria_id: catMap["Utensilios Domesticos"]._id,
      condicao_item: "USADO_REGULAR",
      cidade: "Manaus",
      uf: "AM",
      status: "AGUARDANDO_CONFIRMACAO"
    },
    {
      usuario_id: pedro._id,
      titulo: "Roupas femininas tamanho P",
      descricao: "Sacola com roupas femininas variadas em bom estado.",
      categoria_id: catMap["Roupas e Acessorios"]._id,
      condicao_item: "USADO_BOM",
      cidade: "Belem",
      uf: "PA",
      status: "DOADO",
      data_doacao: pastDate(3)
    },
    {
      usuario_id: maria._id,
      titulo: "Mesa de escritorio",
      descricao: "Mesa em MDF, pequenos arranhoes.",
      categoria_id: catMap["Moveis"]._id,
      condicao_item: "USADO_REGULAR",
      cidade: "Porto Velho",
      uf: "RO",
      status: "CANCELADO",
      motivo_cancelamento: "O item não está mais disponível para doação."
    }
  ];
}

async function seedItens(usuarios, categorias) {
  const itens = buildItens(usuarios, categorias);
  const resultado = await ItemDoacao.insertMany(itens);
  const resumo = {};

  for (const item of resultado) {
    resumo[item.status] = (resumo[item.status] || 0) + 1;
  }

  console.log(`[OK] ${resultado.length} itens inseridos`);
  console.log("   Status:", resumo);

  return resultado;
}

// ─────────────────────────────────────────────────────────────────────────────
// 4) INTERESSES
// ─────────────────────────────────────────────────────────────────────────────
function buildInteresses(usuarios, itens) {
  const [admin, carlos, ana, pedro, maria, joao] = usuarios;

  const itemMap = {};
  for (const i of itens) itemMap[i.titulo] = i;

  return [
    {
      item_id: itemMap["Camisetas masculinas tamanho M"]._id,
      usuario_interessado_id: ana._id,
      usuario_doador_id: carlos._id,
      mensagem_interessado: "Tenho interesse nas camisetas! Posso retirar amanha.",
      status: "PENDENTE",
      data_interesse: pastDate(1)
    },
    {
      item_id: itemMap["Notebook Dell i5 8GB"]._id,
      usuario_interessado_id: maria._id,
      usuario_doador_id: pedro._id,
      status: "PENDENTE",
      data_interesse: pastDate(2)
    },
    {
      item_id: itemMap["Bicicleta infantil aro 16"]._id,
      usuario_interessado_id: joao._id,
      usuario_doador_id: carlos._id,
      mensagem_interessado: "Meu filho vai adorar! Obrigado.",
      status: "ACEITO",
      data_interesse: pastDate(5),
      data_resposta: pastDate(4)
    },
    {
      item_id: itemMap["Sofa 3 lugares"]._id,
      usuario_interessado_id: pedro._id,
      usuario_doador_id: ana._id,
      status: "RECUSADO",
      data_interesse: pastDate(7),
      data_resposta: pastDate(6)
    },
    {
      item_id: itemMap["Kit de livros infantis"]._id,
      usuario_interessado_id: joao._id,
      usuario_doador_id: maria._id,
      status: "CANCELADO",
      data_interesse: pastDate(10),
      data_cancelamento: pastDate(8)
    },
    {
      item_id: itemMap["Camisetas masculinas tamanho M"]._id,
      usuario_interessado_id: pedro._id,
      usuario_doador_id: carlos._id,
      status: "EXPIRADO",
      data_interesse: pastDate(30)
    },
    {
      item_id: itemMap["Roupas femininas tamanho P"]._id,
      usuario_interessado_id: joao._id,
      usuario_doador_id: pedro._id,
      mensagem_interessado: "Tenho interesse nas roupas e posso retirar ainda hoje.",
      resposta_doador: "Combinado, vou separar para retirada.",
      status: "ACEITO",
      data_interesse: pastDate(6),
      data_resposta: pastDate(4)
    },
    {
      item_id: itemMap["Fogao 4 bocas"]._id,
      usuario_interessado_id: maria._id,
      usuario_doador_id: ana._id,
      mensagem_interessado: "Tenho interesse no fogão. Podemos combinar a retirada?",
      resposta_doador: "Sim, o fogão já está separado para você.",
      status: "ACEITO",
      data_interesse: pastDate(4),
      data_resposta: pastDate(3)
    }
  ];
}

async function seedInteresses(usuarios, itens) {
  const interesses = buildInteresses(usuarios, itens);
  const docs = await Interesse.insertMany(interesses);
  const statusComInteresseAceito = new Set(["RESERVADO", "AGUARDANDO_CONFIRMACAO", "DOADO"]);

  for (const item of itens) {
    const interessesDoItem = docs.filter((interesse) => sameId(interesse.item_id, item._id));
    const interessesAceitos = interessesDoItem.filter((interesse) => interesse.status === "ACEITO");

    if (interessesAceitos.length > 1) {
      throw new Error(`[SEED] Item "${item.titulo}" possui mais de um interesse aceito.`);
    }

    const exigeInteresseAceito = statusComInteresseAceito.has(item.status);
    const interesseAceito = interessesAceitos[0] || null;

    if (exigeInteresseAceito && !interesseAceito) {
      throw new Error(`[SEED] Item "${item.titulo}" possui status ` + `${item.status}, mas não possui interesse aceito.`);
    }

    if (!exigeInteresseAceito && interesseAceito) {
      throw new Error(`[SEED] Item "${item.titulo}" possui interesse aceito ` + `incompatível com o status ${item.status}.`);
    }

    for (const interesse of interessesDoItem) {
      if (!sameId(interesse.usuario_doador_id, item.usuario_id)) {
        throw new Error(`[SEED] Doador incompatível com o item "${item.titulo}".`);
      }

      if (sameId(interesse.usuario_interessado_id, item.usuario_id)) {
        throw new Error(`[SEED] Doador não pode manifestar interesse no próprio item.`);
      }
    }

    await ItemDoacao.findByIdAndUpdate(item._id, {
      total_interesses: interessesDoItem.length,
      interesse_aceito_id: interesseAceito?._id ?? null
    });

    item.total_interesses = interessesDoItem.length;
    item.interesse_aceito_id = interesseAceito?._id ?? null;
  }

  const resumo = {};

  for (const interesse of docs) {
    resumo[interesse.status] = (resumo[interesse.status] || 0) + 1;
  }

  console.log(`[OK] ${docs.length} interesses inseridos`);
  console.log("   Status:", resumo);

  return docs;
}

// ─────────────────────────────────────────────────────────────────────────────
// 5) AVALIACOES
// ─────────────────────────────────────────────────────────────────────────────
function buildAvaliacoes(usuarios, itens) {
  const [admin, carlos, ana, pedro, maria, joao] = usuarios;

  const itemMap = {};
  for (const i of itens) itemMap[i.titulo] = i;
  const roupasDoadas = itemMap["Roupas femininas tamanho P"];

  return [
    {
      item_id: roupasDoadas._id,
      avaliador_id: joao._id,
      avaliado_id: pedro._id,
      nota: 5,
      comentario: "Otima doacao, roupas em excelente estado!",
      tipo: "INTERESSADO_PARA_DOADOR",
      data_avaliacao: pastDate(2),
    },
    {
      item_id: roupasDoadas._id,
      avaliador_id: pedro._id,
      avaliado_id: joao._id,
      nota: 4,
      comentario: "Pessoa muito educada e pontual.",
      tipo: "DOADOR_PARA_INTERESSADO",
      data_avaliacao: pastDate(2),
    },
  ];
}

async function seedAvaliacoes(usuarios, itens) {
  const resultado = await Avaliacao.insertMany(buildAvaliacoes(usuarios, itens));

  await recalcularMediasAvaliacoes(resultado);

  console.log(`[OK] ${resultado.length} avaliações inseridas`);

  return resultado;
}

async function recalcularMediasAvaliacoes(avaliacoes) {
  const avaliadosIds = [...new Set(avaliacoes.map((avaliacao) => avaliacao.avaliado_id.toString()))];

  for (const avaliadoId of avaliadosIds) {
    const avaliacoesDoUsuario = await Avaliacao.find({ avaliado_id: avaliadoId });
    const total = avaliacoesDoUsuario.length;
    const media = total > 0
      ? avaliacoesDoUsuario.reduce((acc, avaliacao) => acc + avaliacao.nota, 0) / total
      : 0;

    await Usuario.findByIdAndUpdate(avaliadoId, {
      media_avaliacoes: parseFloat(media.toFixed(1)),
      total_avaliacoes: total,
    });
  }
}

async function recalcularTotalDoacoes(usuarios, itens) {
  for (const usuario of usuarios) {
    const total = itens.filter((item) =>
      sameId(item.usuario_id, usuario._id) &&
      item.status === "DOADO"
    ).length;

    await Usuario.findByIdAndUpdate(usuario._id, {
      total_doacoes: total
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// 6) DENUNCIAS
// ─────────────────────────────────────────────────────────────────────────────
function buildDenuncias(usuarios, itens) {
  const [admin, carlos, ana, pedro, maria, joao] = usuarios;

  const itemMap = {};
  for (const i of itens) itemMap[i.titulo] = i;

  return [
    // Carlos — Denúncia de item em análise
    {
      denunciante_id: carlos._id,
      tipo_alvo: "ITEM",
      alvo_item_id: itemMap["Notebook Dell i5 8GB"]._id,
      alvo_usuario_id: null,
      motivo: "SPAM",
      descricao: "Possível anúncio duplicado na plataforma.",
      status: "EM_ANALISE",
      data_denuncia: pastDate(2)
    },

    // Carlos — Denúncia de usuário em análise
    {
      denunciante_id: carlos._id,
      tipo_alvo: "USUARIO",
      alvo_item_id: null,
      alvo_usuario_id: joao._id,
      motivo: "OUTRO",
      descricao: "Solicito uma análise da conduta deste usuário.",
      status: "EM_ANALISE",
      data_denuncia: pastDate(3)
    },

    // Carlos — Denúncia procedente
    {
      denunciante_id: carlos._id,
      tipo_alvo: "USUARIO",
      alvo_item_id: null,
      alvo_usuario_id: usuarios[6]._id,
      motivo: "ASSEDIO",
      descricao: "Comportamento inadequado durante uma negociação.",
      status: "PROCEDENTE",
      resposta_admin: "A denúncia foi analisada e considerada procedente.",
      resposta_admin: "Usuário notificado e suspenso.",
      admin_id: admin._id,
      data_denuncia: pastDate(12),
      data_analise: pastDate(8)
    },

    // Carlos — Denúncia improcedente
    {
      denunciante_id: carlos._id,
      tipo_alvo: "ITEM",
      alvo_item_id: itemMap["Sofa 3 lugares"]._id,
      alvo_usuario_id: null,
      motivo: "FRAUDE",
      descricao: "Suspeita de divergência na descrição do item.",
      status: "IMPROCEDENTE",
      resposta_admin: "Não foram identificadas irregularidades no anúncio.",
      acao_tomada: "Nenhuma ação necessária.",
      admin_id: admin._id,
      data_denuncia: pastDate(20),
      data_analise: pastDate(15)
    },

    // Ana — Denúncia procedente
    {
      denunciante_id: ana._id,
      tipo_alvo: "USUARIO",
      alvo_item_id: null,
      alvo_usuario_id: usuarios[6]._id,
      motivo: "ASSEDIO",
      descricao: "Usuário enviou mensagens inapropriadas.",
      status: "PROCEDENTE",
      resposta_admin: "Usuário notificado e advertido.",
      resposta_admin: "Usuário notificado e suspenso.",
      admin_id: admin._id,
      data_denuncia: pastDate(10),
      data_analise: pastDate(5)
    },

    // Pedro — Denúncia improcedente
    {
      denunciante_id: pedro._id,
      tipo_alvo: "ITEM",
      alvo_item_id: itemMap["Sofa 3 lugares"]._id,
      alvo_usuario_id: null,
      motivo: "FRAUDE",
      descricao: "Item não corresponde à descrição.",
      status: "IMPROCEDENTE",
      resposta_admin: "Análise concluída, denúncia improcedente.",
      acao_tomada: "Nenhuma ação necessária.",
      admin_id: admin._id,
      data_denuncia: pastDate(15),
      data_analise: pastDate(8)
    },

    // Maria — Denúncia em análise
    {
      denunciante_id: maria._id,
      tipo_alvo: "ITEM",
      alvo_item_id: itemMap["Cesta basica completa"]._id,
      alvo_usuario_id: null,
      motivo: "OUTRO",
      descricao: "Solicito a verificação das informações do anúncio.",
      status: "EM_ANALISE",
      data_denuncia: pastDate(1)
    }
  ];
}

async function seedDenuncias(usuarios, itens) {
  const denuncias = buildDenuncias(usuarios, itens);

  const resultado = await Denuncia.insertMany(denuncias);

  const resumo = {};
  for (const d of denuncias) resumo[d.status] = (resumo[d.status] || 0) + 1;
  console.log(`[OK] ${resultado.length} denúncias inseridas`);
  console.log("   Status:", resumo);

  return resultado;
}

// ─────────────────────────────────────────────────────────────────────────────
// 7) NOTIFICACOES
// ─────────────────────────────────────────────────────────────────────────────
function buildNotificacoes(usuarios, interesses, denuncias) {
  const notificacoes = [];

  for (const interesse of interesses) {
    if (interesse.status === "PENDENTE") {
      notificacoes.push({
        usuario_id: interesse.usuario_doador_id,
        tipo: "INTERESSE_RECEBIDO",
        titulo: "Novo interesse",
        mensagem: "Um usuário manifestou interesse no seu item.",
        lida: false,
        referencia_tipo: "interesse",
        referencia_id: interesse._id,
        data_criacao: interesse.data_interesse
      });
    }

    if (["ACEITO", "RECUSADO"].includes(interesse.status)) {
      const aceito = interesse.status === "ACEITO";

      notificacoes.push({
        usuario_id: interesse.usuario_interessado_id,
        tipo: aceito ? "INTERESSE_ACEITO" : "INTERESSE_RECUSADO",
        titulo: aceito ? "Interesse aceito" : "Interesse recusado",
        mensagem: aceito
          ? "Seu interesse foi aceito pelo doador."
          : "Seu interesse foi recusado pelo doador.",
        lida: false,
        referencia_tipo: "interesse",
        referencia_id: interesse._id,
        data_criacao: interesse.data_resposta
      });
    }
  }

  for (const denuncia of denuncias) {
    if (denuncia.status !== "EM_ANALISE") {
      notificacoes.push({
        usuario_id: denuncia.denunciante_id,
        tipo: "DENUNCIA_RESULTADO",
        titulo: "Resultado da denúncia",
        mensagem: denuncia.resposta_admin,
        lida: false,
        referencia_tipo: "denuncia",
        referencia_id: denuncia._id,
        data_criacao: denuncia.data_analise
      });
    }
  }

  return notificacoes;
}

async function seedNotificacoes(usuarios, interesses, denuncias) {
  const resultado = await Notificacao.insertMany(buildNotificacoes(usuarios, interesses, denuncias));

  console.log(`[OK] ${resultado.length} notificações inseridas`);

  return resultado;
}

// ─────────────────────────────────────────────────────────────────────────────
// EXECUCAO PRINCIPAL
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Popula o banco ja conectado (sem connect/disconnect).
 * Pode ser chamado em testes via beforeAll ou pelo script run().
 */
async function limparBancoRelacional() {
  const prisma = getPrisma();

  // ItemDoacao e Interesse possuem uma referência circular opcional por causa
  // do interesse aceito. Soltamos essa referência antes da limpeza.
  await prisma.itemDoacao.updateMany({ data: { interesse_aceito_id: null } });
  await prisma.administracao.deleteMany();
  await prisma.notificacao.deleteMany();
  await prisma.denuncia.deleteMany();
  await prisma.avaliacao.deleteMany();
  await prisma.interesse.deleteMany();
  await prisma.fotoItemDoacao.deleteMany();
  await prisma.itemDoacao.deleteMany();
  await prisma.categoria.deleteMany();
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.verification.deleteMany();
  await prisma.usuario.deleteMany();
}

export async function seedAll() {
  validarAmbienteSeed();

  return runInTransaction(async () => {
    await limparBancoRelacional();

    const categorias = await seedCategorias();
    const usuarios = await seedUsuarios();
    const itens = await seedItens(usuarios, categorias);
    const interesses = await seedInteresses(usuarios, itens);
    const avaliacoes = await seedAvaliacoes(usuarios, itens);
    await recalcularTotalDoacoes(usuarios, itens);
    const denuncias = await seedDenuncias(usuarios, itens);
    const notificacoes = await seedNotificacoes(usuarios, interesses, denuncias);

    return { categorias, usuarios, itens, interesses, avaliacoes, denuncias, notificacoes };
  }, {
    maxWait: 10000,
    timeout: 120000
  });
}

async function run() {
  console.log("\nSeed DoaI -- Iniciando...\n");
  console.log(`   Senha de teste para todos os usuarios: ${SENHA_PURA}\n`);

  await DbConect.conectar();

  const { categorias, usuarios, itens, interesses, avaliacoes, denuncias, notificacoes } = await seedAll();

  const total =
    categorias.length +
    usuarios.length +
    itens.length +
    interesses.length +
    avaliacoes.length +
    denuncias.length +
    notificacoes.length;

  console.log("\n───────────────────────────────────────");
  console.log(`Seed concluido! ~${total} documentos inseridos.`);
  console.log("───────────────────────────────────────\n");
  console.log(`Categorias:    ${categorias.length}`);
  console.log(`Usuarios:      ${usuarios.length}`);
  console.log(`Itens:         ${itens.length}`);
  console.log(`Interesses:    ${interesses.length}`);
  console.log(`Avaliacoes:    ${avaliacoes.length}`);
  console.log(`Denuncias:     ${denuncias.length}`);
  console.log(`Notificacoes:  ${notificacoes.length}`);
  console.log("\nContas de demonstração:");
  console.log(`   Admin:    ${process.env.ADMIN_EMAIL || "admin@example.test"}`);
  console.log("   Usuario:  carlos@example.test");
  console.log("   Suspenso: roberto@example.test");
  console.log("   Inativo:  inativo@example.test");

  await DbConect.desconectar();
  process.exit(0);
}

const __seedFile = fileURLToPath(import.meta.url);
if (process.argv[1] === __seedFile) {
  run().catch((err) => {
    console.error("[ERRO] Erro no seed:", err);
    process.exit(1);
  });
}
