import { describe, expect, it } from "vitest";
import { easterSunday, nationalHolidays } from "./holidays";

describe("feriados nacionais", () => {
  it("calcula a Páscoa", () => {
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
  });

  it("lista os 10 feriados com a Sexta-feira Santa", () => {
    const list = nationalHolidays(2026);
    expect(list).toHaveLength(10);
    expect(list.find((h) => h.name === "Sexta-feira Santa")?.day).toBe("2026-04-03");
    expect(list[0]?.day).toBe("2026-01-01");
  });
});
