import { describe, expect, it } from "vitest";
import { crmSettingsSchema, CRM_DEFAULTS, templateSchema } from "./schema";

describe("regras do CRM", () => {
  it("aceita os padrões", () => {
    expect(crmSettingsSchema.parse(CRM_DEFAULTS)).toEqual(CRM_DEFAULTS);
  });

  it("respeita os limites de cada regra", () => {
    expect(crmSettingsSchema.safeParse({ ...CRM_DEFAULTS, quote_expiring_days: 31 }).success).toBe(
      false,
    );
    expect(crmSettingsSchema.safeParse({ ...CRM_DEFAULTS, inactive_days: 29 }).success).toBe(false);
  });
});

describe("modelo de mensagem", () => {
  it("aceita as variáveis conhecidas", () => {
    expect(
      templateSchema.safeParse({ name: "Oi", channel: "whatsapp", body: "Olá, {contato}!" })
        .success,
    ).toBe(true);
  });

  it("recusa variável desconhecida", () => {
    expect(
      templateSchema.safeParse({ name: "Oi", channel: "whatsapp", body: "Olá, {nome}!" }).success,
    ).toBe(false);
  });
});
