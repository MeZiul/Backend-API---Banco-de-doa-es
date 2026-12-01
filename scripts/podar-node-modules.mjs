// Poda o node_modules de produção da imagem (Dockerfile, estágio deps).
// Mantém só o que o runtime alcança a partir das dependências do package.json, seguindo o
// package-lock com a mesma resolução do Node. Fica de fora:
// - o Prisma CLI (peer opcional do @prisma/client; as migrações rodam fora do container);
// - o código do Scalar além do bundle de /docs (src/docs/scalar.js só faz resolve + sendFile).
// Uso: node podar-node-modules.mjs [pasta com package-lock.json e node_modules]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const IGNORAR = new Set(["prisma"]);
const SO_ARQUIVOS = { "@scalar/api-reference": ["package.json", "dist/index.js", "dist/browser/standalone.js"] };

const raiz = path.resolve(process.argv[2] ?? ".");
const pacotes = JSON.parse(readFileSync(path.join(raiz, "package-lock.json"), "utf8")).packages;

// Procura em <pacote>/node_modules e sobe até a raiz, como o require do Node.
function resolver(de, nome) {
  let base = de;
  for (;;) {
    const candidato = `${base ? `${base}/` : ""}node_modules/${nome}`;
    if (pacotes[candidato]) return candidato;
    if (!base) return null;
    const corte = base.lastIndexOf("/node_modules/");
    base = corte === -1 ? "" : base.slice(0, corte);
  }
}

const manter = new Set();
const fila = [""];
while (fila.length) {
  const atual = fila.pop();
  const info = pacotes[atual] ?? {};
  const deps = { ...info.dependencies, ...info.optionalDependencies, ...info.peerDependencies };
  for (const nome of Object.keys(deps)) {
    if (IGNORAR.has(nome)) continue;
    const peerOpcional = info.peerDependenciesMeta?.[nome]?.optional && !info.dependencies?.[nome];
    if (peerOpcional) continue;
    const alvo = resolver(atual, nome);
    if (!alvo || manter.has(alvo)) continue;
    manter.add(alvo);
    if (!(nome in SO_ARQUIVOS)) fila.push(alvo);
  }
}

let removidos = 0;
for (const chave of Object.keys(pacotes)) {
  if (!chave.startsWith("node_modules/") || manter.has(chave)) continue;
  const destino = path.join(raiz, chave);
  if (existsSync(destino)) {
    rmSync(destino, { recursive: true, force: true });
    removidos += 1;
  }
}
rmSync(path.join(raiz, "node_modules", ".bin"), { recursive: true, force: true });

for (const [nome, arquivos] of Object.entries(SO_ARQUIVOS)) {
  const pasta = path.join(raiz, "node_modules", nome);
  const guardados = arquivos.map((arquivo) => [arquivo, readFileSync(path.join(pasta, arquivo))]);
  rmSync(pasta, { recursive: true, force: true });
  for (const [arquivo, conteudo] of guardados) {
    mkdirSync(path.dirname(path.join(pasta, arquivo)), { recursive: true });
    writeFileSync(path.join(pasta, arquivo), conteudo);
  }
}

console.log(JSON.stringify({ mantidos: manter.size, removidos }));
