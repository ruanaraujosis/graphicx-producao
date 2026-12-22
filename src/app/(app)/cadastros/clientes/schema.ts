import { z } from "zod";
import { SALES_CHANNELS } from "@/lib/catalog/pricing";
import { parseTags } from "@/lib/files/rules";
import {
  bool,
  decimal,
  integer,
  optionalCep,
  optionalDocument,
  optionalEmail,
  optionalPhone,
  optionalText,
  optionalUuid,
  optionalUf,
  requiredText,
} from "@/lib/form-schemas";

export const customerSchema = z
  .object({
    person_type: z.enum(["pf", "pj"]),
    name: requiredText("o nome"),
    legal_name: optionalText(200),
    document: optionalDocument,
    email: optionalEmail,
    phone: optionalPhone,
    whatsapp: optionalPhone,
    origin: z.enum(SALES_CHANNELS),
    cep: optionalCep,
    street: optionalText(160),
    number: optionalText(20),
    complement: optionalText(80),
    district: optionalText(80),
    city: optionalText(80),
    state: optionalUf,
    notes: optionalText(2000),
    active: bool,
    // CRM: só vêm do formulário de Cadastros; ausentes, o banco mantém o que já tinha.
    // Texto (formulário) ou lista (já validada no navegador): o resultado é sempre a lista.
    tags: z
      .union([z.string().max(400), z.array(z.string().max(60)).max(20)])
      .transform((v) => parseTags(v))
      .optional(),
    owner_id: optionalUuid.optional(),
    // Condições comerciais: preenchem o pedido e a venda (o desconto não dispensa a liberação).
    default_payment_terms_days: integer({ label: "Prazo para pagar", min: 0, max: 180 }).optional(),
    default_discount_pct: decimal({ label: "Desconto padrão", min: 0, max: 100 }).optional(),
  })
  .refine(
    (v) =>
      !v.document || (v.person_type === "pf" ? v.document.length === 11 : v.document.length === 14),
    { path: ["document"], message: "Pessoa física usa CPF; pessoa jurídica usa CNPJ." },
  );

type CrmKeys = "tags" | "owner_id" | "default_payment_terms_days" | "default_discount_pct";

/** Tira etiquetas, responsável e condições comerciais (campos do CRM) de quem não pode mexer neles. */
export function withoutCrmFields<T extends Partial<Record<CrmKeys, unknown>>>(
  values: T,
): Omit<T, CrmKeys> {
  const out = { ...values };
  delete out.tags;
  delete out.owner_id;
  delete out.default_payment_terms_days;
  delete out.default_discount_pct;
  return out;
}
