import { describe, expect, it } from "vitest";
import {
  bucketLabel,
  change,
  defaultGroup,
  heatmapMatrix,
  MAX_DAYS,
  parsePeriod,
  share,
} from "./sales";

const TODAY = "2026-12-06";

describe("parsePeriod", () => {
  it("usa 30 dias por padrão, agrupado por dia", () => {
    expect(parsePeriod({}, TODAY)).toEqual({
      from: "2026-11-07",
      to: TODAY,
      preset: "30d",
      group: "dia",
      days: 30,
    });
  });

  it("calcula o mês passado inteiro", () => {
    const p = parsePeriod({ periodo: "mes-anterior" }, TODAY);
    expect([p.from, p.to, p.days]).toEqual(["2026-11-01", "2026-11-30", 30]);
  });

  it("começa o ano em 1º de janeiro e agrupa por mês", () => {
    const p = parsePeriod({ periodo: "ano" }, TODAY);
    expect([p.from, p.group]).toEqual(["2026-01-01", "mes"]);
  });

  it("aceita datas digitadas e não passa de hoje", () => {
    const p = parsePeriod({ de: "2026-10-01", ate: "2027-01-10" }, TODAY);
    expect([p.from, p.to, p.preset]).toEqual(["2026-10-01", TODAY, null]);
  });

  it("ignora datas inválidas ou invertidas", () => {
    expect(parsePeriod({ de: "2026-12-01", ate: "2026-11-01" }, TODAY).preset).toBe("30d");
    expect(parsePeriod({ de: "ontem", ate: "amanhã" }, TODAY).preset).toBe("30d");
    expect(parsePeriod({ de: "2026-02-31", ate: "" }, TODAY).preset).toBe("30d");
  });

  it("aceita só uma das datas (a outra em branco)", () => {
    const de = parsePeriod({ de: "2026-11-20", ate: "" }, TODAY);
    expect([de.from, de.to, de.preset]).toEqual(["2026-11-20", TODAY, null]);
    const ate = parsePeriod({ de: "", ate: "2026-11-30" }, TODAY);
    expect([ate.from, ate.to, ate.days]).toEqual(["2026-11-01", "2026-11-30", 30]);
  });

  it("não aceita nomes internos como atalho ou agrupamento", () => {
    const p = parsePeriod({ periodo: "constructor", agrupar: "toString" }, TODAY);
    expect([p.preset, p.group]).toEqual(["30d", "dia"]);
  });

  it("limita o período ao máximo do banco", () => {
    expect(parsePeriod({ de: "2020-01-01", ate: TODAY }, TODAY).days).toBe(MAX_DAYS);
  });

  it("respeita o agrupamento escolhido", () => {
    expect(parsePeriod({ agrupar: "semana" }, TODAY).group).toBe("semana");
    expect(parsePeriod({ agrupar: "hora" }, TODAY).group).toBe("dia");
  });
});

describe("indicadores", () => {
  it("agrupa por dia, semana ou mês conforme o tamanho do período", () => {
    expect(defaultGroup(30)).toBe("dia");
    expect(defaultGroup(90)).toBe("semana");
    expect(defaultGroup(365)).toBe("mes");
  });

  it("calcula a variação só quando há base", () => {
    expect(change(150, 100)).toBe(50);
    expect(change(50, 200)).toBe(-75);
    expect(change(10, 0)).toBeNull();
  });

  it("calcula a fatia do total", () => {
    expect(share(1, 3)).toBe(33.3);
    expect(share(5, 0)).toBe(0);
  });

  it("monta a matriz de horários e o máximo", () => {
    const { matrix, max } = heatmapMatrix([
      { dow: 1, hour: 9, orders: 2, gross: 10 },
      { dow: 7, hour: 23, orders: 5, gross: 50 },
      { dow: 9, hour: 1, orders: 99, gross: 0 },
    ]);
    expect(matrix[0][9]).toBe(2);
    expect(matrix[6][23]).toBe(5);
    expect(max).toBe(5);
  });

  it("rotula as barras da evolução", () => {
    expect(bucketLabel("2026-12-06", "dia")).toBe("06/12");
    expect(bucketLabel("2026-11-30", "semana")).toBe("sem. 30/11");
    expect(bucketLabel("2026-12-01", "mes")).toBe("dez/26");
  });
});
