import { preencherIssuerDaConta } from "../../config/accountIssuer.js";

describe("preencherIssuerDaConta", () => {
  it.each([
    ["credential", "local:credential"],
    ["google", "https://accounts.google.com"],
    ["github", "oauth:github"],
  ])("preenche o issuer canônico de %s", async (providerId, issuer) => {
    const resultado = await preencherIssuerDaConta({ providerId, accountId: "123" });
    expect(resultado).toEqual({ data: { providerId, accountId: "123", issuer } });
  });

  it("preserva o issuer já informado", async () => {
    const resultado = await preencherIssuerDaConta({
      providerId: "credential",
      accountId: "u1",
      issuer: "issuer-original",
    });

    expect(resultado).toBeUndefined();
  });
});
