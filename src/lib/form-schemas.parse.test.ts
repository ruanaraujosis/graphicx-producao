import { describe, expect, it } from "vitest";
import { decimal, parseDecimal } from "./form-schemas";

describe("parseDecimal (pt-BR)", () => {
  it.each([
    ["1.500,50", 1500.5],
    ["1.500.000,00", 1500000],
    ["2,5", 2.5],
    ["2.5", 2.5],
    ["0.125", 0.125],
    ["0.500", 0.5],
    ["12.34", 12.34],
    ["1500", 1500],
    [" 10 ", 10],
  ])("%s → %d", (input, expected) => {
    expect(parseDecimal(input)).toBe(expected);
  });

  it.each(["1.500", "1.250", "2.125", "1.500.000", "-1.500"])(
    "recusa o ambíguo %s (milhar ou decimal?)",
    (input) => {
      expect(parseDecimal(input)).toBeNaN();
    },
  );

  it("a mensagem pede a vírgula", () => {
    const r = decimal({ label: "Quantidade" }).safeParse("1.250");
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toMatch(/vírgula/);
  });

  it("vazio vira indefinido e lixo vira NaN", () => {
    expect(parseDecimal("")).toBeUndefined();
    expect(parseDecimal("abc")).toBeNaN();
  });
});
