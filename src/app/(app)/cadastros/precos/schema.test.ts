import { describe, expect, it } from "vitest";
import { rulesSchema } from "./schema";

describe("ajuste de preço por canal", () => {
  it("campo em branco é sem ajuste (0%)", () => {
    expect(rulesSchema.parse({ balcao: "", shopee: "15", whatsapp: "-5,5" })).toEqual({
      balcao: 0,
      shopee: 15,
      whatsapp: -5.5,
    });
  });

  it("valor que não é número não vira 0% sem querer", () => {
    expect(rulesSchema.safeParse({ balcao: null, shopee: "10", whatsapp: "0" }).success).toBe(
      false,
    );
    expect(rulesSchema.safeParse({ balcao: "abc", shopee: "10", whatsapp: "0" }).success).toBe(
      false,
    );
    expect(rulesSchema.safeParse({ shopee: "10", whatsapp: "0" }).success).toBe(false);
  });
});
