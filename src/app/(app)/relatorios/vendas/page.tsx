import { Ban, Download, Hash, Receipt, RotateCcw, ShoppingCart, Wallet, X } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";
import { ListSkeleton } from "@/components/kit/back-link";
import { ChannelBadge } from "@/components/kit/channel-badge";
import { DataList, Pagination } from "@/components/kit/data-list";
import { StatusPill } from "@/components/kit/order-badges";
import { PageHeader } from "@/components/kit/page-header";
import { StatCard } from "@/components/kit/stat-card";
import { Button } from "@/components/ui/button";
import { requireOrg } from "@/lib/auth/dal";
import { CHANNEL_LABELS, SALES_CHANNELS, type SalesChannel } from "@/lib/catalog/pricing";
import { formatCurrency, formatDate, formatDateTime, formatPercent } from "@/lib/format";
import { parseListParams } from "@/lib/list-params";
import { todayIso } from "@/lib/orders/deadline";
import { orderNumber, STATUS_LABELS } from "@/lib/orders/status";
import {
  change,
  GROUPS,
  type Group,
  PERIOD_PRESETS,
  type PeriodPreset,
  type SalesReport,
  share,
} from "@/lib/reports/sales";
import { createClient } from "@/lib/supabase/server";
import { ReportTabs } from "../tabs";
import { EvolutionChart, Heatmap, ShareBar } from "./charts";
import { parseReportParams, REPORT_STATUSES, reportOrdersQuery, reportParams } from "./data";

export const metadata = { title: "Relatório de vendas" };

type Params = PageProps<"/relatorios/vendas">["searchParams"];
const BASE = "/relatorios/vendas";
const selectClass = "min-h-11 rounded-lg border bg-background px-3 text-sm md:min-h-9";

export default function RelatorioVendasPage({ searchParams }: PageProps<"/relatorios/vendas">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Relatorio searchParams={searchParams} />
    </Suspense>
  );
}

async function Relatorio({ searchParams }: { searchParams: Params }) {
  const { membership } = await requireOrg("relatorios.ver");
  const org = membership.organizationId;
  const raw = await searchParams;
  const today = todayIso();
  const { period, filters } = parseReportParams(raw, today);
  const { page, from, to } = parseListParams(raw);
  const supabase = await createClient();

  const [reportRes, ordersRes, membersRes] = await Promise.all([
    supabase.rpc("sales_report", {
      p_org: org,
      p_from: period.from,
      p_to: period.to,
      p_group: period.group,
      p_channel: filters.channel,
      p_status: filters.status,
      p_seller: filters.seller,
      p_customer: filters.customer,
    }),
    reportOrdersQuery(supabase, org, period, filters).range(from, to),
    supabase
      .from("organization_members")
      .select("user_id, profiles(full_name)")
      .eq("organization_id", org),
  ]);

  const params = reportParams(period, filters);
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...patch })) if (v) p.set(k, v);
    return p.size ? `${BASE}?${p}` : BASE;
  };
  const members = (membersRes.data ?? [])
    .map((m) => ({ id: m.user_id, name: m.profiles?.full_name || "Sem nome" }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const names = new Map(members.map((m) => [m.id, m.name]));

  const header = (
    <PageHeader
      title="Relatório de vendas"
      description="Pedidos confirmados no período, por canal, colaborador, produto e cliente. Orçamentos e cancelados ficam fora da receita."
      actions={<ExportButtons params={params} />}
    />
  );
  const tabs = <ReportTabs current="/relatorios/vendas" />;

  if (reportRes.error || !reportRes.data) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        {tabs}
        <p className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center text-sm text-muted-foreground">
          Não foi possível montar o relatório agora. Tente de novo em instantes.
        </p>
      </div>
    );
  }

  const r = reportRes.data as unknown as SalesReport;
  const s = r.summary;
  const prev = r.previous;
  const trend = (cur: number, before: number) => change(cur, before) ?? undefined;
  const customerName = filters.customer ? (r.customers[0]?.name ?? "cliente") : null;
  const sellerName = filters.seller ? (names.get(filters.seller) ?? "colaborador") : null;
  const rows = ordersRes.data ?? [];
  const conversion = share(r.quotes.converted, r.quotes.created);

  return (
    <div className="flex flex-col gap-6">
      {header}
      {tabs}

      <Filters
        period={period}
        filters={filters}
        members={members}
        href={href}
        customerName={customerName}
      />

      <p className="text-sm text-muted-foreground">
        {formatDate(`${period.from}T12:00:00Z`)} a {formatDate(`${period.to}T12:00:00Z`)} ·
        comparado com {formatDate(`${prev.from}T12:00:00Z`)} a {formatDate(`${prev.to}T12:00:00Z`)}
        {sellerName && ` · vendas de ${sellerName} (sem Shopee)`}
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          icon={Wallet}
          tone="success"
          value={formatCurrency(s.gross)}
          label="Receita bruta"
          trend={trend(s.gross, prev.gross)}
        />
        <StatCard
          icon={Receipt}
          tone="teal"
          value={formatCurrency(s.net)}
          label="Receita líquida"
          trend={trend(s.net, prev.net)}
        />
        <StatCard
          icon={Hash}
          tone="primary"
          value={s.orders}
          label="Pedidos"
          trend={trend(s.orders, prev.orders)}
        />
        <StatCard
          icon={ShoppingCart}
          tone="info"
          value={formatCurrency(s.avg_ticket)}
          label="Ticket médio"
          trend={trend(s.avg_ticket, prev.avg_ticket)}
        />
        <StatCard
          icon={Ban}
          tone="danger"
          value={s.canceled}
          label={`Cancelados · ${formatCurrency(s.canceled_value)}`}
        />
        <StatCard
          icon={RotateCcw}
          tone="warning"
          value={s.returns}
          label={`Devoluções · ${formatCurrency(s.returns_value)}`}
        />
      </div>

      <details className="rounded-2xl border bg-card p-4 text-sm" open>
        <summary className="cursor-pointer font-medium">Como cada número é calculado</summary>
        <dl className="mt-3 grid gap-x-6 gap-y-2 text-muted-foreground sm:grid-cols-2">
          <Def term="Pedidos">
            Pedidos confirmados no período (pela data da confirmação), sem orçamentos parados nem
            cancelados.
          </Def>
          <Def term="Receita bruta">Soma do total dos pedidos, já com os descontos dados.</Def>
          <Def term="Receita líquida">
            Receita bruta menos as taxas (comissão da Shopee ou taxa da forma de pagamento). Taxas
            no período: {formatCurrency(s.fees)}.
          </Def>
          <Def term="Ticket médio">Receita bruta dividida pela quantidade de pedidos.</Def>
          <Def term="Cancelados">
            Pedidos cancelados no período, com o valor que tinham. Não entram na receita.
          </Def>
          <Def term="Devoluções">
            Devoluções registradas no período e o valor estornado ao cliente.
          </Def>
          <Def term="Variação">
            Comparação com o período anterior de mesmo tamanho. Sem base de comparação, não aparece.
          </Def>
          <Def term="Descontos">
            Total de descontos dados nos pedidos do período: {formatCurrency(s.discounts)}.
          </Def>
        </dl>
      </details>

      <Section
        title="Evolução"
        description={
          r.last_year
            ? `Mesmo período do ano passado: ${formatCurrency(r.last_year.gross)} em ${r.last_year.orders} pedido(s)${
                change(s.gross, r.last_year.gross) !== null
                  ? ` (${formatSigned(change(s.gross, r.last_year.gross) as number)})`
                  : ""
              }.`
            : "Ainda não há vendas no mesmo período do ano passado para comparar."
        }
        actions={
          <nav aria-label="Agrupar por" className="flex gap-1">
            {(Object.keys(GROUPS) as Group[]).map((g) => (
              <Chip key={g} href={href({ agrupar: g, pagina: undefined })} active={r.group === g}>
                {GROUPS[g]}
              </Chip>
            ))}
          </nav>
        }
      >
        {s.orders === 0 ? (
          <Empty>Nenhum pedido confirmado neste período com esses filtros.</Empty>
        ) : (
          <EvolutionChart series={r.series} group={r.group} />
        )}
      </Section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Section
          title="Por colaborador"
          description="Quem lançou ou vendeu o pedido. Pedidos da Shopee não entram."
        >
          <DataList
            rows={r.sellers}
            rowKey={(x) => x.user_id ?? x.name}
            empty="Nenhuma venda de colaborador no período."
            card={{
              title: (x) => x.name,
              subtitle: (x) =>
                `${formatCurrency(x.gross)} · ${x.orders} pedido(s) · ticket ${formatCurrency(x.avg_ticket)}`,
              extra: (x) => (x.role ? <span className="text-xs">{x.role}</span> : null),
            }}
            columns={[
              {
                header: "Colaborador",
                cell: (x) =>
                  x.user_id ? (
                    <Link
                      href={href({ vendedor: x.user_id, pagina: undefined })}
                      className="font-medium hover:text-primary hover:underline"
                    >
                      {x.name}
                    </Link>
                  ) : (
                    x.name
                  ),
              },
              { header: "Perfil", cell: (x) => x.role ?? "—" },
              { header: "Pedidos", cell: (x) => x.orders },
              { header: "Bruta", cell: (x) => formatCurrency(x.gross) },
              { header: "Ticket", cell: (x) => formatCurrency(x.avg_ticket) },
              { header: "Descontos", cell: (x) => formatCurrency(x.discounts) },
            ]}
          />
          {r.roles.length > 1 && (
            <div
              tabIndex={0}
              className="mt-4 overflow-x-auto rounded-xl border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <table className="w-full text-sm">
                <caption className="sr-only">Vendas por equipe (perfil)</caption>
                <thead className="bg-muted text-left">
                  <tr>
                    <th className="px-3 py-2 font-medium">Equipe (perfil)</th>
                    <th className="px-3 py-2 text-right font-medium">Pessoas</th>
                    <th className="px-3 py-2 text-right font-medium">Pedidos</th>
                    <th className="px-3 py-2 text-right font-medium">Bruta</th>
                  </tr>
                </thead>
                <tbody>
                  {r.roles.map((x) => (
                    <tr key={x.role} className="border-t">
                      <td className="px-3 py-2">{x.role}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{x.people}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{x.orders}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatCurrency(x.gross)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section title="Por canal" description="Participação de cada canal na receita bruta.">
          <DataList
            rows={r.channels}
            rowKey={(x) => x.channel}
            empty="Nenhuma venda no período."
            card={{
              title: (x) => <ChannelBadge channel={x.channel as SalesChannel} />,
              subtitle: (x) =>
                `${formatCurrency(x.gross)} · líquida ${formatCurrency(x.net)} · ${x.orders} pedido(s)`,
              extra: (x) => <ShareBar value={share(x.gross, s.gross)} />,
            }}
            columns={[
              {
                header: "Canal",
                cell: (x) => (
                  <Link href={href({ canal: x.channel, pagina: undefined })}>
                    <ChannelBadge channel={x.channel as SalesChannel} />
                  </Link>
                ),
              },
              { header: "Pedidos", cell: (x) => x.orders },
              { header: "Bruta", cell: (x) => formatCurrency(x.gross) },
              { header: "Líquida", cell: (x) => formatCurrency(x.net) },
              { header: "Participação", cell: (x) => <ShareBar value={share(x.gross, s.gross)} /> },
            ]}
          />
        </Section>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Section
          title="Produtos mais vendidos"
          description="Os 20 itens com maior receita (quantidade × preço unitário)."
        >
          <DataList
            rows={r.products}
            rowKey={(x) => `${x.product}|${x.variant ?? ""}|${x.sku ?? ""}`}
            empty="Nenhum item vendido no período."
            card={{
              title: (x) => x.product,
              subtitle: (x) =>
                `${formatCurrency(x.revenue)} · ${x.quantity.toLocaleString("pt-BR")} un. · ${x.orders} pedido(s)`,
              extra: (x) => (x.variant ? <span className="text-xs">{x.variant}</span> : null),
            }}
            columns={[
              { header: "Produto", cell: (x) => <span className="font-medium">{x.product}</span> },
              { header: "Variação", cell: (x) => x.variant ?? "—" },
              { header: "SKU", cell: (x) => x.sku ?? "—" },
              { header: "Qtd.", cell: (x) => x.quantity.toLocaleString("pt-BR") },
              { header: "Pedidos", cell: (x) => x.orders },
              { header: "Receita", cell: (x) => formatCurrency(x.revenue) },
            ]}
          />
        </Section>

        <Section
          title="Clientes"
          description="Os 20 clientes que mais compraram. Clique para ver só os pedidos dele."
        >
          <DataList
            rows={r.customers}
            rowKey={(x) => x.customer_id ?? x.name}
            empty="Nenhum cliente no período."
            card={{
              title: (x) => <CustomerLink row={x} href={href} />,
              subtitle: (x) =>
                `${formatCurrency(x.gross)} · ${x.orders} pedido(s) · última em ${formatDate(x.last_at)}`,
            }}
            columns={[
              { header: "Cliente", cell: (x) => <CustomerLink row={x} href={href} /> },
              { header: "Pedidos", cell: (x) => x.orders },
              { header: "Bruta", cell: (x) => formatCurrency(x.gross) },
              { header: "Ticket", cell: (x) => formatCurrency(x.avg_ticket) },
              {
                header: "Última compra",
                cell: (x) => (
                  <Link
                    href={`/pedidos/${x.last_order_id}`}
                    className="text-primary hover:underline"
                  >
                    {formatDate(x.last_at)}
                  </Link>
                ),
              },
            ]}
          />
        </Section>
      </div>

      <div className="grid gap-6 xl:grid-cols-[2fr_1fr]">
        <Section
          title="Dias e horários de pico"
          description="Quantidade de pedidos confirmados por dia da semana e hora (horário de Brasília)."
        >
          {s.orders === 0 ? <Empty>Sem pedidos no período.</Empty> : <Heatmap cells={r.heatmap} />}
        </Section>
        <Section
          title="Conversão de orçamentos"
          description="Orçamentos criados no período e quantos já viraram pedido."
        >
          {r.quotes.created === 0 ? (
            <Empty>Nenhum orçamento criado no período.</Empty>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="font-heading text-4xl font-bold">{formatPercent(conversion)}</p>
              <div className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${conversion}%` }}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                {r.quotes.converted} de {r.quotes.created} orçamento(s) viraram pedido.
              </p>
            </div>
          )}
        </Section>
      </div>

      <Section
        title="Pedidos do período"
        description="Cada pedido que entrou na conta, do mais recente ao mais antigo."
      >
        <DataList
          rows={rows}
          rowKey={(o) => o.id}
          empty="Nenhum pedido confirmado neste período com esses filtros."
          card={{
            title: (o) => (
              <Link href={`/pedidos/${o.id}`} className="hover:text-primary hover:underline">
                {orderNumber(o.number)} · {o.customer_name}
              </Link>
            ),
            subtitle: (o) =>
              `${formatCurrency(o.total)} · ${formatDateTime(o.confirmed_at ?? "")} · ${sellerOf(o, names)}`,
            extra: (o) => (
              <>
                <StatusPill status={o.status} />
                <ChannelBadge channel={o.channel} />
              </>
            ),
          }}
          columns={[
            {
              header: "Pedido",
              cell: (o) => (
                <Link
                  href={`/pedidos/${o.id}`}
                  className="font-semibold text-primary hover:underline"
                >
                  {orderNumber(o.number)}
                </Link>
              ),
            },
            { header: "Cliente", cell: (o) => o.customer_name },
            { header: "Canal", cell: (o) => <ChannelBadge channel={o.channel} /> },
            { header: "Colaborador", cell: (o) => sellerOf(o, names) },
            { header: "Confirmado em", cell: (o) => formatDateTime(o.confirmed_at ?? "") },
            { header: "Status", cell: (o) => <StatusPill status={o.status} /> },
            { header: "Bruto", cell: (o) => formatCurrency(o.total) },
            { header: "Taxa", cell: (o) => formatCurrency(o.receivables?.fee ?? 0) },
            {
              header: "Líquido",
              cell: (o) => formatCurrency(o.total - (o.receivables?.fee ?? 0)),
            },
          ]}
        />
        <div className="mt-4">
          <Pagination basePath={BASE} page={page} total={ordersRes.count ?? 0} params={params} />
        </div>
      </Section>
    </div>
  );
}

function sellerOf(
  o: { channel: string; seller_id: string | null; created_by: string | null },
  names: Map<string, string>,
) {
  if (o.channel === "shopee") return "—";
  return names.get(o.seller_id ?? o.created_by ?? "") ?? "—";
}

function formatSigned(n: number) {
  return `${n > 0 ? "+" : ""}${n.toLocaleString("pt-BR")}%`;
}

function Filters({
  period,
  filters,
  members,
  href,
  customerName,
}: {
  period: ReturnType<typeof parseReportParams>["period"];
  filters: ReturnType<typeof parseReportParams>["filters"];
  members: { id: string; name: string }[];
  href: (patch: Record<string, string | undefined>) => string;
  customerName: string | null;
}) {
  const clear = { periodo: undefined, de: undefined, ate: undefined, agrupar: undefined };
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
      <nav aria-label="Período" className="-mx-4 overflow-x-auto px-4">
        <ul className="flex w-max gap-2">
          {(Object.keys(PERIOD_PRESETS) as PeriodPreset[]).map((p) => (
            <li key={p}>
              <Chip
                href={href({ ...clear, periodo: p === "30d" ? undefined : p, pagina: undefined })}
                active={period.preset === p}
              >
                {PERIOD_PRESETS[p]}
              </Chip>
            </li>
          ))}
        </ul>
      </nav>
      <form method="get" action={BASE} className="flex flex-wrap items-end gap-3">
        <Field label="De">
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
        <Field label="Status">
          <select name="status" defaultValue={filters.status ?? ""} className={selectClass}>
            <option value="">Todos</option>
            {REPORT_STATUSES.map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Colaborador">
          <select name="vendedor" defaultValue={filters.seller ?? ""} className={selectClass}>
            <option value="">Todos</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        {filters.customer && <input type="hidden" name="cliente" value={filters.customer} />}
        <Button type="submit" className="min-h-11 md:min-h-9">
          Aplicar
        </Button>
        <Button variant="ghost" asChild className="min-h-11 md:min-h-9">
          <Link href={BASE}>Limpar</Link>
        </Button>
      </form>
      {customerName && (
        <p className="flex items-center gap-2 text-sm">
          Só os pedidos de <strong>{customerName}</strong>
          <Link
            href={href({ cliente: undefined, pagina: undefined })}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-primary hover:underline md:min-h-8"
          >
            <X className="size-4" aria-hidden />
            Ver todos os clientes
          </Link>
        </p>
      )}
    </div>
  );
}

function CustomerLink({
  row,
  href,
}: {
  row: SalesReport["customers"][number];
  href: (patch: Record<string, string | undefined>) => string;
}) {
  if (!row.customer_id) return <span className="font-medium">{row.name}</span>;
  return (
    <Link
      href={href({ cliente: row.customer_id, pagina: undefined })}
      className="font-medium hover:text-primary hover:underline"
    >
      {row.name}
    </Link>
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

function Section({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-2xl border bg-card p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-heading text-lg font-semibold">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function Def({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-medium text-foreground">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
      {children}
    </p>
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
