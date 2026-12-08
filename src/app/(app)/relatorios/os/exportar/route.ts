import type { NextRequest } from "next/server";
import { requireOrg } from "@/lib/auth/dal";
import { CHANNEL_LABELS } from "@/lib/catalog/pricing";
import { type ExportColumn, toCsv, toXlsx } from "@/lib/export/table";
import { todayIso } from "@/lib/orders/deadline";
import { SLA_LABELS, slaTimeText } from "@/lib/orders/sla";
import { loadSlaConfig } from "@/lib/orders/sla-config";
import { STATUS_LABELS } from "@/lib/orders/status";
import { createClient } from "@/lib/supabase/server";
import { type OsRow, loadOsReport, parseOsParams } from "../data";

/** Exporta o relatório de OS (CSV ou Excel), com os filtros da tela. */
export async function GET(request: NextRequest) {
  const { membership } = await requireOrg("relatorios.ver");
  const org = membership.organizationId;
  const search = request.nextUrl.searchParams;
  const format = search.get("formato") === "xlsx" ? "xlsx" : "csv";
  const { period, filters } = parseOsParams(Object.fromEntries(search), todayIso());
  const supabase = await createClient();

  const [config, membersRes] = await Promise.all([
    loadSlaConfig(supabase, org),
    supabase
      .from("organization_members")
      .select("user_id, profiles(full_name)")
      .eq("organization_id", org),
  ]);
  const report = await loadOsReport(supabase, org, period, filters, config);
  if (report.error) return new Response("Não foi possível exportar agora.", { status: 500 });
  const names = new Map(
    (membersRes.data ?? []).map((m) => [m.user_id, m.profiles?.full_name ?? ""]),
  );

  const columns: ExportColumn<OsRow>[] = [
    { header: "OS", value: (r) => `#${r.number}` },
    { header: "Cliente", value: (r) => r.customer_name },
    { header: "Canal", value: (r) => CHANNEL_LABELS[r.channel] ?? r.channel },
    { header: "Etapa", value: (r) => STATUS_LABELS[r.status] ?? r.status },
    {
      header: "Responsável",
      value: (r) => (r.assignee_id ? (names.get(r.assignee_id) ?? "") : ""),
    },
    {
      header: "Colaborador",
      value: (r) =>
        r.channel === "shopee" ? "" : (names.get(r.seller_id ?? r.created_by ?? "") ?? ""),
    },
    { header: "Confirmada em", value: (r) => r.confirmed_at, type: "date" },
    { header: "Prazo", value: (r) => r.sla.deadline?.toISOString() ?? null, type: "date" },
    { header: "Concluída em", value: (r) => r.finished_at, type: "date" },
    { header: "Situação do prazo", value: (r) => SLA_LABELS[r.sla.state] },
    { header: "SLA (%)", value: (r) => r.sla.percent, type: "number" },
    { header: "Tempo", value: (r) => slaTimeText(r.sla) },
    { header: "Total", value: (r) => r.total, type: "money" },
  ];

  const fileName = `os-${period.from}-a-${period.to}.${format}`;
  const headers = {
    "Content-Disposition": `attachment; filename="${fileName}"`,
    "Cache-Control": "no-store",
  };
  if (format === "xlsx") {
    const buffer = await toXlsx(columns, report.rows);
    return new Response(new Uint8Array(buffer), {
      headers: {
        ...headers,
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      },
    });
  }
  return new Response(toCsv(columns, report.rows), {
    headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
  });
}
