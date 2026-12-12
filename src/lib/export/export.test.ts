// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { toCsv, toXlsx, spDay } = await import("./table");

type Row = { name: string; value: number; due: string };
const columns = [
  { header: "Nome", value: (r: Row) => r.name },
  { header: "Valor", value: (r: Row) => r.value, type: "money" as const },
  { header: "Vencimento", value: (r: Row) => r.due, type: "date" as const },
];

describe("exportação", () => {
  it("CSV no padrão brasileiro, com BOM e escape", () => {
    const csv = toCsv(columns, [
      { name: "Aluguel; galpão", value: 1500.5, due: "2026-10-05" },
      { name: 'Papel "A4"', value: 0.06, due: "2026-11-01" },
    ]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("Nome;Valor;Vencimento\r\n");
    expect(csv).toContain('"Aluguel; galpão";1.500,50;05/10/2026');
    expect(csv).toContain('"Papel ""A4""";0,06;01/11/2026');
  });

  it("texto que vira fórmula no Excel sai como texto", () => {
    const csv = toCsv(columns, [
      { name: '=HYPERLINK("http://x")', value: 1, due: "2026-10-05" },
      { name: "+55 11 9999", value: 1, due: "2026-10-05" },
      { name: "@SOMA(A1)", value: 1, due: "2026-10-05" },
      { name: "-2+3", value: 1, due: "2026-10-05" },
    ]);
    expect(csv).toContain('"\'=HYPERLINK(""http://x"")";');
    expect(csv).toContain("'+55 11 9999;");
    expect(csv).toContain("'@SOMA(A1);");
    expect(csv).toContain("'-2+3;");
  });

  it("data com hora vira o dia de São Paulo", () => {
    expect(spDay("2026-10-05")).toBe("2026-10-05");
    // 01:30 UTC do dia 6 ainda é 22:30 do dia 5 em São Paulo.
    expect(spDay("2026-10-06T01:30:00+00:00")).toBe("2026-10-05");
    const csv = toCsv(columns, [{ name: "x", value: 1, due: "2026-10-06T01:30:00+00:00" }]);
    expect(csv).toContain(";05/10/2026");
  });

  it("Excel gera um .xlsx (zip)", async () => {
    const buffer = await toXlsx(columns, [{ name: "Teste", value: 10, due: "2026-10-05" }]);
    expect(buffer.length).toBeGreaterThan(1000);
    // Arquivos .xlsx são zip: começam com "PK".
    expect(buffer.subarray(0, 2).toString()).toBe("PK");
  });
});
