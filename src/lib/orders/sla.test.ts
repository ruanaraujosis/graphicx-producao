import { describe, expect, it } from "vitest";
import { computeSla, formatDuration, slaDeadline, slaTimeText } from "./sla";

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
});
