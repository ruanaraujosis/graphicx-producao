import { z } from "zod";
import { parseDecimal } from "@/lib/form-schemas";
import { RFV_FILTERS } from "./rfv";

/**
 * Segmentos de clientes do CRM. Os filtros andam na URL da tela (para a prévia e a
 * exportação usarem o mesmo recorte) e são salvos em `customer_segments.filters`, que o
 * banco valida de novo (`private.valid_segment_filters`). As chaves aqui e lá são as mesmas.
 */

export const CONSENT_CHANNELS = ["whatsapp", "email", "sms"] as const;
export type ConsentChannel = (typeof CONSENT_CHANNELS)[number];
export const CONSENT_CHANNEL_LABELS: Record<ConsentChannel, string> = {
  whatsapp: "WhatsApp",
  email: "E-mail",
  sms: "SMS",
};

export const CONSENT_STATUSES = ["aceita", "recusa", "sem_registro"] as const;
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];
export const CONSENT_STATUS_LABELS: Record<ConsentStatus, string> = {
  aceita: "Aceitou ofertas",
  recusa: "Recusou ofertas",
  sem_registro: "Sem registro",
};

export const ORIGINS = ["balcao", "shopee", "whatsapp"] as const;

const isoDate = z.iso.date("Data inválida.");
const money = z
  .number("Valor inválido.")
  .min(0, "Valor inválido.")
  .max(1_000_000_000, "Valor inválido.");

export const segmentFiltersSchema = z
  .object({
    inactive_days_min: z
      .number("Dias inválidos.")
      .int("Dias inválidos.")
      .min(1, "Use de 1 a 3650 dias.")
      .max(3650, "Use de 1 a 3650 dias."),
    first_purchase_from: isoDate,
    first_purchase_to: isoDate,
    total_min: money,
    total_max: money,
    tags: z.array(z.string().trim().min(1).max(30)).min(1).max(20),
    owner: z.union([z.literal("nenhum"), z.uuid()]),
    city: z.string().trim().min(1).max(80),
    origin: z.enum(ORIGINS),
    consent_channel: z.enum(CONSENT_CHANNELS),
    consent_status: z.enum(CONSENT_STATUSES),
    rfv_label: z.enum(RFV_FILTERS),
    include_inactive: z.boolean(),
  })
  .partial()
  .strict()
  .refine((f) => (f.consent_channel === undefined) === (f.consent_status === undefined), {
    message: "Escolha o canal e a situação do consentimento.",
  })
  .refine(
    (f) =>
      !f.first_purchase_from ||
      !f.first_purchase_to ||
      f.first_purchase_from <= f.first_purchase_to,
    { message: "A data inicial da 1ª compra vem antes da final." },
  )
  .refine(
    (f) => f.total_min === undefined || f.total_max === undefined || f.total_min <= f.total_max,
    {
      message: "O valor mínimo comprado não pode passar do máximo.",
    },
  );
export type SegmentFilters = z.infer<typeof segmentFiltersSchema>;

/** Nome de cada filtro na URL. */
const PARAM = {
  inactive_days_min: "dias",
  first_purchase_from: "de",
  first_purchase_to: "ate",
  total_min: "min",
  total_max: "max",
  tags: "etiquetas",
  owner: "resp",
  city: "cidade",
  origin: "origem",
  consent_channel: "canal",
  consent_status: "consent",
  rfv_label: "rfv",
  include_inactive: "inativos",
} as const satisfies Record<keyof SegmentFilters, string>;

type RawParams = Record<string, string | string[] | undefined>;

function first(v: string | string[] | undefined) {
  const s = Array.isArray(v) ? v[0] : v;
  const t = s?.trim();
  return t ? t : undefined;
}

/**
 * Filtros a partir da URL. Campo vazio é ignorado; valor inválido também vira erro para a
 * tela mostrar (sem filtrar por algo diferente do que a pessoa pediu).
 */
export function filtersFromParams(
  params: RawParams,
): { ok: true; filters: SegmentFilters } | { ok: false; error: string } {
  const raw: Record<string, unknown> = {};
  const days = first(params[PARAM.inactive_days_min]);
  if (days !== undefined) raw.inactive_days_min = /^\d+$/.test(days) ? Number(days) : Number.NaN;
  for (const key of ["first_purchase_from", "first_purchase_to"] as const) {
    const v = first(params[PARAM[key]]);
    if (v !== undefined) raw[key] = v;
  }
  for (const key of ["total_min", "total_max"] as const) {
    const v = first(params[PARAM[key]]);
    if (v !== undefined) raw[key] = parseDecimal(v) ?? Number.NaN;
  }
  const tags = first(params[PARAM.tags]);
  if (tags !== undefined) {
    const list = [
      ...new Set(
        tags
          .split(",")
          .map((t) => t.trim().replace(/\s+/g, " ").toLowerCase())
          .filter(Boolean),
      ),
    ];
    if (list.length) raw.tags = list;
  }
  for (const key of [
    "owner",
    "city",
    "origin",
    "consent_channel",
    "consent_status",
    "rfv_label",
  ] as const) {
    const v = first(params[PARAM[key]]);
    if (v !== undefined) raw[key] = v;
  }
  if (first(params[PARAM.include_inactive]) === "1") raw.include_inactive = true;

  const parsed = segmentFiltersSchema.safeParse(raw);
  return parsed.success
    ? { ok: true, filters: parsed.data }
    : { ok: false, error: parsed.error.issues[0]?.message ?? "Confira os filtros." };
}

/** URL (query string, sem "?") com os filtros. */
export function filtersToQuery(filters: SegmentFilters) {
  const qs = new URLSearchParams();
  for (const [key, name] of Object.entries(PARAM) as [keyof SegmentFilters, string][]) {
    const v = filters[key];
    if (v === undefined || v === false) continue;
    if (key === "include_inactive") qs.set(name, "1");
    else if (Array.isArray(v)) qs.set(name, v.join(","));
    else qs.set(name, String(v));
  }
  return qs.toString();
}

export const segmentNameSchema = z
  .string("Informe o nome do segmento.")
  .trim()
  .min(2, "Informe o nome do segmento.")
  .max(60, "Máximo de 60 caracteres.");

/** Quantas linhas a exportação entrega no máximo (o banco corta no mesmo número). */
export const EXPORT_LIMIT = 10_000;
