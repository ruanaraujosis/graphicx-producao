import { Download } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";
import { ListSkeleton } from "@/components/kit/back-link";
import { ChannelBadge } from "@/components/kit/channel-badge";
import { DataList, Pagination } from "@/components/kit/data-list";
import { StatusPill } from "@/components/kit/order-badges";
import { PageHeader } from "@/components/kit/page-header";
import { SlaBadge, SlaConfigProvider } from "@/components/kit/sla-badge";
import { Button } from "@/components/ui/button";
import { requireOrg } from "@/lib/auth/dal";
import { CHANNEL_LABELS, SALES_CHANNELS } from "@/lib/catalog/pricing";
import { formatDateTime } from "@/lib/format";
import { PAGE_SIZE } from "@/lib/list-params";
import { todayIso } from "@/lib/orders/deadline";
import { SLA_LABELS } from "@/lib/orders/sla";
import { loadSlaConfig } from "@/lib/orders/sla-config";
import { STATUS_LABELS, orderNumber } from "@/lib/orders/status";
import { PERIOD_PRESETS, type PeriodPreset } from "@/lib/reports/sales";
import { createClient } from "@/lib/supabase/server";
import { ReportTabs } from "../tabs";
import {
  MAX_OS_ROWS,
  OS_STATUSES,
  SLA_FILTERS,
  loadOsReport,
  osParams,
  parseOsParams,
} from "./data";

export const metadata = { title: "Relatório de OS" };

const BASE = "/relatorios/os";
const selectClass = "min-h-11 rounded-lg border bg-background px-3 text-sm md:min-h-9";

export default function RelatorioOsPage({ searchParams }: PageProps<"/relatorios/os">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Relatorio searchParams={searchParams} />
    </Suspense>
  );
}

async function Relatorio({
  searchParams,
}: {
  searchParams: PageProps<"/relatorios/os">["searchParams"];
}) {
  const { membership } = await requireOrg("relatorios.ver");
  const org = membership.organizationId;
  const raw = await searchParams;
  const { period, filters } = parseOsParams(raw, todayIso());
  const page = Math.max(1, Number(typeof raw.pagina === "string" ? raw.pagina : 1) || 1);
  const supabase = await createClient();

  const [config, membersRes] = await Promise.all([
    loadSlaConfig(supabase, org),
    supabase
      .from("organization_members")
      .select("user_id, profiles(full_name)")
      .eq("organization_id", org),
  ]);
  const report = await loadOsReport(supabase, org, period, filters, config);
  const team = (membersRes.data ?? [])
    .map((m) => ({ id: m.user_id, name: m.profiles?.full_name ?? "Sem nome" }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const names = new Map(team.map((p) => [p.id, p.name]));

  const params = osParams(period, filters);
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...patch })) if (v) p.set(k, v);
    return p.size ? `${BASE}?${p}` : BASE;
  };
  const rows = report.rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const total = [...report.counts.values()].reduce((a, b) => a + b, 0);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Relatório de OS"
        description="Ordens de serviço confirmadas no período, com etapa, responsável e a situação do prazo. Filtre e exporte."
      />
      <ReportTabs current={BASE} />

      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <nav aria-label="Período" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex w-max gap-2">
            {(Object.keys(PERIOD_PRESETS) as PeriodPreset[]).map((p) => (
              <li key={p}>
                <Chip
                  href={href({
                    periodo: p === "30d" ? undefined : p,
                    de: undefined,
                    ate: undefined,
                    pagina: undefined,
                  })}
                  active={period.preset === p}
                >
                  {PERIOD_PRESETS[p]}
                </Chip>
              </li>
            ))}
          </ul>
        </nav>
        <form method="get" action={BASE} className="flex flex-wrap items-end gap-3">
          <Field label="Confirmadas de">
            <input
              type="date"
              name="de"
              defaultValue={period.from}
              max={todayIso()}
              className={selectClass}
            />
          </Field>
          <Field label="Até">
            <input
              type="date"
              name="ate"
              defaultValue={period.to}
              max={todayIso()}
              className={selectClass}
            />
          </Field>
          <Field label="Etapa">
            <select name="status" defaultValue={filters.status ?? ""} className={selectClass}>
              <option value="">Todas</option>
              {OS_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Canal">
            <select name="canal" defaultValue={filters.channel ?? ""} className={selectClass}>
              <option value="">Todos</option>
              {SALES_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABELS[c]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Responsável">
            <select
              name="responsavel"
              defaultValue={filters.assignee ?? ""}
              className={selectClass}
            >
              <option value="">Todos</option>
              <option value="nenhum">Sem responsável</option>
              {team.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Prazo (SLA)">
            <select name="sla" defaultValue={filters.sla ?? ""} className={selectClass}>
              <option value="">Todos</option>
              {SLA_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {SLA_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Cliente ou nº">
            <input
              type="search"
              name="q"
              defaultValue={filters.q ?? ""}
              className={cn(selectClass, "w-44")}
            />
          </Field>
          <Button type="submit" className="min-h-11 md:min-h-9">
            Aplicar
          </Button>
          <Button variant="ghost" asChild className="min-h-11 md:min-h-9">
            <Link href={BASE}>Limpar</Link>
          </Button>
        </form>
      </div>

      <nav aria-label="Situação do prazo" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <ul className="flex w-max gap-2">
          <li>
            <Chip href={href({ sla: undefined, pagina: undefined })} active={!filters.sla}>
              Todas · {total}
            </Chip>
          </li>
          {SLA_FILTERS.filter((s) => report.counts.get(s)).map((s) => (
            <li key={s}>
              <Chip href={href({ sla: s, pagina: undefined })} active={filters.sla === s}>
                {SLA_LABELS[s]} · {report.counts.get(s)}
              </Chip>
            </li>
          ))}
        </ul>
      </nav>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {report.rows.length} OS
            {report.truncated &&
              ` (só as ${MAX_OS_ROWS.toLocaleString("pt-BR")} mais recentes; diminua o período)`}
          </p>
          <div className="flex gap-2">
            <ExportButtons params={params} />
          </div>
        </div>
        {report.error ? (
          <p className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center text-sm text-muted-foreground">
            Não foi possível carregar o relatório agora. Tente de novo em instantes.
          </p>
        ) : (
          <SlaConfigProvider config={config}>
            <DataList
              rows={rows}
              rowKey={(r) => r.id}
              empty="Nenhuma OS com esses filtros."
              card={{
                title: (r) => (
                  <Link href={`/pedidos/${r.id}`} className="hover:text-primary hover:underline">
                    {orderNumber(r.number)} · {r.customer_name}
                  </Link>
                ),
                subtitle: (r) =>
                  `${r.assignee_id ? (names.get(r.assignee_id) ?? "Alguém") : "Sem responsável"} · confirmada ${formatDateTime(r.confirmed_at ?? "")}`,
                extra: (r) => (
                  <span className="flex flex-wrap gap-1.5">
                    <StatusPill status={r.status} />
                    <SlaBadge order={r.slaInput} />
                  </span>
                ),
              }}
              columns={[
                {
                  header: "OS",
                  cell: (r) => (
                    <Link
                      href={`/pedidos/${r.id}`}
                      className="font-medium hover:text-primary hover:underline"
                    >
                      {orderNumber(r.number)}
                    </Link>
                  ),
                },
                { header: "Cliente", cell: (r) => r.customer_name },
                { header: "Canal", cell: (r) => <ChannelBadge channel={r.channel} /> },
                { header: "Etapa", cell: (r) => <StatusPill status={r.status} /> },
                {
                  header: "Responsável",
                  cell: (r) =>
                    r.assignee_id ? (
                      (names.get(r.assignee_id) ?? "Alguém")
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    ),
                },
                {
                  header: "Confirmada",
                  cell: (r) => (r.confirmed_at ? formatDateTime(r.confirmed_at) : "—"),
                },
                {
                  header: "Prazo",
                  cell: (r) => (r.sla.deadline ? formatDateTime(r.sla.deadline) : "—"),
                },
                {
                  header: "Concluída",
                  cell: (r) => (r.finished_at ? formatDateTime(r.finished_at) : "—"),
                },
                { header: "SLA", cell: (r) => <SlaBadge order={r.slaInput} /> },
              ]}
            />
          </SlaConfigProvider>
        )}
        <Pagination basePath={BASE} page={page} total={report.rows.length} params={params} />
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

function Chip({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center rounded-xl border px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-9",
        active ? "border-primary bg-primary/10 text-primary" : "bg-card hover:bg-muted",
      )}
    >
      {children}
    </Link>
  );
}

function ExportButtons({ params }: { params: Record<string, string | undefined> }) {
  const link = (format: "csv" | "xlsx") => {
    const p = new URLSearchParams({ formato: format });
    for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
    return `${BASE}/exportar?${p}`;
  };
  return (
    <>
      <Button variant="outline" size="sm" asChild className="min-h-11 md:min-h-8">
        <a href={link("csv")} download>
          <Download />
          CSV
        </a>
      </Button>
      <Button variant="outline" size="sm" asChild className="min-h-11 md:min-h-8">
        <a href={link("xlsx")} download>
          <Download />
          Excel
        </a>
      </Button>
    </>
  );
}
