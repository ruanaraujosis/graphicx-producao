import { apiDbError, authenticateApi } from "@/lib/api/server";

/** GET /api/v1/estoque — disponível por variação (SKU) e por insumo. */
export async function GET(request: Request) {
  const ctx = await authenticateApi(request, "estoque.ler");
  if (ctx instanceof Response) return ctx;

  const [variants, materials] = await Promise.all([
    ctx.db
      .from("variant_availability")
      .select("variant_id, sku, fulfillment, ready_units, producible_units, available_units")
      .eq("organization_id", ctx.organizationId)
      .order("sku")
      .limit(2000),
    ctx.db
      .from("material_stock")
      .select("material_id, name, unit, on_hand, reserved, available, min_stock, below_min")
      .eq("organization_id", ctx.organizationId)
      .eq("active", true)
      .order("name")
      .limit(2000),
  ]);

  if (variants.error) return apiDbError("estoque/variacoes", variants.error);
  if (materials.error) return apiDbError("estoque/insumos", materials.error);

  return Response.json({
    variacoes: variants.data.map((v) => ({
      id: v.variant_id,
      sku: v.sku,
      modo: v.fulfillment,
      pronto: v.ready_units,
      produzivel: v.producible_units,
      disponivel: v.available_units,
    })),
    insumos: materials.data.map((m) => ({
      id: m.material_id,
      nome: m.name,
      unidade: m.unit,
      saldo: m.on_hand,
      reservado: m.reserved,
      disponivel: m.available,
      minimo: m.min_stock,
      abaixo_do_minimo: m.below_min,
    })),
  });
}
