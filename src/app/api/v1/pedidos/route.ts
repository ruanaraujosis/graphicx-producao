import { apiDbError, authenticateApi, apiError, pageBody, pageParams } from "@/lib/api/server";
import { createOrderSchema } from "@/lib/api/rules";
import { ORDER_FIELDS, orderJson } from "./shape";

/** GET /api/v1/pedidos?status=novo&desde=2026-12-01&pagina=1 */
export async function GET(request: Request) {
  const ctx = await authenticateApi(request, "pedidos.ler");
  if (ctx instanceof Response) return ctx;
  const url = new URL(request.url);
  const { page, size, from, to } = pageParams(url);

  let query = ctx.db
    .from("orders")
    .select(ORDER_FIELDS, { count: "exact" })
    .eq("organization_id", ctx.organizationId)
    .order("created_at", { ascending: false })
    .range(from, to);
  const status = url.searchParams.get("status");
  if (status) query = query.eq("status", status as never);
  const since = url.searchParams.get("desde");
  if (since) {
    if (Number.isNaN(Date.parse(since))) return apiError(400, "parametro", "Use desde=AAAA-MM-DD.");
    query = query.gte("created_at", since);
  }
  const { data, count, error } = await query;
  if (error) {
    // 22P02: valor de status fora da lista (erro de quem chama); o resto é falha nossa.
    if (error.code === "22P02") return apiError(400, "consulta", "Filtro inválido.");
    return apiDbError("pedidos", error);
  }
  return Response.json(pageBody(data.map(orderJson), page, size, count));
}

/**
 * POST /api/v1/pedidos — cria pedido com o preço do cadastro.
 * Cabeçalho opcional Idempotency-Key: repetir a chamada devolve o mesmo pedido.
 */
export async function POST(request: Request) {
  const ctx = await authenticateApi(request, "pedidos.criar");
  if (ctx instanceof Response) return ctx;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "json", "Corpo JSON inválido.");
  }
  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return apiError(422, "validacao", `${issue.path.join(".") || "corpo"}: ${issue.message}`);
  }
  const idempotency = request.headers.get("idempotency-key")?.trim() || null;
  if (idempotency && idempotency.length > 100) {
    return apiError(400, "idempotencia", "Idempotency-Key com no máximo 100 caracteres.");
  }

  const { itens, ...fields } = parsed.data;
  const { data: id, error } = await ctx.db.rpc("api_create_order", {
    p_org: ctx.organizationId,
    p_fields: fields,
    p_items: itens,
    p_idempotency_key: idempotency ?? undefined,
  });
  // Falha do banco (não de validação): 500, para o integrador tentar de novo.
  if (error && !["22023", "P0002"].includes(error.code ?? "") && !error.code?.startsWith("23"))
    return apiDbError("pedidos/criar", error);
  if (error || !id) {
    // Erros 22023 trazem mensagem pensada para quem integra (SKU, quantidade...).
    const message = error?.code === "22023" ? error.message : "Não foi possível criar o pedido.";
    return apiError(422, "pedido", message);
  }
  const { data: order, error: readError } = await ctx.db
    .from("orders")
    .select(ORDER_FIELDS)
    .eq("id", id)
    .eq("organization_id", ctx.organizationId)
    .single();
  // O pedido já foi criado: se a releitura falhar, devolve só o id (e registra).
  if (readError) {
    console.error("[api/v1] pedidos: releitura após criar falhou", readError.code ?? "");
  }
  return Response.json(order ? orderJson(order) : { id }, { status: 201 });
}
