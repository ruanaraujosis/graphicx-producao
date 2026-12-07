import { describe, expect, it } from "vitest";
import { formatAudit } from "./audit-format";

const base = { actor_id: "u1", created_at: "2026-12-07T12:00:00Z" };

describe("alterações da OS", () => {
  it("mostra antes e depois só dos campos que interessam", () => {
    const [e] = formatAudit(
      [
        {
          ...base,
          id: 1,
          table_name: "orders",
          action: "UPDATE",
          changed_fields: ["assignee_id", "discount", "updated_at", "sla_due_at"],
          old_data: { assignee_id: null, discount: 0 },
          new_data: { assignee_id: "u2", discount: 10 },
        },
      ],
      new Map([["u2", "Bia"]]),
    );
    expect(e?.title).toBe("Alterou a OS");
    expect(
      e?.changes.map((c) => `${c.field}: ${c.before} → ${c.after}`.replace(/\s/g, " ")),
    ).toEqual([
      "Responsável: — → Bia",
      "Desconto: R$ 0,00 → R$ 10,00",
    ]);
  });

  it("descreve itens incluídos e ignora mudanças só técnicas", () => {
    const out = formatAudit(
      [
        {
          ...base,
          id: 2,
          table_name: "order_items",
          action: "INSERT",
          changed_fields: null,
          old_data: null,
          new_data: { description: "Banner 1x1" },
        },
        {
          ...base,
          id: 3,
          table_name: "orders",
          action: "UPDATE",
          changed_fields: ["sla_paused_seconds"],
          old_data: {},
          new_data: {},
        },
      ],
      new Map(),
    );
    expect(out.map((e) => e.title)).toEqual(["Incluiu o item “Banner 1x1”"]);
  });
});
