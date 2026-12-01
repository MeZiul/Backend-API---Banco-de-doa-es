import { ipLivre, limitesAtivos } from "../../middlewares/rateLimiters.js";

describe("ipLivre", () => {
  it("isenta apenas os IPs da lista", () => {
    const lista = "10.0.60.11, 10.0.60.12";
    expect(ipLivre({ ip: "10.0.60.11" }, lista)).toBe(true);
    expect(ipLivre({ ip: "10.0.60.12" }, lista)).toBe(true);
    expect(ipLivre({ ip: "177.93.66.164" }, lista)).toBe(false);
  });

  it("sem lista configurada ninguém é isento", () => {
    expect(ipLivre({ ip: "10.0.60.11" }, undefined)).toBe(false);
    expect(ipLivre({ ip: "10.0.60.11" }, "")).toBe(false);
  });

  it("não isenta requisição sem IP conhecido", () => {
    expect(ipLivre({}, "10.0.60.11")).toBe(false);
  });
});

describe("limitesAtivos", () => {
  it("fica desligado a menos que RATE_LIMIT_ATIVO seja true", () => {
    expect(limitesAtivos(undefined)).toBe(false);
    expect(limitesAtivos("false")).toBe(false);
    expect(limitesAtivos("true")).toBe(true);
  });
});
