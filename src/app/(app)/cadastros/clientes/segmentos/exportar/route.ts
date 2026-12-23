import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { CONSENT_CHANNELS, CONSENT_CHANNEL_LABELS, filtersFromParams } from "@/lib/crm/segments";
import { dbErrorMessage } from "@/lib/crud";
import { type ExportColumn, toCsv, toXlsx } from "@/lib/export/table";
import { todayIso } from "@/lib/orders/deadline";
import { createClient } from "@/lib/supabase/server";

const bodySchema = z.object({
  filtros: z.string().max(2000),
  canal: z.enum(CONSENT_CHANNELS),
  formato: z.enum(["csv", "xlsx"]).default("csv"),
  // Caixa marcada manda "1"; desmarcada não manda nada (aí exporta todos).
  so_aceitou: z.literal("1").optional(),
  segmento: z
    .uuid()
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

/** Linha que o banco devolve (um jsonb só, para não ser cortado pelo limite de linhas da API). */
const rowSchema = z.object({
  name: z.string(),
  contact: z.string(),
  city: z.string().nullable(),
  state: z.string().nullable(),
  tags: z.array(z.string()),
  orders_count: z.number(),
  last_purchase_at: z.string().nullable(),
  total_bought: z.number().nullable(),
  consented: z.boolean().nullable(),
});
type Row = z.infer<typeof rowSchema>;

/** Mesmo site: compara com o host público (atrás da Vercel, o x-forwarded-host). */
function sameOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") return false;
  try {
    const url = new URL(origin);
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    const proto =
      request.headers.get("x-forwarded-proto") ?? request.nextUrl.protocol.replace(":", "");
    return url.host === host && url.protocol === `${proto.split(",")[0].trim()}:`;
  } catch {
    return false;
  }
}

/**
 * Exporta a lista de um segmento (POST do formulário da tela). Cada exportação fica na
 * auditoria, por isso não aceita GET (um link de outro site não dispara uma exportação).
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new Response("Pedido recusado.", { status: 403 });
  const { membership } = await requireOrg("crm.gerenciar");

  const form = await request.formData();
  const body = bodySchema.safeParse(Object.fromEntries(form));
  if (!body.success) return new Response("Confira as opções da exportação.", { status: 400 });
  const filters = filtersFromParams(Object.fromEntries(new URLSearchParams(body.data.filtros)));
  if (!filters.ok) return new Response(filters.error, { status: 400 });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("segment_export", {
    p_org: membership.organizationId,
    p_filters: filters.filters,
    p_channel: body.data.canal,
    p_only_consented: body.data.so_aceitou === "1",
    p_segment: body.data.segmento,
  });
  if (error) {
    const status =
      error.code === "42501"
        ? 403
        : error.code === "22023"
          ? 400
          : error.code === "P0001"
            ? 429
            : 500;
    return new Response(dbErrorMessage(error, { fallback: "Não foi possível exportar agora." }), {
      status,
    });
  }
  const parsedRows = z.array(rowSchema).safeParse(data);
  if (!parsedRows.success) return new Response("Não foi possível exportar agora.", { status: 500 });

  const channel = CONSENT_CHANNEL_LABELS[body.data.canal];
  const columns = [
    { header: "Cliente", value: (r: Row) => r.name },
    // Só o contato do canal da campanha (minimização da LGPD).
    { header: channel, value: (r: Row) => r.contact },
    { header: "Cidade", value: (r: Row) => r.city },
    { header: "UF", value: (r: Row) => r.state },
    { header: "Etiquetas", value: (r: Row) => r.tags.join(", ") },
    { header: "Pedidos", value: (r: Row) => r.orders_count, type: "number" },
    { header: "Última compra", value: (r: Row) => r.last_purchase_at, type: "date" },
    // O banco já esconde o valor de quem não vê o financeiro; a coluna some junto.
    ...(can(membership.permissions, "financeiro.ver")
      ? [{ header: "Total comprado", value: (r: Row) => r.total_bought, type: "money" }]
      : []),
    {
      header: `Ofertas por ${channel}`,
      value: (r: Row) =>
        r.consented === true ? "Aceitou" : r.consented === false ? "Recusou" : "Sem registro",
    },
  ] as ExportColumn<never>[];

  const rows = parsedRows.data as never[];
  const fileName = `segmento-${todayIso()}.${body.data.formato}`;
  const headers = {
    "Content-Disposition": `attachment; filename="${fileName}"`,
    "Cache-Control": "no-store",
  };
  if (body.data.formato === "xlsx") {
    const buffer = await toXlsx(columns, rows);
    return new Response(new Uint8Array(buffer), {
      headers: {
        ...headers,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    });
  }
  return new Response(toCsv(columns, rows), {
    headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
  });
}
