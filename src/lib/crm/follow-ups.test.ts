import { describe, expect, it } from "vitest";
import { fillTemplate, unknownTemplateVar, whatsappUrl } from "./follow-ups";

describe("modelos de mensagem", () => {
  it("preenche as variáveis conhecidas", () => {
    expect(
      fillTemplate("Olá, {contato}! O orçamento {pedido} da {grafica} vale até {validade}.", {
        contato: "Rui",
        pedido: "#12",
        grafica: "Smart",
        validade: "20/12",
      }),
    ).toBe("Olá, Rui! O orçamento #12 da Smart vale até 20/12.");
  });

  it("variável sem valor não deixa chaves nem espaço sobrando", () => {
    expect(fillTemplate("Olá, {contato}! Tudo bem?", {})).toBe("Olá,! Tudo bem?");
    expect(fillTemplate("Oi {contato} tudo certo", {})).toBe("Oi tudo certo");
  });

  it("aponta variável desconhecida ou chave aberta", () => {
    expect(unknownTemplateVar("Oi {cliente}")).toBeNull();
    expect(unknownTemplateVar("Oi {nome}")).toBe("{nome}");
    expect(unknownTemplateVar("Oi {cliente")).toBe("{cliente");
  });
});

describe("link do WhatsApp", () => {
  it("põe o 55 no número brasileiro e codifica o texto", () => {
    expect(whatsappUrl("(62) 98888-0001", "Oi & tchau")).toBe(
      "https://wa.me/5562988880001?text=Oi%20%26%20tchau",
    );
  });

  it("mantém o número que já tem DDI", () => {
    expect(whatsappUrl("5562988880001", "Oi")).toBe("https://wa.me/5562988880001?text=Oi");
  });

  it("recusa número curto", () => {
    expect(whatsappUrl("12345", "Oi")).toBeNull();
  });
});
