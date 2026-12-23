import { z } from "zod";
import { TASK_KINDS } from "@/lib/crm/follow-ups";
import {
  bool,
  optionalEmail,
  optionalPhone,
  optionalText,
  optionalUuid,
  requiredText,
} from "@/lib/form-schemas";

export const contactSchema = z.object({
  name: requiredText("o nome", 2, 120),
  role: optionalText(60),
  email: optionalEmail,
  phone: optionalPhone,
  whatsapp: optionalPhone,
  is_primary: bool,
  notes: optionalText(500),
});

export const CONSENT_CHANNELS = ["whatsapp", "email", "sms"] as const;
export type ConsentChannel = (typeof CONSENT_CHANNELS)[number];

export const CONSENT_CHANNEL_LABELS: Record<ConsentChannel, string> = {
  whatsapp: "WhatsApp",
  email: "E-mail",
  sms: "SMS",
};

export const CONSENT_SOURCES = ["balcao", "formulario", "whatsapp", "importacao", "outro"] as const;
export type ConsentSource = (typeof CONSENT_SOURCES)[number];

export const CONSENT_SOURCE_LABELS: Record<ConsentSource, string> = {
  balcao: "No balcão",
  formulario: "Formulário",
  whatsapp: "Pelo WhatsApp",
  importacao: "Importação",
  outro: "Outro",
};

export const consentSchema = z.object({
  channel: z.enum(CONSENT_CHANNELS),
  // "sim"/"não" no formulário; já convertido quando chega do navegador ao servidor.
  granted: z
    .union([z.enum(["sim", "nao"]), z.boolean()])
    .transform((v) => v === true || v === "sim"),
  source: z.enum(CONSENT_SOURCES),
  contact_id: optionalUuid,
});

export const referralSchema = z.object({ referred_by_customer_id: optionalUuid });

export const noteSchema = z.object({
  body: requiredText("a anotação", 1, 2000),
  contact_id: optionalUuid,
});

/** Itens por página da linha do tempo da ficha. */
export const TIMELINE_PAGE = 20;

/** "Eu" e "fila da equipe" no campo de responsável do follow-up. */
export const ASSIGN_ME = "__me";
export const ASSIGN_QUEUE = "__queue";

export const taskSchema = z.object({
  kind: z.enum(TASK_KINDS),
  title: requiredText("o que fazer", 2, 160),
  notes: optionalText(1000),
  due_date: z.iso.date({ error: "Informe o dia." }),
  assigned: z.union([z.literal(ASSIGN_ME), z.literal(ASSIGN_QUEUE), z.uuid()]),
  contact_id: optionalUuid,
});

/** Dia do follow-up às 9h de São Paulo (sem horário de verão desde 2019). */
export function dueAtOf(date: string) {
  return `${date}T09:00:00-03:00`;
}
