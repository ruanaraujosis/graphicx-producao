import { describe, expect, it } from "vitest";
import { rankingFromTotals } from "./ranking";

describe("ranking da equipe", () => {
  const members = [
    { userId: "ana", name: "Ana", role: "Vendas" },
    { userId: "bia", name: "Bia", role: "Produção" },
    { userId: "caio", name: "Caio", role: null },
  ];
  const totals = [
    {
      user_id: "ana",
      sales: "150.5",
      orders: 2,
      last_sale_at: "2026-10-20T12:00:00Z",
      produced: 1,
    },
    { user_id: "bia", sales: 300, orders: 1, last_sale_at: "2026-10-10T12:00:00Z", produced: 0 },
    { user_id: "caio", sales: 0, orders: 0, last_sale_at: null, produced: 2 },
    { user_id: "fora", sales: 999, orders: 9, last_sale_at: null, produced: 9 },
  ];
  const rates = new Map([["ana", 10]]);
  const october = rankingFromTotals(members, totals, rates, true);

  it("ordena por vendas e deixa de fora quem não está na equipe", () => {
    expect(october.map((m) => m.userId)).toEqual(["bia", "ana", "caio"]);
  });

  it("calcula ticket médio e mantém a última venda", () => {
    expect(october.find((m) => m.userId === "ana")).toMatchObject({
      sales: 150.5,
      orders: 2,
      avgTicket: 75.25,
      lastSaleAt: "2026-10-20T12:00:00Z",
    });
  });

  it("calcula a comissão pelo percentual definido", () => {
    expect(october.find((m) => m.userId === "ana")).toMatchObject({
      commissionRate: 10,
      commission: 15.05,
    });
    expect(october.find((m) => m.userId === "bia")).toMatchObject({
      commissionRate: null,
      commission: 0,
    });
  });

  it("quem está na equipe e não aparece no banco fica com zero", () => {
    const only = rankingFromTotals(members, [], rates, true);
    expect(only.every((m) => m.sales === 0 && m.orders === 0 && m.produced === 0)).toBe(true);
  });

  it("sem ver o financeiro, nenhum valor em R$ sai (nem a taxa)", () => {
    const rows = rankingFromTotals(members, totals, rates, false);
    expect(rows.every((m) => m.sales === 0 && m.avgTicket === 0 && m.commission === 0)).toBe(true);
    expect(rows.every((m) => m.commissionRate === null)).toBe(true);
    expect(rows.find((m) => m.userId === "ana")?.orders).toBe(2);
  });
});
