import { describe, expect, it } from "vitest";
import {
  ASSIGN_ME,
  consentSchema,
  contactSchema,
  dueAtOf,
  noteSchema,
  referralSchema,
  taskSchema,
} from "./crm-schema";
import { customerSchema, withoutCrmFields } from "./schema";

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

  it("condições comerciais: prazo inteiro até 180 dias e desconto até 100%", () => {
    const r = customerSchema.parse({
      ...baseCustomer,
      default_payment_terms_days: "30",
      default_discount_pct: "7,5",
    });
    expect(r.default_payment_terms_days).toBe(30);
    expect(r.default_discount_pct).toBe(7.5);
    expect(
      customerSchema.safeParse({ ...baseCustomer, default_payment_terms_days: "181" }).success,
    ).toBe(false);
    expect(
      customerSchema.safeParse({ ...baseCustomer, default_payment_terms_days: "2,5" }).success,
    ).toBe(false);
    expect(customerSchema.safeParse({ ...baseCustomer, default_discount_pct: "101" }).success).toBe(
      false,
    );
  });

  it("sem as condições comerciais no formulário, não mexe nelas", () => {
    const r = customerSchema.parse(baseCustomer);
    expect("default_payment_terms_days" in r).toBe(false);
    expect("default_discount_pct" in r).toBe(false);
  });

  it("quem não gerencia o CRM não envia etiquetas, responsável nem condições", () => {
    const out = withoutCrmFields({
      name: "Carla",
      tags: ["vip"],
      owner_id: null,
      default_payment_terms_days: 30,
      default_discount_pct: 5,
    });
    expect(out).toEqual({ name: "Carla" });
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

describe("anotação do cliente", () => {
  it("tira os espaços das pontas e aceita sem contato", () => {
    const r = noteSchema.parse({ body: "  ligar à tarde  ", contact_id: "__none" });
    expect(r).toEqual({ body: "ligar à tarde", contact_id: null });
  });

  it("recusa anotação em branco", () => {
    expect(noteSchema.safeParse({ body: "   " }).success).toBe(false);
  });

  it("vai até 2000 caracteres", () => {
    expect(noteSchema.safeParse({ body: "a".repeat(2000) }).success).toBe(true);
    expect(noteSchema.safeParse({ body: "a".repeat(2001) }).success).toBe(false);
  });

  it("contato precisa ser um id válido", () => {
    expect(noteSchema.safeParse({ body: "oi", contact_id: "x" }).success).toBe(false);
  });
});

describe("follow-up", () => {
  const base = {
    kind: "ligar",
    title: "Ligar para fechar",
    due_date: "2026-12-23",
    assigned: ASSIGN_ME,
  };

  it('aceita o follow-up com o responsável "eu" e sem contato', () => {
    const r = taskSchema.parse({ ...base, contact_id: "__none", notes: "" });
    expect(r).toMatchObject({ kind: "ligar", assigned: ASSIGN_ME, contact_id: null, notes: null });
  });

  it("recusa tipo, dia e responsável inválidos", () => {
    expect(taskSchema.safeParse({ ...base, kind: "fax" }).success).toBe(false);
    expect(taskSchema.safeParse({ ...base, due_date: "23/12/2026" }).success).toBe(false);
    expect(taskSchema.safeParse({ ...base, assigned: "fulano" }).success).toBe(false);
  });

  it("o dia vira 9h de São Paulo", () => {
    expect(new Date(dueAtOf("2026-12-23")).toISOString()).toBe("2026-12-23T12:00:00.000Z");
  });
});
