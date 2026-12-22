import { z } from "zod";
import { SALES_CHANNELS } from "@/lib/catalog/pricing";
import { parseTags } from "@/lib/files/rules";
import {
  bool,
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
  })
  .refine(
    (v) =>
      !v.document || (v.person_type === "pf" ? v.document.length === 11 : v.document.length === 14),
    { path: ["document"], message: "Pessoa física usa CPF; pessoa jurídica usa CNPJ." },
  );

/** Tira etiquetas e responsável (campos do CRM) de quem não pode mexer neles. */
export function withoutCrmFields<T extends { tags?: unknown; owner_id?: unknown }>(
  values: T,
): Omit<T, "tags" | "owner_id"> {
  const out = { ...values };
  delete out.tags;
  delete out.owner_id;
  return out;
}
