import { describe, expect, it } from "vitest";
import {
  DEFAULT_SLA_CONFIG,
  computeSla,
  formatDuration,
  slaDeadline,
  slaTimeText,
  workMs,
  type SlaConfig,
} from "./sla";

const start = "2026-12-01T12:00:00Z";
const deadline = new Date("2026-12-03T12:00:00Z"); // 48 h de janela

describe("SLA da OS", () => {
  it("usa o limite de postagem ou o fim do dia da entrega em Brasília", () => {
    expect(slaDeadline("2026-12-05T18:00:00Z", "2026-12-09")?.toISOString()).toBe(
      "2026-12-05T18:00:00.000Z",
    );
    expect(slaDeadline(null, "2026-12-09")?.toISOString()).toBe("2026-12-10T03:00:00.000Z");
    expect(slaDeadline(null, null)).toBeNull();
  });

  it("vai de 100% no início a 0% no prazo", () => {
    expect(computeSla({ start, deadline, finishedAt: null, now: new Date(start) }).percent).toBe(
      100,
    );
    const half = computeSla({
      start,
      deadline,
      finishedAt: null,
      now: new Date("2026-12-02T12:00:00Z"),
    });
    expect([half.percent, half.state]).toEqual([50, "no_prazo"]);
  });

  it("marca atenção, crítico e fica negativo no atraso", () => {
    const at = (iso: string) =>
      computeSla({ start, deadline, finishedAt: null, now: new Date(iso) });
    expect(at("2026-12-03T03:00:00Z").state).toBe("atencao"); // 18,8%
    expect(at("2026-12-03T08:00:00Z").state).toBe("critico"); // 8,3%
    const late = at("2026-12-03T24:00:00Z");
    expect([late.percent, late.state]).toEqual([-25, "atrasado"]);
    expect(slaTimeText(late)).toBe("atrasado 12h");
  });

  it("congela na conclusão", () => {
    const done = computeSla({
      start,
      deadline,
      finishedAt: "2026-12-02T12:00:00Z",
      now: new Date("2026-12-20T00:00:00Z"),
    });
    expect([done.percent, done.state]).toEqual([50, "concluido"]);
    expect(slaTimeText(done)).toBe("concluído 1d antes do prazo");
  });

  it("sem prazo não calcula", () => {
    expect(computeSla({ start, deadline: null, finishedAt: null, now: new Date() }).state).toBe(
      "sem_prazo",
    );
  });

  it("escreve a duração", () => {
    expect(formatDuration(3 * 3_600_000 + 20 * 60_000)).toBe("3h 20min");
    expect(formatDuration(-(26 * 3_600_000))).toBe("1d 2h");
    expect(formatDuration(5 * 60_000)).toBe("5min");
  });

  it("sem data de entrega usa o prazo padrão dos produtos", () => {
    expect(slaDeadline(null, null, "2026-12-04T21:00:00Z")?.toISOString()).toBe(
      "2026-12-04T21:00:00.000Z",
    );
  });

  it("desconta as pausas e marca a OS pausada", () => {
    // 12 h corridas desde o início, 6 h delas pausadas: consumiu 6 h de 48 h.
    const now = new Date("2026-12-02T00:00:00Z");
    const closed = computeSla({ start, deadline, finishedAt: null, now, pausedSeconds: 6 * 3600 });
    expect([closed.percent, closed.state]).toEqual([87.5, "no_prazo"]);
    const open = computeSla({
      start,
      deadline,
      finishedAt: null,
      now,
      pausedSince: "2026-12-01T18:00:00Z",
    });
    expect([open.percent, open.state]).toEqual([87.5, "pausado"]);
    expect(slaTimeText(open)).toBe("pausado, faltam 1d 18h");
  });
});

describe("SLA em horas comerciais", () => {
  const config: SlaConfig = {
    ...DEFAULT_SLA_CONFIG,
    mode: "comerciais",
    holidays: ["2026-12-08"],
    warningPct: 30,
    criticalPct: 15,
  };
  const ms = (iso: string) => new Date(iso).getTime();

  it("conta só o expediente e pula feriados (igual ao banco)", () => {
    // Segunda 07h → terça 10h: 10 h na segunda; terça é feriado.
    expect(workMs(config, ms("2026-12-07T07:00:00-03:00"), ms("2026-12-08T10:00:00-03:00"))).toBe(
      10 * 3_600_000,
    );
    // Sábado 8h–12h e domingo fechado.
    expect(workMs(config, ms("2026-12-12T00:00:00-03:00"), ms("2026-12-14T00:00:00-03:00"))).toBe(
      4 * 3_600_000,
    );
  });

  it("usa os limites da gráfica e fala em horas úteis", () => {
    // Prazo quarta 18h; começou segunda 8h: 20 h úteis (ter. feriado). Agora: quarta 13h.
    const sla = computeSla({
      start: "2026-12-07T08:00:00-03:00",
      deadline: new Date("2026-12-09T18:00:00-03:00"),
      finishedAt: null,
      now: new Date("2026-12-09T13:00:00-03:00"),
      config,
    });
    expect([sla.percent, sla.state]).toEqual([25, "atencao"]);
    expect(slaTimeText(sla)).toBe("faltam 5h úteis");
  });
});
