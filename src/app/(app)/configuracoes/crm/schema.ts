import { z } from "zod";
import { TEMPLATE_CHANNELS, unknownTemplateVar } from "@/lib/crm/follow-ups";
import { requiredText } from "@/lib/form-schemas";

const days = (min: number, max: number) =>
  z.coerce
    .number({ error: `Use de ${min} a ${max} dias.` })
    .int(`Use de ${min} a ${max} dias.`)
    .min(min, `Use de ${min} a ${max} dias.`)
    .max(max, `Use de ${min} a ${max} dias.`);

export const crmSettingsSchema = z.object({
  quote_expiring_enabled: z.boolean(),
  quote_expiring_days: days(1, 30),
  post_delivery_enabled: z.boolean(),
  post_delivery_days: days(1, 90),
  inactive_enabled: z.boolean(),
  inactive_days: days(30, 730),
  repurchase_enabled: z.boolean(),
  repurchase_days: days(1, 60),
});
export type CrmSettingsValues = z.infer<typeof crmSettingsSchema>;

export const CRM_DEFAULTS: CrmSettingsValues = {
  quote_expiring_enabled: true,
  quote_expiring_days: 3,
  post_delivery_enabled: true,
  post_delivery_days: 7,
  inactive_enabled: true,
  inactive_days: 90,
  repurchase_enabled: true,
  repurchase_days: 14,
};

export const templateSchema = z.object({
  name: requiredText("o nome", 2, 60),
  channel: z.enum(TEMPLATE_CHANNELS),
  body: requiredText("a mensagem", 1, 1000).refine((b) => unknownTemplateVar(b) === null, {
    message: "Use só as variáveis {cliente}, {contato}, {pedido}, {validade} e {grafica}.",
  }),
});
