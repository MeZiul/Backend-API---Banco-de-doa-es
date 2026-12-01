import { preencherIssuerDaConta } from "../../config/accountIssuer.js";

describe("preencherIssuerDaConta", () => {
  it("preenche o issuer de contas OAuth a partir do provider", async () => {
    const resultado = await preencherIssuerDaConta({ providerId: "google", accountId: "123" });

    expect(resultado).toEqual({
      data: { providerId: "google", accountId: "123", issuer: "oauth:google" },
    });
  });

  it("preserva o issuer já informado", async () => {
    const resultado = await preencherIssuerDaConta({
      providerId: "credential",
      accountId: "u1",
      issuer: "local:credential",
    });

    expect(resultado).toBeUndefined();
  });
});
