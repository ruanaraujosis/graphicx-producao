/** Campos públicos do pedido na API v1 (sem custos, taxas nem dados internos). */
export const ORDER_FIELDS =
  "id, number, status, channel, customer_id, customer_name, needs_art, due_date, subtotal, discount, shipping, total, tracking_code, notes, created_at, status_changed_at, shipped_at, delivered_at" as const;

type OrderRow = {
  id: string;
  number: number;
  status: string;
  channel: string;
  customer_id: string | null;
  customer_name: string;
  needs_art: boolean;
  due_date: string | null;
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  tracking_code: string | null;
  notes: string | null;
  created_at: string;
  status_changed_at: string;
  shipped_at: string | null;
  delivered_at: string | null;
};

export function orderJson(o: OrderRow) {
  return {
    id: o.id,
    numero: o.number,
    status: o.status,
    canal: o.channel,
    cliente: { id: o.customer_id, nome: o.customer_name },
    precisa_arte: o.needs_art,
    entrega: o.due_date,
    subtotal: o.subtotal,
    desconto: o.discount,
    frete: o.shipping,
    total: o.total,
    rastreio: o.tracking_code,
    observacoes: o.notes,
    criado_em: o.created_at,
    etapa_desde: o.status_changed_at,
    enviado_em: o.shipped_at,
    entregue_em: o.delivered_at,
  };
}
