import { expect, test } from "@jest/globals";
import { lerConfiguracaoS3 } from "../../config/storage.js";

test("modo local dispensa configuração de S3", () => {
    expect(lerConfiguracaoS3({})).toBeNull();
});

test.each([
    [{}, /S3_PUBLIC_URL/],
    [{ S3_PUBLIC_URL: "file:///tmp/imagens" }, /S3_PUBLIC_URL/],
    [{ S3_PUBLIC_URL: "https://publico.example.test" }, /S3_ENDPOINT/],
    [{ S3_PUBLIC_URL: "https://publico.example.test", S3_ENDPOINT: "https://s3.example.test" }, /S3_ACCESS_KEY_ID/],
])("configuração incompleta falha cedo %j", (env, mensagem) => {
    expect(() => lerConfiguracaoS3({ S3_BUCKET: "teste", ...env })).toThrow(mensagem);
});
