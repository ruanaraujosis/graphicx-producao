import { apiDbError, authenticateApi, apiError, UUID_RE } from "@/lib/api/server";
import { ORDER_FIELDS, orderJson } from "../shape";

/** GET /api/v1/pedidos/{id ou número} — pedido com itens. */
export async function GET(request: Request, { params }: RouteContext<"/api/v1/pedidos/[id]">) {
  const ctx = await authenticateApi(request, "pedidos.ler");
  if (ctx instanceof Response) return ctx;
  const { id } = await params;

  let query = ctx.db.from("orders").select(ORDER_FIELDS).eq("organization_id", ctx.organizationId);
  if (UUID_RE.test(id)) query = query.eq("id", id);
  else if (/^\d{1,9}$/.test(id)) query = query.eq("number", Number(id));
  else return apiError(400, "parametro", "Use o id (uuid) ou o número do pedido.");
  const { data: order, error: orderError } = await query.maybeSingle();
  if (orderError) return apiDbError("pedido", orderError);
  if (!order) return apiError(404, "nao_encontrado", "Pedido não encontrado.");

  const { data: items, error: itemsError } = await ctx.db
    .from("order_items")
    .select(
      "description, quantity, unit_price, width_cm, height_cm, finishing, product_variants(sku)",
    )
    .eq("order_id", order.id)
    .eq("organization_id", ctx.organizationId)
    .order("position");
  if (itemsError) return apiDbError("pedido/itens", itemsError);

  return Response.json({
    ...orderJson(order),
    itens: items.map((i) => ({
      sku: i.product_variants?.sku ?? null,
      descricao: i.description,
      quantidade: i.quantity,
      preco_unitario: i.unit_price,
      largura_cm: i.width_cm,
      altura_cm: i.height_cm,
      acabamento: i.finishing,
    })),
  });
}
