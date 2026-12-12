import "server-only";
import { SALES_CHANNELS, type SalesChannel } from "@/lib/catalog/pricing";
import { addDays } from "@/lib/orders/deadline";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/orders/status";
import { defaultGroup, parsePeriod, type ReportPeriod } from "@/lib/reports/sales";
import type { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Status que entram na receita (orçamento e cancelado ficam fora). */
export const REPORT_STATUSES = ORDER_STATUSES.filter(
  (s) => s !== "orcamento" && s !== "cancelado",
) as OrderStatus[];

export type ReportFilters = {
  channel: SalesChannel | null;
  status: OrderStatus | null;
  seller: string | null;
  customer: string | null;
};

export function parseReportParams(
  raw: Record<string, string | string[] | undefined>,
  today: string,
): { period: ReportPeriod; filters: ReportFilters } {
  const str = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : undefined);
  const canal = str("canal");
  const status = str("status");
  const vendedor = str("vendedor");
  const cliente = str("cliente");
  return {
    period: parsePeriod(raw, today),
    filters: {
      channel:
        canal && (SALES_CHANNELS as readonly string[]).includes(canal)
          ? (canal as SalesChannel)
          : null,
      status:
        status && REPORT_STATUSES.includes(status as OrderStatus) ? (status as OrderStatus) : null,
      seller: vendedor && UUID.test(vendedor) ? vendedor : null,
      customer: cliente && UUID.test(cliente) ? cliente : null,
    },
  };
}

/** Parâmetros da URL que reproduzem o relatório (links, paginação e exportação). */
export function reportParams(period: ReportPeriod, filters: ReportFilters) {
  return {
    periodo: period.preset && period.preset !== "30d" ? period.preset : undefined,
    de: period.preset ? undefined : period.from,
    ate: period.preset ? undefined : period.to,
    agrupar: period.group === defaultGroup(period.days) ? undefined : period.group,
    canal: filters.channel ?? undefined,
    status: filters.status ?? undefined,
    vendedor: filters.seller ?? undefined,
    cliente: filters.customer ?? undefined,
  } satisfies Record<string, string | undefined>;
}

type Client = Awaited<ReturnType<typeof createClient>>;

/** Pedidos do período (detalhamento e exportação), com as mesmas regras do resumo. */
export function reportOrdersQuery(
  supabase: Client,
  org: string,
  period: ReportPeriod,
  filters: ReportFilters,
) {
  let query = supabase
    .from("orders")
    .select(
      "id, number, status, channel, kind, customer_name, seller_id, created_by, total, discount, confirmed_at, receivables(fee)",
      { count: "exact" },
    )
    .eq("organization_id", org)
    .not("confirmed_at", "is", null)
    .not("status", "in", "(orcamento,cancelado)")
    .gte("confirmed_at", `${period.from}T00:00:00-03:00`)
    .lt("confirmed_at", `${addDays(period.to, 1)}T00:00:00-03:00`);
  if (filters.channel) query = query.eq("channel", filters.channel);
  if (filters.status) query = query.eq("status", filters.status);
  if (filters.customer) query = query.eq("customer_id", filters.customer);
  if (filters.seller)
    query = query
      .neq("channel", "shopee")
      .or(`seller_id.eq.${filters.seller},and(seller_id.is.null,created_by.eq.${filters.seller})`);
  // "id" desempata: a exportação busca em páginas e precisa de ordem estável.
  return query.order("confirmed_at", { ascending: false }).order("id");
}
