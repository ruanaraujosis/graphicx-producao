/** Ordem de serviço impressa: modelo da folha e textos de cada item. */

export const OS_MODELS = {
  item: "Uma folha por item",
  pedido: "Uma folha por pedido",
} as const;
export type OsModel = keyof typeof OS_MODELS;

/** Cookie com o último modelo escolhido (cada pessoa, em cada aparelho). */
export const OS_MODEL_COOKIE = "os_modelo";

export function parseOsModel(...values: unknown[]): OsModel {
  for (const v of values)
    if (typeof v === "string" && Object.hasOwn(OS_MODELS, v)) return v as OsModel;
  return "item";
}

const cm = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** "270 × 80 cm", "270 cm" (só largura) ou null quando não há medida. */
export function formatMeasure(width: number | null, height: number | null) {
  if (width && height) return `${cm(width)} × ${cm(height)} cm`;
  if (width || height) return `${cm((width ?? height) as number)} cm`;
  return null;
}

/** Área em m² (para conferência de material), só com as duas medidas. */
export function areaM2(width: number | null, height: number | null, quantity = 1) {
  if (!width || !height) return null;
  return Math.round(((width * height) / 10_000) * quantity * 100) / 100;
}
