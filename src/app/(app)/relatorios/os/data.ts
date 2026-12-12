import "server-only";
import { SALES_CHANNELS, type SalesChannel } from "@/lib/catalog/pricing";
import { fetchAll } from "@/lib/export/fetch-all";
import { ilikeTerm } from "@/lib/list-params";
import { addDays } from "@/lib/orders/deadline";
import {
  SLA_ORDER_COLUMNS,
  slaInputOf,
  slaOfOrder,
  type Sla,
  type SlaConfig,
  type SlaState,
} from "@/lib/orders/sla";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/orders/status";
import { parsePeriod, type ReportPeriod } from "@/lib/reports/sales";
import type { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Até quantas OS o relatório lê de uma vez (o filtro de SLA é calculado depois). */
export const MAX_OS_ROWS = 3000;

export const OS_STATUSES = ORDER_STATUSES.filter(
  (s) => s !== "orcamento" && s !== "vendido",
) as OrderStatus[];

/** Situações do SLA que aparecem como filtro, na ordem de gravidade. */
export const SLA_FILTERS = [
  "atrasado",
  "critico",
  "atencao",
  "no_prazo",
  "pausado",
  "sem_prazo",
  "concluido",
  "concluido_atrasado",
] as const satisfies readonly SlaState[];

export type OsFilters = {
  status: OrderStatus | null;
  channel: SalesChannel | null;
  /** id da pessoa ou "nenhum" (sem responsável). */
  assignee: string | null;
  sla: SlaState | null;
  q: string | null;
};

export function parseOsParams(
  raw: Record<string, string | string[] | undefined>,
  today: string,
): { period: ReportPeriod; filters: OsFilters } {
  const str = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string).trim() : "");
  const status = str("status");
  const canal = str("canal");
  const resp = str("responsavel");
  const sla = str("sla");
  const q = str("q").slice(0, 80);
  return {
    period: parsePeriod(raw, today),
    filters: {
      status: OS_STATUSES.includes(status as OrderStatus) ? (status as OrderStatus) : null,
      channel: (SALES_CHANNELS as readonly string[]).includes(canal)
        ? (canal as SalesChannel)
        : null,
      assignee: resp === "nenhum" || UUID.test(resp) ? resp : null,
      sla: (SLA_FILTERS as readonly string[]).includes(sla) ? (sla as SlaState) : null,
      q: q || null,
    },
  };
}

/** Parâmetros da URL que reproduzem o relatório (links, paginação e exportação). */
export function osParams(period: ReportPeriod, filters: OsFilters) {
  return {
    periodo: period.preset && period.preset !== "30d" ? period.preset : undefined,
    de: period.preset ? undefined : period.from,
    ate: period.preset ? undefined : period.to,
    status: filters.status ?? undefined,
    canal: filters.channel ?? undefined,
    responsavel: filters.assignee ?? undefined,
    sla: filters.sla ?? undefined,
    q: filters.q ?? undefined,
  } satisfies Record<string, string | undefined>;
}

type Client = Awaited<ReturnType<typeof createClient>>;

export type OsRow = {
  id: string;
  number: number;
  status: OrderStatus;
  channel: SalesChannel;
  customer_name: string;
  assignee_id: string | null;
  seller_id: string | null;
  created_by: string | null;
  total: number;
  sla: Sla;
  slaInput: ReturnType<typeof slaInputOf>;
  confirmed_at: string | null;
  finished_at: string | null;
};

/**
 * OS de produção confirmadas no período, com o SLA de cada uma (regra da gráfica).
 * Os filtros de banco vêm primeiro; a situação do SLA é filtrada depois do cálculo.
 */
export async function loadOsReport(
  supabase: Client,
  org: string,
  period: ReportPeriod,
  filters: OsFilters,
  config: SlaConfig,
) {
  const build = () => {
    let query = supabase
      .from("orders")
      .select(
        `id, number, status, channel, customer_name, assignee_id, seller_id, created_by, total, ${SLA_ORDER_COLUMNS}`,
      )
      .eq("organization_id", org)
      .eq("kind", "producao")
      .not("confirmed_at", "is", null)
      .gte("confirmed_at", `${period.from}T00:00:00-03:00`)
      .lt("confirmed_at", `${addDays(period.to, 1)}T00:00:00-03:00`)
      .order("confirmed_at", { ascending: false })
      .order("id");
    if (filters.status) query = query.eq("status", filters.status);
    if (filters.channel) query = query.eq("channel", filters.channel);
    if (filters.assignee === "nenhum") query = query.is("assignee_id", null);
    else if (filters.assignee) query = query.eq("assignee_id", filters.assignee);
    if (filters.q) {
      const n = Number(filters.q.replace(/\D/g, ""));
      query =
        /^#?\d+$/.test(filters.q) && n > 0
          ? query.eq("number", n)
          : query.ilike("customer_name", ilikeTerm(filters.q));
    }
    return query;
  };
  // Em páginas: a API devolve no máximo 1000 linhas por consulta.
  const { data, error } = await fetchAll((from, to) => build().range(from, to), MAX_OS_ROWS);
  if (error)
    return { rows: [] as OsRow[], counts: new Map<SlaState, number>(), error, truncated: false };

  const now = new Date();
  const all: OsRow[] = (data ?? []).map((o) => {
    const slaInput = slaInputOf(o);
    return {
      id: o.id,
      number: o.number,
      status: o.status,
      channel: o.channel as SalesChannel,
      customer_name: o.customer_name,
      assignee_id: o.assignee_id,
      seller_id: o.seller_id,
      created_by: o.created_by,
      total: o.total,
      sla: slaOfOrder(slaInput, now, config),
      slaInput,
      confirmed_at: o.confirmed_at,
      finished_at: o.finished_at,
    };
  });
  const counts = new Map<SlaState, number>();
  for (const r of all) counts.set(r.sla.state, (counts.get(r.sla.state) ?? 0) + 1);
  const rows = filters.sla ? all.filter((r) => r.sla.state === filters.sla) : all;
  return { rows, counts, error: null, truncated: (data ?? []).length >= MAX_OS_ROWS };
}
