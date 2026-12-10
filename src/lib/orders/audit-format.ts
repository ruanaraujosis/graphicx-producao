/** Alterações campo a campo da OS (audit_log) em linguagem de gente. */
import { CHANNEL_LABELS, type SalesChannel } from "@/lib/catalog/pricing";
import { formatCurrency, formatDate } from "@/lib/format";
import { STATUS_LABELS, STOCK_STATE_LABELS, type OrderStatus } from "./status";

export type AuditRow = {
  id: number;
  table_name: string;
  action: string;
  changed_fields: string[] | null;
  old_data: unknown;
  new_data: unknown;
  actor_id: string | null;
  created_at: string;
};

export type AuditChange = { field: string; before: string; after: string };
export type AuditEntry = {
  id: number;
  at: string;
  actorId: string | null;
  title: string;
  changes: AuditChange[];
};

type Kind = "text" | "money" | "date" | "bool" | "status" | "channel" | "person" | "stock" | "ref";

const ORDER_FIELDS: Record<string, [string, Kind]> = {
  status: ["Etapa", "status"],
  assignee_id: ["Responsável", "person"],
  customer_name: ["Cliente", "text"],
  customer_id: ["Cadastro do cliente", "ref"],
  customer_phone: ["Telefone", "text"],
  channel: ["Canal", "channel"],
  due_date: ["Data de entrega", "date"],
  needs_art: ["Precisa de arte", "bool"],
  seller_id: ["Vendedor", "person"],
  payment_method_id: ["Forma de pagamento", "ref"],
  subtotal: ["Subtotal", "money"],
  discount: ["Desconto", "money"],
  shipping: ["Frete", "money"],
  total: ["Total", "money"],
  notes: ["Observações", "text"],
  tracking_code: ["Rastreio", "text"],
  cancel_reason: ["Motivo do cancelamento", "text"],
};

const ITEM_FIELDS: Record<string, [string, Kind]> = {
  description: ["Descrição", "text"],
  quantity: ["Quantidade", "text"],
  unit_price: ["Preço unitário", "money"],
  width_cm: ["Largura (cm)", "text"],
  height_cm: ["Altura (cm)", "text"],
  finishing: ["Acabamento", "text"],
  stock_state: ["Estoque", "stock"],
};

function show(value: unknown, kind: Kind, names: Map<string, string>): string {
  if (value === null || value === undefined || value === "") return "—";
  switch (kind) {
    case "money":
      return formatCurrency(Number(value));
    case "date":
      return formatDate(`${String(value).slice(0, 10)}T12:00:00-03:00`);
    case "bool":
      return value ? "Sim" : "Não";
    case "status":
      return STATUS_LABELS[value as OrderStatus] ?? String(value);
    case "channel":
      return CHANNEL_LABELS[value as SalesChannel] ?? String(value);
    case "stock":
      return STOCK_STATE_LABELS[value as keyof typeof STOCK_STATE_LABELS] ?? String(value);
    case "person":
      return names.get(String(value)) ?? "Outra pessoa";
    case "ref":
      return "definido";
    default:
      return typeof value === "number" ? value.toLocaleString("pt-BR") : String(value);
  }
}

const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

export function formatAudit(rows: AuditRow[], names: Map<string, string>): AuditEntry[] {
  const out: AuditEntry[] = [];
  for (const r of rows) {
    const before = obj(r.old_data);
    const after = obj(r.new_data);
    const isItem = r.table_name === "order_items";
    const fields = isItem ? ITEM_FIELDS : ORDER_FIELDS;
    const item = `“${String(after.description ?? before.description ?? "item")}”`;

    if (r.action === "INSERT") {
      out.push({
        id: r.id,
        at: r.created_at,
        actorId: r.actor_id,
        title: isItem ? `Incluiu o item ${item}` : "Criou a OS",
        changes: [],
      });
      continue;
    }
    if (r.action === "DELETE") {
      out.push({
        id: r.id,
        at: r.created_at,
        actorId: r.actor_id,
        title: isItem ? `Removeu o item ${item}` : "Apagou a OS",
        changes: [],
      });
      continue;
    }
    const changes = (r.changed_fields ?? [])
      .filter((f) => f in fields)
      .map((f) => {
        const [label, kind] = fields[f];
        return {
          field: label,
          before: show(before[f], kind, names),
          after: show(after[f], kind, names),
        };
      })
      .filter((c) => c.before !== c.after);
    if (!changes.length) continue;
    out.push({
      id: r.id,
      at: r.created_at,
      actorId: r.actor_id,
      title: isItem ? `Alterou o item ${item}` : "Alterou a OS",
      changes,
    });
  }
  return out;
}

/** Pessoas citadas nas alterações (responsável, vendedor), para buscar os nomes. */
export function auditPeople(rows: AuditRow[]) {
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.actor_id) ids.add(r.actor_id);
    for (const d of [obj(r.old_data), obj(r.new_data)])
      for (const k of ["assignee_id", "seller_id"])
        if (typeof d[k] === "string") ids.add(d[k] as string);
  }
  return [...ids];
}
