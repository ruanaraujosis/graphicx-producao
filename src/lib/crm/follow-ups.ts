/** Follow-ups do CRM e modelos de mensagem (regras que valem no navegador e no servidor). */

export const TASK_KINDS = [
  "ligar",
  "whatsapp",
  "email",
  "enviar_proposta",
  "visita",
  "outro",
] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export const TASK_KIND_LABELS: Record<TaskKind, string> = {
  ligar: "Ligar",
  whatsapp: "WhatsApp",
  email: "E-mail",
  enviar_proposta: "Enviar proposta",
  visita: "Visita",
  outro: "Outro",
};

export const TASK_SOURCE_LABELS: Record<string, string> = {
  manual: "Criado pela equipe",
  orcamento_vencendo: "Orçamento vencendo",
  pos_entrega: "Pós-entrega",
  cliente_inativo: "Cliente sem comprar",
  recompra: "Recompra prevista",
};

export const TEMPLATE_CHANNELS = ["whatsapp", "email"] as const;
export type TemplateChannel = (typeof TEMPLATE_CHANNELS)[number];

export const TEMPLATE_CHANNEL_LABELS: Record<TemplateChannel, string> = {
  whatsapp: "WhatsApp",
  email: "E-mail",
};

/** Variáveis aceitas nos modelos (o banco recusa qualquer outra entre chaves). */
export const TEMPLATE_VARS = ["cliente", "contato", "pedido", "validade", "grafica"] as const;
export type TemplateVars = Partial<Record<(typeof TEMPLATE_VARS)[number], string>>;

/** Mesma regra do check do banco: só as variáveis conhecidas entre chaves. */
export function unknownTemplateVar(body: string): string | null {
  for (const m of body.matchAll(/\{([^{}]*)\}?/g)) {
    const closed = m[0].endsWith("}");
    if (!closed || !(TEMPLATE_VARS as readonly string[]).includes(m[1])) return m[0];
  }
  return null;
}

/** Preenche o modelo; variável sem valor vira texto vazio, sem deixar "{...}" na mensagem. */
export function fillTemplate(body: string, vars: TemplateVars): string {
  return body
    .replace(/\{(cliente|contato|pedido|validade|grafica)\}/g, (_, key: keyof TemplateVars) =>
      (vars[key] ?? "").trim(),
    )
    .replace(/[ \t]{2,}/g, " ")
    .replace(/ ([,.!?])/g, "$1")
    .trim();
}

/** Link do WhatsApp com o texto pronto. Número brasileiro sem DDI ganha o 55. */
export function whatsappUrl(phone: string, text: string): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 13) return null;
  const full = digits.length <= 11 ? `55${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
}
