import express from "express";
import request from "supertest";
import { configureTrustProxy, parseTrustProxyHops } from "../../config/trustProxy.js";

describe("Configuração de trust proxy", () => {
    test("mantém zero proxies confiáveis por padrão", () => {
        expect(parseTrustProxyHops(undefined)).toBe(0);
        expect(parseTrustProxyHops("")).toBe(0);
    });

    test("configura um proxy confiável para o gateway da implantação", () => {
        const app = { set: jest.fn() };

        expect(configureTrustProxy(app, "1")).toBe(1);
        expect(app.set).toHaveBeenCalledWith("trust proxy", 1);
    });

    test.each(["-1", "1.5", "abc"])(
        "rejeita TRUST_PROXY_HOPS inválido: %s",
        (value) => {
            expect(() => parseTrustProxyHops(value)).toThrow(
                "TRUST_PROXY_HOPS deve ser um número inteiro maior ou igual a zero."
            );
        }
    );
});

describe("TRUST_PROXY_IPS", () => {
    function appCom(ips) {
        const app = express();
        configureTrustProxy(app, "0", ips);
        app.get("/ip", (req, res) => res.json({ ip: req.ip }));
        return app;
    }

    it("sem IPs confiáveis, ignora X-Forwarded-For enviado pelo cliente", async () => {
        const resposta = await request(appCom("")).get("/ip").set("X-Forwarded-For", "203.0.113.9");
        expect(resposta.body.ip).not.toBe("203.0.113.9");
    });

    it("confia no X-Forwarded-For só quando a conexão vem de um IP listado", async () => {
        const confiavel = await request(appCom("127.0.0.1,::1,::ffff:127.0.0.1")).get("/ip").set("X-Forwarded-For", "203.0.113.9");
        expect(confiavel.body.ip).toBe("203.0.113.9");
        const outro = await request(appCom("10.0.60.11")).get("/ip").set("X-Forwarded-For", "203.0.113.9");
        expect(outro.body.ip).not.toBe("203.0.113.9");
    });
});
