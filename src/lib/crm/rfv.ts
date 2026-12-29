/**
 * Classificação RFV do CRM (recência, frequência e valor dos últimos 12 meses, de 1 a 5).
 * Calculada pela rotina diária no banco (`private.crm_compute_rfv`); aqui ficam só os nomes.
 */

export const RFV_LABELS = ["campeao", "fiel", "promissor", "em_risco", "perdido"] as const;
export type RfvLabel = (typeof RFV_LABELS)[number];

export const RFV_LABEL_NAMES: Record<RfvLabel, string> = {
  campeao: "Campeão",
  fiel: "Fiel",
  promissor: "Promissor",
  em_risco: "Em risco",
  perdido: "Perdido",
};

export const RFV_LABEL_HINTS: Record<RfvLabel, string> = {
  campeao: "compra com frequência, gasta bem e comprou há pouco",
  fiel: "compra com regularidade",
  promissor: "comprou há pouco, ainda com poucas compras",
  em_risco: "comprava bem, mas está sumindo",
  perdido: "comprou pouco e faz tempo",
};

/** Filtro dos segmentos: os rótulos e quem está sem nota (sem compras em 12 meses). */
export const RFV_FILTERS = [...RFV_LABELS, "sem_compras"] as const;
export type RfvFilter = (typeof RFV_FILTERS)[number];

export function rfvFilterName(f: RfvFilter) {
  return f === "sem_compras" ? "Sem compras em 12 meses" : RFV_LABEL_NAMES[f];
}

export function isRfvLabel(v: unknown): v is RfvLabel {
  return typeof v === "string" && (RFV_LABELS as readonly string[]).includes(v);
}
