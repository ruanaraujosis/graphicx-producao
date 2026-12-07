import { describe, expect, it } from "vitest";
import { PANEL_COLUMNS, PANEL_SECTORS, parseSector, sortQueue } from "./production-panel";

describe("painel de produção", () => {
  it("cada etapa leva à próxima da produção", () => {
    expect(PANEL_COLUMNS.aprovado.next).toBe("em_impressao");
    expect(PANEL_COLUMNS.em_impressao.next).toBe("acabamento");
    expect(PANEL_COLUMNS.acabamento.next).toBe("expedicao");
  });

  it("filtra o setor da TV", () => {
    expect(parseSector("impressao")).toBe("impressao");
    expect(parseSector("xyz")).toBe("tudo");
    expect(PANEL_SECTORS.acabamento.columns).toEqual(["acabamento"]);
  });

  it("ordena a fila pelo prazo, sem prazo no fim", () => {
    const list = [
      { number: 3, dueDate: null },
      { number: 2, dueDate: "2026-12-10" },
      { number: 1, dueDate: "2026-12-08" },
      { number: 4, dueDate: "2026-12-08" },
    ];
    expect(sortQueue(list).map((o) => o.number)).toEqual([1, 4, 2, 3]);
  });
});
