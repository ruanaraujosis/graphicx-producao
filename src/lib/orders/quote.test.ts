import { describe, expect, it } from "vitest";
import { daysBetween, formatDay, parseQuoteSnapshot, quoteValidity } from "./quote";

describe("validade do orçamento", () => {
  it("conta dias corridos sem erro de fuso", () => {
    expect(daysBetween("2026-12-10", "2026-12-25")).toBe(15);
    expect(daysBetween("2026-12-10", "2026-12-09")).toBe(-1);
  });

  it("formata a data sem voltar um dia", () => {
    expect(formatDay("2026-12-25")).toBe("25/12/2026");
  });

  it("monta o selo conforme o prazo", () => {
    const hoje = "2026-12-10";
    expect(quoteValidity(null, hoje)).toBeNull();
    expect(quoteValidity("2026-12-09", hoje)).toEqual({
      label: "Vencido em 09/12/2026",
      tone: "danger",
    });
    expect(quoteValidity("2026-12-10", hoje)?.label).toBe("Vence hoje");
    expect(quoteValidity("2026-12-11", hoje)?.label).toBe("Vence amanhã");
    expect(quoteValidity("2026-12-13", hoje)).toEqual({
      label: "Vence em 3 dias",
      tone: "warning",
    });
    expect(quoteValidity("2026-12-25", hoje)).toEqual({
      label: "Válido até 25/12/2026",
      tone: "muted",
    });
  });
});

describe("retrato da proposta", () => {
  it("lê o jsonb gravado no envio", () => {
    const s = parseQuoteSnapshot({
      cliente: "Maria",
      itens: [{ descricao: "Banner", quantidade: 2, preco: 50, total: 100 }, null],
      subtotal: 100,
      desconto: 10,
      frete: "5.5",
      total: 95.5,
      validade: "2026-12-25",
      condicoes: "50% na aprovação",
      exibicao: "total",
    });
    expect(s.items).toEqual([{ description: "Banner", quantity: 2, price: 50, total: 100 }]);
    expect(s.shipping).toBe(5.5);
    expect(s.display).toBe("total");
    expect(s.terms).toBe("50% na aprovação");
  });

  it("aguenta dado faltando", () => {
    const s = parseQuoteSnapshot(null);
    expect(s.items).toEqual([]);
    expect(s.total).toBe(0);
    expect(s.display).toBe("itens");
  });
});
