import type { NextRequest } from "next/server";
import { requireOrg } from "@/lib/auth/dal";
import { CHANNEL_LABELS, type SalesChannel } from "@/lib/catalog/pricing";
import { fetchAll } from "@/lib/export/fetch-all";
import { type ExportColumn, toCsv, toXlsx } from "@/lib/export/table";
import { todayIso } from "@/lib/orders/deadline";
import { STATUS_LABELS } from "@/lib/orders/status";
import { createClient } from "@/lib/supabase/server";
import { parseReportParams, reportOrdersQuery } from "../data";

const MAX_ROWS = 5000;

/** Exporta os pedidos do relatório de vendas (CSV ou Excel), com os filtros da tela. */
export async function GET(request: NextRequest) {
  const { membership } = await requireOrg("relatorios.ver");
  const org = membership.organizationId;
  const search = request.nextUrl.searchParams;
  const format = search.get("formato") === "xlsx" ? "xlsx" : "csv";
  const { period, filters } = parseReportParams(Object.fromEntries(search), todayIso());
  const supabase = await createClient();

  const [{ data, error }, membersRes] = await Promise.all([
    fetchAll(
      (from, to) => reportOrdersQuery(supabase, org, period, filters).range(from, to),
      MAX_ROWS,
    ),
    supabase
      .from("organization_members")
      .select("user_id, profiles(full_name)")
      .eq("organization_id", org),
  ]);
  if (error) return new Response("Não foi possível exportar agora.", { status: 500 });
  const names = new Map(
    (membersRes.data ?? []).map((m) => [m.user_id, m.profiles?.full_name ?? ""]),
  );

  type Row = NonNullable<typeof data>[number];
  const fee = (r: Row) => r.receivables?.fee ?? 0;
  const columns = [
    { header: "Pedido", value: (r: Row) => `#${r.number}` },
    { header: "Confirmado em", value: (r: Row) => r.confirmed_at, type: "date" },
    { header: "Cliente", value: (r: Row) => r.customer_name },
    { header: "Canal", value: (r: Row) => CHANNEL_LABELS[r.channel as SalesChannel] ?? r.channel },
    {
      header: "Colaborador",
      value: (r: Row) =>
        r.channel === "shopee" ? "" : (names.get(r.seller_id ?? r.created_by ?? "") ?? ""),
    },
    { header: "Status", value: (r: Row) => STATUS_LABELS[r.status] ?? r.status },
    { header: "Desconto", value: (r: Row) => r.discount, type: "money" },
    { header: "Bruto", value: (r: Row) => r.total, type: "money" },
    { header: "Taxa", value: (r: Row) => fee(r), type: "money" },
    { header: "Líquido", value: (r: Row) => r.total - fee(r), type: "money" },
  ] as ExportColumn<never>[];

  const fileName = `vendas-${period.from}-a-${period.to}.${format}`;
  const headers = {
    "Content-Disposition": `attachment; filename="${fileName}"`,
    "Cache-Control": "no-store",
  };
  const rows = (data ?? []) as never[];
  if (format === "xlsx") {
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
