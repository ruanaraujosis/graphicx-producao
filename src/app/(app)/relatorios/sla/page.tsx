import {
  AlarmClock,
  CheckCircle2,
  Clock,
  Gauge,
  Hourglass,
  PackageCheck,
  Pause,
  TimerOff,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";
import { ListSkeleton } from "@/components/kit/back-link";
import { ChannelBadge } from "@/components/kit/channel-badge";
import { DataList } from "@/components/kit/data-list";
import { PageHeader } from "@/components/kit/page-header";
import { StatCard } from "@/components/kit/stat-card";
import { Button } from "@/components/ui/button";
import { requireOrg } from "@/lib/auth/dal";
import type { SalesChannel } from "@/lib/catalog/pricing";
import { formatDate, formatDateTime, formatPercent } from "@/lib/format";
import { todayIso } from "@/lib/orders/deadline";
import { hoursText, onTimeRate, type SlaReport } from "@/lib/orders/sla";
import { loadSlaConfig } from "@/lib/orders/sla-config";
import { orderNumber } from "@/lib/orders/status";
import { PERIOD_PRESETS, parsePeriod, type PeriodPreset } from "@/lib/reports/sales";
import { createClient } from "@/lib/supabase/server";
import { ReportTabs } from "../tabs";

export const metadata = { title: "Desempenho (SLA)" };

type Params = PageProps<"/relatorios/sla">["searchParams"];
const BASE = "/relatorios/sla";
const inputClass = "min-h-11 rounded-lg border bg-background px-3 text-sm md:min-h-9";

export default function RelatorioSlaPage({ searchParams }: PageProps<"/relatorios/sla">) {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <Relatorio searchParams={searchParams} />
    </Suspense>
  );
}

async function Relatorio({ searchParams }: { searchParams: Params }) {
  const { membership } = await requireOrg("relatorios.ver");
  const raw = await searchParams;
  const today = todayIso();
  const period = parsePeriod(raw, today);
  const supabase = await createClient();
  const [{ data, error }, slaConfig] = await Promise.all([
    supabase.rpc("sla_report", {
      p_org: membership.organizationId,
      p_from: period.from,
      p_to: period.to,
    }),
    loadSlaConfig(supabase, membership.organizationId),
  ]);
  const business = slaConfig.mode === "comerciais";
  const ht = (hours: number) => hoursText(hours, business);

  const header = (
    <>
      <PageHeader
        title="Desempenho (SLA)"
        description="Quanto tempo as ordens de serviço levam da confirmação até o envio (sem contar a espera pelo cliente), e quantas saem dentro do prazo."
      />
      <ReportTabs current="/relatorios/sla" />
    </>
  );

  if (error || !data) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <p className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center text-sm text-muted-foreground">
          Não foi possível montar o relatório agora. Tente de novo em instantes.
        </p>
      </div>
    );
  }

  const r = data as unknown as SlaReport;
  const s = r.summary;
  const rate = onTimeRate(s.on_time, s.late);

  return (
    <div className="flex flex-col gap-6">
      {header}

      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
        <nav aria-label="Período" className="-mx-4 overflow-x-auto px-4">
          <ul className="flex w-max gap-2">
            {(Object.keys(PERIOD_PRESETS) as PeriodPreset[]).map((p) => (
              <li key={p}>
                <Link
                  href={p === "30d" ? BASE : `${BASE}?periodo=${p}`}
                  aria-current={period.preset === p ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center rounded-xl border px-3 text-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-9",
                    period.preset === p
                      ? "border-primary bg-primary/10 text-primary"
                      : "bg-card hover:bg-muted",
                  )}
                >
                  {PERIOD_PRESETS[p]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <form method="get" action={BASE} className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            De
            <input
              type="date"
              name="de"
              defaultValue={period.from}
              max={today}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
            Até
            <input
              type="date"
              name="ate"
              defaultValue={period.to}
              max={today}
              className={inputClass}
            />
          </label>
          <Button type="submit" className="min-h-11 md:min-h-9">
            Aplicar
          </Button>
        </form>
      </div>

      <p className="text-sm text-muted-foreground">
        OS concluídas (pedido enviado) de {formatDate(`${period.from}T12:00:00Z`)} a{" "}
        {formatDate(`${period.to}T12:00:00Z`)}. O prazo é o limite de postagem da Shopee ou o fim do
        dia da data de entrega.
      </p>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard icon={PackageCheck} tone="primary" value={s.finished} label="OS concluídas" />
        <StatCard
          icon={CheckCircle2}
          tone={rate === null ? "info" : rate >= 90 ? "success" : rate >= 75 ? "warning" : "danger"}
          value={rate === null ? "—" : formatPercent(rate)}
          label="No prazo"
        />
        <StatCard
          icon={AlarmClock}
          tone={s.late ? "danger" : "success"}
          value={s.late}
          label="Concluídas com atraso"
        />
        <StatCard
          icon={Clock}
          tone="teal"
          value={s.finished ? ht(s.avg_lead_hours) : "—"}
          label="Tempo médio de produção"
        />
        <StatCard
          icon={Hourglass}
          tone="warning"
          value={s.late ? ht(s.avg_delay_hours) : "—"}
          label="Atraso médio"
        />
        <StatCard
          icon={Gauge}
          tone={s.avg_sla_pct < 0 ? "danger" : "info"}
          value={s.with_deadline ? formatPercent(s.avg_sla_pct) : "—"}
          label="SLA médio na conclusão"
        />
      </div>

      <Section
        title="Agora na produção"
        description="OS em aberto neste momento, independentemente do período."
      >
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <NowTile label="Em aberto" value={r.open.total} href="/pedidos" />
          <NowTile
            label="Atrasadas"
            value={r.open.late}
            tone={r.open.late ? "danger" : undefined}
            icon={AlarmClock}
            href="/pedidos?ver=atrasados"
          />
          <NowTile
            label={`Em risco (menos de ${slaConfig.warningPct.toLocaleString("pt-BR")}% do prazo)`}
            value={r.open.at_risk}
            tone={r.open.at_risk ? "warning" : undefined}
            icon={TriangleAlert}
            href="/pcp"
          />
          <NowTile label="Sem prazo definido" value={r.open.no_deadline} icon={TimerOff} />
          <NowTile label="Pausadas (esperando o cliente)" value={r.open.paused ?? 0} icon={Pause} />
        </div>
      </Section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Por canal">
          <DataList
            rows={r.channels}
            rowKey={(x) => x.channel}
            empty="Nenhuma OS concluída no período."
            card={{
              title: (x) => <ChannelBadge channel={x.channel as SalesChannel} />,
              subtitle: (x) =>
                `${x.finished} concluída(s) · ${x.late} com atraso · média ${ht(x.avg_lead_hours)}`,
              extra: (x) => <RateBar value={onTimeRate(x.on_time, x.late)} />,
            }}
            columns={[
              {
                header: "Canal",
                cell: (x) => <ChannelBadge channel={x.channel as SalesChannel} />,
              },
              { header: "Concluídas", cell: (x) => x.finished },
              { header: "Com atraso", cell: (x) => x.late },
              {
                header: "No prazo",
                cell: (x) => <RateBar value={onTimeRate(x.on_time, x.late)} />,
              },
              { header: "Tempo médio", cell: (x) => ht(x.avg_lead_hours) },
            ]}
          />
        </Section>
        <Section
          title="Por colaborador"
          description="Quem lançou ou vendeu a OS. Pedidos da Shopee não entram."
        >
          <DataList
            rows={r.sellers}
            rowKey={(x) => x.user_id}
            empty="Nenhuma OS de colaborador concluída no período."
            card={{
              title: (x) => x.name,
              subtitle: (x) =>
                `${x.finished} concluída(s) · ${x.late} com atraso · média ${ht(x.avg_lead_hours)}`,
              extra: (x) => <RateBar value={onTimeRate(x.on_time, x.late)} />,
            }}
            columns={[
              { header: "Colaborador", cell: (x) => <span className="font-medium">{x.name}</span> },
              { header: "Concluídas", cell: (x) => x.finished },
              { header: "Com atraso", cell: (x) => x.late },
              {
                header: "No prazo",
                cell: (x) => <RateBar value={onTimeRate(x.on_time, x.late)} />,
              },
              { header: "Tempo médio", cell: (x) => ht(x.avg_lead_hours) },
            ]}
          />
        </Section>
      </div>

      <Section
        title="OS concluídas com atraso"
        description="As 50 com maior atraso no período. O SLA negativo mostra quanto do prazo foi ultrapassado."
      >
        <DataList
          rows={r.late_orders}
          rowKey={(x) => x.id}
          empty="Nenhuma OS concluída com atraso no período."
          card={{
            title: (x) => (
              <Link href={`/pedidos/${x.id}`} className="hover:text-primary hover:underline">
                {orderNumber(x.number)} · {x.customer_name}
              </Link>
            ),
            subtitle: (x) =>
              `Prazo ${formatDateTime(x.deadline)} · concluída ${formatDateTime(x.finished_at)}`,
            extra: (x) => (
              <>
                <LateBadge business={business} hours={x.delay_hours} pct={x.sla_pct} />
                <ChannelBadge channel={x.channel as SalesChannel} />
              </>
            ),
          }}
          columns={[
            {
              header: "Pedido",
              cell: (x) => (
                <Link
                  href={`/pedidos/${x.id}`}
                  className="font-semibold text-primary hover:underline"
                >
                  {orderNumber(x.number)}
                </Link>
              ),
            },
            { header: "Cliente", cell: (x) => x.customer_name },
            {
              header: "Canal",
              cell: (x) => <ChannelBadge channel={x.channel as SalesChannel} />,
            },
            { header: "Prazo", cell: (x) => formatDateTime(x.deadline) },
            { header: "Concluída", cell: (x) => formatDateTime(x.finished_at) },
            {
              header: "Atraso",
              cell: (x) => <LateBadge business={business} hours={x.delay_hours} pct={x.sla_pct} />,
            },
          ]}
        />
      </Section>
    </div>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-2xl border bg-card p-5">
      <div>
        <h2 className="font-heading text-lg font-semibold">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function NowTile({
  label,
  value,
  tone,
  icon: Icon,
  href,
}: {
  label: string;
  value: number;
  tone?: "danger" | "warning";
  icon?: React.ComponentType<{ className?: string }>;
  href?: string;
}) {
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {Icon && <Icon className="size-3.5" />}
        {label}
      </span>
      <span
        className={cn(
          "text-2xl font-bold tabular-nums",
          tone === "danger" && "text-destructive",
          tone === "warning" && "text-warning",
        )}
      >
        {value}
      </span>
    </>
  );
  const cls = "flex min-h-20 flex-col justify-between gap-2 rounded-xl border p-3";
  return href ? (
    <Link
      href={href}
      className={cn(
        cls,
        "outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
      )}
    >
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function RateBar({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">sem prazo</span>;
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 w-20 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span
          className={cn(
            "block h-full rounded-full",
            value >= 90 ? "bg-success" : value >= 75 ? "bg-warning" : "bg-destructive",
          )}
          style={{ width: `${value}%` }}
        />
      </span>
      <span className="tabular-nums">{formatPercent(value)}</span>
    </span>
  );
}

function LateBadge({ hours, pct, business }: { hours: number; pct: number; business: boolean }) {
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-destructive/10 px-2.5 text-xs font-medium whitespace-nowrap text-destructive tabular-nums">
      <AlarmClock className="size-3.5" aria-hidden />
      {hoursText(hours, business)} · {formatPercent(pct)}
    </span>
  );
}
