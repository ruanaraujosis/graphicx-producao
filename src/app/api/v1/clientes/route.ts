import { apiDbError, authenticateApi, pageBody, pageParams } from "@/lib/api/server";

/** GET /api/v1/clientes?busca=maria&pagina=1 — clientes ativos (anonimizados ficam de fora). */
export async function GET(request: Request) {
  const ctx = await authenticateApi(request, "clientes.ler");
  if (ctx instanceof Response) return ctx;
  const url = new URL(request.url);
  const { page, size, from, to } = pageParams(url);

  let query = ctx.db
    .from("customers")
    .select(
      "id, person_type, name, legal_name, document, email, phone, whatsapp, city, state, created_at",
      {
        count: "exact",
      },
    )
    .eq("organization_id", ctx.organizationId)
    .eq("active", true)
    .is("anonymized_at", null)
    .order("name")
    .range(from, to);
  const search = url.searchParams.get("busca")?.trim().slice(0, 80);
  if (search) query = query.ilike("name", `%${search.replace(/[%_\\]/g, "\\$&")}%`);
  const { data, count, error } = await query;
  if (error) return apiDbError("clientes", error);

  return Response.json(
    pageBody(
      data.map((c) => ({
        id: c.id,
        tipo: c.person_type,
        nome: c.name,
        razao_social: c.legal_name,
        documento: c.document,
        email: c.email,
        telefone: c.phone,
        whatsapp: c.whatsapp,
        cidade: c.city,
        uf: c.state,
        criado_em: c.created_at,
      })),
      page,
      size,
      count,
    ),
  );
}
