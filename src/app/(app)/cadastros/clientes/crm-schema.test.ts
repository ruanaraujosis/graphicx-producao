import { describe, expect, it } from "vitest";
import { consentSchema, contactSchema, referralSchema } from "./crm-schema";
import { customerSchema } from "./schema";

const baseCustomer = { person_type: "pf", name: "Carla", origin: "balcao", active: true };

describe("cadastro do cliente: campos do CRM", () => {
  it("etiquetas em texto viram lista limpa, sem repetir", () => {
    const r = customerSchema.parse({ ...baseCustomer, tags: " VIP, agência ,vip,, " });
    expect(r.tags).toEqual(["vip", "agência"]);
  });

  it("aceita a lista já convertida pelo navegador (a action valida de novo)", () => {
    const first = customerSchema.parse({ ...baseCustomer, tags: "vip, revenda" });
    expect(customerSchema.parse({ ...baseCustomer, tags: first.tags }).tags).toEqual([
      "vip",
      "revenda",
    ]);
  });

  it("sem os campos do CRM (cadastro rápido do pedido) não mexe neles", () => {
    const r = customerSchema.parse(baseCustomer);
    expect("tags" in r).toBe(false);
    expect("owner_id" in r).toBe(false);
  });

  it("'Sem responsável' vira nulo; id inválido é recusado", () => {
    expect(customerSchema.parse({ ...baseCustomer, owner_id: "__none" }).owner_id).toBeNull();
    expect(customerSchema.safeParse({ ...baseCustomer, owner_id: "x" }).success).toBe(false);
  });
});

describe("contato do cliente", () => {
  it("exige nome e normaliza o resto", () => {
    expect(contactSchema.safeParse({ name: " " }).success).toBe(false);
    const r = contactSchema.parse({ name: " Rui ", role: "", is_primary: "on" });
    expect(r).toMatchObject({ name: "Rui", role: null, is_primary: true });
  });
});

describe("consentimento", () => {
  it("sim/não do formulário e booleano vindo do navegador", () => {
    const form = consentSchema.parse({
      channel: "whatsapp",
      granted: "nao",
      source: "balcao",
      contact_id: "__none",
    });
    expect(form).toEqual({
      channel: "whatsapp",
      granted: false,
      source: "balcao",
      contact_id: null,
    });
    expect(consentSchema.parse({ ...form, granted: true }).granted).toBe(true);
  });

  it("recusa canal ou origem fora da lista", () => {
    expect(
      consentSchema.safeParse({ channel: "telegram", granted: "sim", source: "balcao" }).success,
    ).toBe(false);
    expect(
      consentSchema.safeParse({ channel: "email", granted: "sim", source: "site" }).success,
    ).toBe(false);
  });
});

describe("indicação", () => {
  it("vazio remove; id inválido é recusado", () => {
    expect(
      referralSchema.parse({ referred_by_customer_id: "" }).referred_by_customer_id,
    ).toBeNull();
    expect(referralSchema.safeParse({ referred_by_customer_id: "abc" }).success).toBe(false);
  });
});
