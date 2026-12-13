import { apiDbError, authenticateApi, pageBody, pageParams } from "@/lib/api/server";

/** GET /api/v1/produtos?canal=balcao — produtos ativos com variações e preço no canal. */
export async function GET(request: Request) {
  const ctx = await authenticateApi(request, "produtos.ler");
  if (ctx instanceof Response) return ctx;
  const url = new URL(request.url);
  const { page, size, from, to } = pageParams(url);
  const channel = url.searchParams.get("canal") === "whatsapp" ? "whatsapp" : "balcao";

  const { data, count, error } = await ctx.db
    .from("products")
    .select(
      "id, name, description, fulfillment, production_days, measure_unit, product_variants(id, sku, name, active)",
      {
        count: "exact",
      },
    )
    .eq("organization_id", ctx.organizationId)
    .eq("active", true)
    .order("name")
    .range(from, to);
  if (error) return apiDbError("produtos", error);

  const variantIds = data.flatMap((p) =>
    p.product_variants.filter((v) => v.active).map((v) => v.id),
  );
  const prices = new Map<string, number>();
  const priceErrors = await Promise.all(
    variantIds.map(async (id) => {
      const { data: price, error: priceError } = await ctx.db.rpc("variant_price", {
        p_variant: id,
        p_channel: channel,
      });
      if (priceError) return priceError;
      if (typeof price === "number") prices.set(id, price);
      return null;
    }),
  );
  const failedPrice = priceErrors.find((e) => e !== null);
  if (failedPrice) return apiDbError("produtos/preco", failedPrice);

  return Response.json(
    pageBody(
      data.map((p) => ({
        id: p.id,
        nome: p.name,
        descricao: p.description,
        modo: p.fulfillment,
        dias_producao: p.production_days,
        unidade: p.measure_unit,
        variacoes: p.product_variants
          .filter((v) => v.active)
          .map((v) => ({ id: v.id, sku: v.sku, nome: v.name, preco: prices.get(v.id) ?? null })),
      })),
      page,
      size,
      count,
    ),
  );
}
