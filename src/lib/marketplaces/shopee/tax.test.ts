import { describe, expect, it } from "vitest";
import { gtinCode, taxInfoBody } from "./tax";

describe("dados fiscais do anúncio", () => {
  it("monta o tax_info com os nomes da Shopee", () => {
    expect(
      taxInfoBody({
        ncm: "49111090",
        cest: null,
        cfop: "5102",
        cfop_other_state: "6102",
        csosn: "102",
        origin: 0,
        measure_unit: "UN",
      }),
    ).toEqual({
      ncm: "49111090",
      cest: "00",
      same_state_cfop: "5102",
      diff_state_cfop: "6102",
      csosn: "102",
      origin: "0",
      measure_unit: "UN",
    });
  });

  it("deixa de fora o que não foi preenchido", () => {
    const body = taxInfoBody({
      ncm: "49111090",
      cest: "1234567",
      cfop: null,
      cfop_other_state: null,
      csosn: null,
      origin: 2,
      measure_unit: "KIT",
    });
    expect(body).toEqual({ ncm: "49111090", cest: "1234567", origin: "2", measure_unit: "KIT" });
  });

  it("sem GTIN manda 00", () => {
    expect(gtinCode(null)).toBe("00");
    expect(gtinCode("7891234567895")).toBe("7891234567895");
  });
});
