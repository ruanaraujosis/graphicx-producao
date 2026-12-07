import { describe, expect, it } from "vitest";
import { areaM2, formatMeasure, parseOsModel } from "./service-order";

describe("ordem de serviço", () => {
  it("usa o modelo pedido na URL, depois o guardado, depois uma folha por item", () => {
    expect(parseOsModel("pedido", "item")).toBe("pedido");
    expect(parseOsModel(undefined, "pedido")).toBe("pedido");
    expect(parseOsModel("outro", undefined)).toBe("item");
  });

  it("escreve a medida", () => {
    expect(formatMeasure(270, 80)).toBe("270 × 80 cm");
    expect(formatMeasure(90.5, null)).toBe("90,5 cm");
    expect(formatMeasure(null, null)).toBeNull();
  });

  it("calcula a área em m²", () => {
    expect(areaM2(270, 80)).toBe(2.16);
    expect(areaM2(50, 50, 4)).toBe(1);
    expect(areaM2(50, null)).toBeNull();
  });
});
