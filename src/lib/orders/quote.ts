/**
 * Orçamentos: situação do link da proposta, selo de validade e leitura do retrato
 * gravado no envio (`quote_versions.snapshot`). A proposta não é documento fiscal.
 */

export type QuoteLinkState =
  "aberta" | "vencida" | "revisando" | "substituida" | "aceita" | "fechada" | "cancelada";

export const QUOTE_STATE_LABELS: Record<QuoteLinkState, string> = {
  aberta: "Aguardando o cliente",
  vencida: "Vencida",
  revisando: "Editada depois do envio",
  substituida: "Substituída",
  aceita: "Aceita pelo cliente",
  fechada: "Fechada pela equipe",
  cancelada: "Cancelada",
};

export function isQuoteLinkState(value: unknown): value is QuoteLinkState {
  return typeof value === "string" && Object.hasOwn(QUOTE_STATE_LABELS, value);
}

/** Dias corridos de `fromIso` até `toIso` (AAAA-MM-DD). Negativo = já passou. */
export function daysBetween(fromIso: string, toIso: string) {
  const a = Date.parse(`${fromIso}T12:00:00Z`);
  const b = Date.parse(`${toIso}T12:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** Data AAAA-MM-DD em DD/MM/AAAA, sem passar por fuso (não "volta um dia"). */
export function formatDay(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export type ValidityTone = "danger" | "warning" | "muted";

/** Selo de validade do orçamento: vencido, vence hoje/em breve ou a data. */
export function quoteValidity(
  validUntil: string | null,
  today: string,
): { label: string; tone: ValidityTone } | null {
  if (!validUntil) return null;
  const left = daysBetween(today, validUntil);
  if (left < 0) return { label: `Vencido em ${formatDay(validUntil)}`, tone: "danger" };
  if (left === 0) return { label: "Vence hoje", tone: "warning" };
  if (left === 1) return { label: "Vence amanhã", tone: "warning" };
  if (left <= 3) return { label: `Vence em ${left} dias`, tone: "warning" };
  return { label: `Válido até ${formatDay(validUntil)}`, tone: "muted" };
}

export type QuoteSnapshot = {
  customer: string;
  items: { description: string; quantity: number; price: number; total: number }[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  validUntil: string | null;
  terms: string | null;
  display: "itens" | "total";
};

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown) => (typeof v === "string" ? v : null);

/** Lê o retrato da versão (jsonb) com segurança: campos ausentes viram zero/vazio. */
export function parseQuoteSnapshot(raw: unknown): QuoteSnapshot {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const items = Array.isArray(o.itens) ? o.itens : [];
  return {
    customer: str(o.cliente) ?? "",
    items: items
      .filter((i): i is Record<string, unknown> => !!i && typeof i === "object")
      .map((i) => ({
        description: str(i.descricao) ?? "",
        quantity: num(i.quantidade),
        price: num(i.preco),
        total: num(i.total),
      })),
    subtotal: num(o.subtotal),
    discount: num(o.desconto),
    shipping: num(o.frete),
    total: num(o.total),
    validUntil: str(o.validade),
    terms: str(o.condicoes),
    display: o.exibicao === "total" ? "total" : "itens",
  };
}
