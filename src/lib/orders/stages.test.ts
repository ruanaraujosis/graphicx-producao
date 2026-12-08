import { describe, expect, it } from "vitest";
import { orderStages, timeByStatus } from "./stages";

const ev = (type: string, to: string | null, at: string, extra: object = {}) => ({
  type,
  to_status: to as never,
  actor_id: "u1",
  created_at: at,
  ...extra,
});

describe("etapas da OS", () => {
  const events = [
    ev("status", "em_impressao", "2026-12-07T13:00:00Z"),
    ev("criado", "novo", "2026-12-07T10:00:00Z"),
    ev("responsavel", "novo", "2026-12-07T11:00:00Z", { subject_id: "u2" }),
    ev("comentario", null, "2026-12-07T12:00:00Z"),
    ev("responsavel", "em_impressao", "2026-12-07T13:30:00Z", { subject_id: "u3" }),
    ev("status", "novo", "2026-12-07T15:00:00Z"),
  ];
  const stages = orderStages(events, new Date("2026-12-07T16:00:00Z"));

  it("monta as etapas com duração e responsável", () => {
    expect(stages.map((s) => [s.status, s.ms / 3_600_000, s.responsibleId])).toEqual([
      ["novo", 3, "u2"],
      ["em_impressao", 2, "u3"],
      ["novo", 1, null],
    ]);
    expect(stages.at(-1)?.end).toBeNull();
  });

  it("soma o tempo de cada etapa", () => {
    expect(timeByStatus(stages).get("novo")).toBe(4 * 3_600_000);
  });
});
