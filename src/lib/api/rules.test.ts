import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  bearerToken,
  createOrderSchema,
  generateApiKey,
  generateWebhookSecret,
  hashApiKey,
  looksLikeApiKey,
  signWebhook,
  parseWebhookUrl,
  webhookUrlProblem,
} from "./rules";

describe("chaves de API", () => {
  it("gera chave com prefixo visível e guarda só o hash", () => {
    const { key, prefix, hash } = generateApiKey();
    expect(looksLikeApiKey(key)).toBe(true);
    expect(key.startsWith(`${prefix}_`)).toBe(true);
    expect(prefix).toMatch(/^gx_[A-Za-z0-9]{8}$/);
    expect(hash).toBe(hashApiKey(key));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("cada chave é diferente", () => {
    expect(generateApiKey().key).not.toBe(generateApiKey().key);
  });

  it("lê o cabeçalho Bearer", () => {
    expect(bearerToken("Bearer abc")).toBe("abc");
    expect(bearerToken("bearer   abc ")).toBe("abc");
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });

  it("recusa formatos estranhos", () => {
    expect(looksLikeApiKey("gx_123")).toBe(false);
    expect(looksLikeApiKey("")).toBe(false);
  });
});

describe("webhooks", () => {
  it("assina timestamp e corpo com HMAC SHA-256", () => {
    const secret = generateWebhookSecret();
    expect(secret).toMatch(/^whsec_[A-Za-z0-9]{40}$/);
    const expected = createHmac("sha256", secret).update('1700000000.{"a":1}').digest("hex");
    expect(signWebhook(secret, 1700000000, '{"a":1}')).toBe(`t=1700000000,v1=${expected}`);
  });

  it.each([
    ["http://exemplo.com", "https"],
    ["https://localhost/x", "público"],
    ["https://10.0.0.1/x", "público"],
    ["https://usuario:senha@exemplo.com", "usuário"],
    ["nada", "válido"],
    ["https://0x7f.1/", "público"],
    ["https://0x7f000001/", "público"],
    ["https://2130706433/", "público"],
    ["https://127.0.0.1\\.x.com/", "público"],
    ["https://%6c%6fcalhost/", "público"],
    ["https://127。0。0。1/", "público"],
    ["https://redis/", "público"],
    ["https://localhost./x", "público"],
    ["https://10.0.0.1.nip.io/", "público"],
    ["https://[::1]/", "público"],
  ])("recusa %s", (url, trecho) => {
    expect(webhookUrlProblem(url)).toContain(trecho);
  });

  it("aceita https público", () => {
    expect(webhookUrlProblem("https://minhaloja.com.br/webhooks/graphicx")).toBeNull();
    expect(webhookUrlProblem("HTTPS://Loja.COM/@conta?e=a@b")).toBeNull();
  });

  it("normaliza o endereço que vai para o banco", () => {
    expect(parseWebhookUrl("HTTPS://Loja.COM:8443/x y")).toEqual({
      url: "https://loja.com:8443/x%20y",
    });
    expect(parseWebhookUrl("https://café.com.br/x")).toEqual({
      url: "https://xn--caf-dma.com.br/x",
    });
  });
});

describe("criar pedido pela API", () => {
  it("aplica os padrões", () => {
    const parsed = createOrderSchema.parse({
      cliente_nome: "Maria",
      itens: [{ sku: "CV-100", quantidade: 2 }],
    });
    expect(parsed).toMatchObject({ canal: "balcao", status: "novo", precisa_arte: false });
  });

  it("não aceita canal Shopee nem sem itens", () => {
    expect(
      createOrderSchema.safeParse({
        cliente_nome: "Maria",
        canal: "shopee",
        itens: [{ sku: "A1", quantidade: 1 }],
      }).success,
    ).toBe(false);
    expect(createOrderSchema.safeParse({ cliente_nome: "Maria", itens: [] }).success).toBe(false);
  });

  it("limita a quantidade por item e o número de itens", () => {
    const item = { sku: "A1", quantidade: 100_000 };
    expect(createOrderSchema.safeParse({ cliente_nome: "Maria", itens: [item] }).success).toBe(
      true,
    );
    expect(
      createOrderSchema.safeParse({
        cliente_nome: "Maria",
        itens: [{ sku: "A1", quantidade: 100_001 }],
      }).success,
    ).toBe(false);
    expect(
      createOrderSchema.safeParse({ cliente_nome: "Maria", itens: Array(101).fill(item) }).success,
    ).toBe(false);
  });
});
