import {
  AlarmClock,
  CalendarClock,
  ClipboardList,
  MessageSquareWarning,
  Palette,
  PackageX,
  Plus,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { ChannelBadge } from "@/components/kit/channel-badge";
import { DueBadge, StatusPill } from "@/components/kit/order-badges";
import { LoadError } from "@/components/kit/load-error";
import { PageHeader } from "@/components/kit/page-header";
import { StatCard } from "@/components/kit/stat-card";
import { Button } from "@/components/ui/button";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { progressPct } from "@/lib/finance/goals";
import { formatCurrency, formatDateTime, TIME_ZONE } from "@/lib/format";
import { addDays, todayIso } from "@/lib/orders/deadline";
import { rankingFromTotals } from "@/lib/orders/ranking";
import { BOARD_STATUSES, STATUS_LABELS, orderNumber, type OrderStatus } from "@/lib/orders/status";
import { TASK_KIND_LABELS, type TaskKind } from "@/lib/crm/follow-ups";
import { createClient } from "@/lib/supabase/server";
import { TeamRankingTable } from "./team-ranking";

export const metadata = { title: "Início" };

/** Etapas em que o pedido ainda está em andamento. */
const OPEN = BOARD_STATUSES.filter((s) => !["enviado", "entregue"].includes(s));

export default function InicioPage() {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<div className="h-14 w-72 animate-pulse rounded-xl bg-muted" />}>
        <Greeting />
      </Suspense>
      <Suspense
        fallback={
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-2xl bg-muted" />
            ))}
          </div>
        }
      >
        <Dashboard />
      </Suspense>
      <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-muted" />}>
        <MyFollowUps />
      </Suspense>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-muted" />}>
        <TeamRanking />
      </Suspense>
    </div>
  );
}

function greetingFor(date: Date) {
  const hour = Number(
    new Intl.DateTimeFormat("pt-BR", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: TIME_ZONE,
    }).format(date),
  );
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

async function Greeting() {
  const { session, membership } = await requireOrg();
  const firstName = session.fullName.split(" ")[0];
  const canSell = can(membership.permissions, "pedidos.gerenciar");
  return (
    <PageHeader
      title={`${greetingFor(new Date())}, ${firstName}!`}
      description={`${membership.name} · o dia de hoje em números.`}
      actions={
        canSell ? (
          <>
            <Button asChild variant="outline">
              <Link href="/vendas/nova">
                <ShoppingCart />
                Nova venda
              </Link>
            </Button>
            <Button asChild>
              <Link href="/pedidos/novo">
                <Plus />
                Novo pedido
              </Link>
            </Button>
          </>
        ) : undefined
      }
    />
  );
}

function Card({
  title,
  href,
  children,
}: {
  title: string;
  href?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-heading text-base font-semibold">{title}</h2>
        {href && (
          <Link href={href} className="text-sm text-primary hover:underline">
            Ver tudo
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

async function Dashboard() {
  const { membership } = await requireOrg();
  const org = membership.organizationId;
  const perms = membership.permissions;
  const seeOrders = can(perms, ["pedidos.ver", "pcp.ver", "expedicao.ver"]);
  const seeMoney = can(perms, "financeiro.ver");
  const seeArt = can(perms, "artes.ver");
  const seeStock = can(perms, "estoque.ver");
  const seeMarketing = can(perms, "marketing.ver");
  const today = todayIso();
  const monthStart = `${today.slice(0, 7)}-01`;
  const supabase = await createClient();
  const none = Promise.resolve({ data: null, count: null });

  const [openRes, countsRes, salesRes, goalRes, recentRes, stockRes, reviewsRes] =
    await Promise.all([
      seeOrders || seeArt
        ? supabase
            .from("orders")
            .select("id, number, customer_name, status, due_date, channel")
            .eq("organization_id", org)
            .in("status", [...OPEN])
            .order("due_date", { ascending: true, nullsFirst: false })
            .limit(6)
        : none,
      // Contagens no banco: a API devolve no máximo 1000 linhas por consulta.
      seeOrders || seeArt
        ? supabase.rpc("open_order_counts", { p_org: org, p_today: today, p_statuses: [...OPEN] })
        : none,
      seeMoney ? supabase.rpc("revenue_by_day", { p_org: org, p_from: monthStart }) : none,
      seeMoney
        ? supabase
            .from("organization_settings")
            .select("monthly_goal")
            .eq("organization_id", org)
            .maybeSingle()
        : none,
      seeOrders
        ? supabase
            .from("orders")
            .select("id, number, customer_name, status, channel, total, confirmed_at")
            .eq("organization_id", org)
            .not("status", "in", "(orcamento,cancelado)")
            .not("confirmed_at", "is", null)
            .order("confirmed_at", { ascending: false })
            .limit(6)
        : none,
      seeStock
        ? supabase
            .from("material_stock")
            .select("material_id, name, available, min_stock, unit", { count: "exact" })
            .eq("organization_id", org)
            .eq("below_min", true)
            .eq("active", true)
            .order("name")
            .limit(5)
        : none,
      seeMarketing
        ? supabase
            .from("marketplace_reviews")
            .select("id", { count: "exact", head: true })
            .eq("organization_id", org)
            .in("status", ["pendente", "erro"])
        : none,
    ]);

  // Erro de leitura não pode virar zero ou lista vazia: o card mostra o aviso.
  const failedOf = (r: unknown) => Boolean((r as { error?: unknown }).error);
  const fail = {
    open: failedOf(openRes),
    counts: failedOf(countsRes),
    sales: failedOf(salesRes),
    goal: failedOf(goalRes),
    recent: failedOf(recentRes),
    stock: failedOf(stockRes),
    reviews: failedOf(reviewsRes),
  };
  for (const [name, res] of Object.entries({
    open: openRes,
    counts: countsRes,
    sales: salesRes,
    goal: goalRes,
    recent: recentRes,
    stock: stockRes,
    reviews: reviewsRes,
  })) {
    const message = (res as { error?: { message?: string } }).error?.message;
    if (message) console.error(`[inicio] leitura "${name}" indisponível`, message);
  }
  const open = (openRes.data ?? []) as {
    id: string;
    number: number;
    customer_name: string;
    status: OrderStatus;
    due_date: string | null;
    channel: "balcao" | "shopee" | "whatsapp";
  }[];
  const counts = (countsRes.data ?? []) as {
    status: OrderStatus;
    total: number;
    due_today: number;
    late: number;
  }[];
  const openCount = counts.reduce((s, c) => s + c.total, 0);
  const dueToday = counts.reduce((s, c) => s + c.due_today, 0);
  const late = counts.reduce((s, c) => s + c.late, 0);
  const days = (salesRes.data ?? []) as { day: string; total: number; orders: number }[];
  const todayRow = days.find((d) => d.day === today);
  const todayCount = todayRow?.orders ?? 0;
  const todayTotal = Number(todayRow?.total ?? 0);
  const monthTotal = days.reduce((s, d) => s + Number(d.total), 0);
  const goal = Number((goalRes.data as { monthly_goal: number | null } | null)?.monthly_goal ?? 0);
  const byStatus = new Map<OrderStatus, number>(counts.map((c) => [c.status, c.total]));
  const awaitingArt = byStatus.get("aguardando_aprovacao") ?? 0;
  const recent = (recentRes.data ?? []) as {
    id: string;
    number: number;
    customer_name: string;
    status: OrderStatus;
    channel: "balcao" | "shopee" | "whatsapp";
    total: number;
    confirmed_at: string;
  }[];
  const critical = (stockRes.data ?? []) as {
    material_id: string;
    name: string;
    available: number;
    min_stock: number;
    unit: string;
  }[];
  const maxStage = Math.max(1, ...OPEN.map((s) => byStatus.get(s) ?? 0));

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {seeMoney && (
          <StatCard
            icon={Wallet}
            tone="success"
            value={fail.sales ? "—" : formatCurrency(todayTotal)}
            label={`Vendas hoje (${todayCount})`}
          />
        )}
        {seeMoney && (
          <StatCard
            icon={TrendingUp}
            tone="primary"
            value={fail.sales ? "—" : formatCurrency(monthTotal)}
            label="Vendas do mês"
          />
        )}
        {seeOrders && (
          <StatCard
            icon={ClipboardList}
            tone="info"
            value={fail.counts ? "—" : openCount}
            label="Pedidos em andamento"
          />
        )}
        {seeOrders && (
          <StatCard
            icon={CalendarClock}
            tone="teal"
            value={fail.counts ? "—" : dueToday}
            label="Prazo hoje"
          />
        )}
        {seeOrders && (
          <StatCard
            icon={AlarmClock}
            tone={fail.counts ? "primary" : late ? "danger" : "success"}
            value={fail.counts ? "—" : late}
            label="Atrasados"
          />
        )}
        {seeArt && (
          <StatCard
            icon={Palette}
            tone="warning"
            value={fail.counts ? "—" : awaitingArt}
            label="Artes aguardando o cliente"
          />
        )}
        {seeStock && (
          <StatCard
            icon={PackageX}
            tone={fail.stock ? "primary" : stockRes.count ? "danger" : "success"}
            value={fail.stock ? "—" : (stockRes.count ?? 0)}
            label="Insumos abaixo do mínimo"
          />
        )}
        {seeMarketing && (
          <StatCard
            icon={MessageSquareWarning}
            tone={fail.reviews ? "primary" : reviewsRes.count ? "warning" : "success"}
            value={fail.reviews ? "—" : (reviewsRes.count ?? 0)}
            label="Avaliações para revisar"
          />
        )}
      </div>

      {seeMoney && (fail.goal || fail.sales) && <LoadError what="a meta e as vendas do mês" />}

      {seeMoney && !fail.goal && !fail.sales && goal > 0 && (
        <section className="flex flex-col gap-2 rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-heading text-base font-semibold">Meta do mês</h2>
            <p className="text-sm text-muted-foreground tabular-nums">
              {formatCurrency(monthTotal)} de {formatCurrency(goal)} ·{" "}
              {progressPct(monthTotal, goal)}%
            </p>
          </div>
          <div
            className="h-3 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={progressPct(monthTotal, goal)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Meta do mês"
          >
            <div
              className="h-full rounded-full bg-primary"
              style={{ width: `${Math.min(100, progressPct(monthTotal, goal))}%` }}
            />
          </div>
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {seeOrders && (
          <Card title="Produção agora" href="/pcp">
            {fail.counts ? (
              <LoadError what="a produção" />
            ) : (
              <ul className="flex flex-col gap-2">
                {OPEN.map((s) => {
                  const n = byStatus.get(s) ?? 0;
                  return (
                    <li key={s} className="flex items-center gap-3 text-sm">
                      <span className="w-44 shrink-0 truncate text-muted-foreground">
                        {STATUS_LABELS[s]}
                      </span>
                      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${(n / maxStage) * 100}%` }}
                        />
                      </span>
                      <span className="w-8 text-right font-medium tabular-nums">{n}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        )}

        {seeOrders && (
          <Card title="Próximos prazos" href="/pedidos">
            {fail.open ? (
              <LoadError what="os próximos prazos" />
            ) : open.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum pedido em andamento.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {open.slice(0, 6).map((o) => (
                  <li key={o.id}>
                    <Link
                      href={`/pedidos/${o.id}`}
                      className="flex flex-wrap items-center gap-2 py-2 text-sm hover:bg-muted/50"
                    >
                      <span className="font-semibold">{orderNumber(o.number)}</span>
                      <span className="min-w-0 flex-1 truncate">{o.customer_name}</span>
                      <StatusPill status={o.status} />
                      <DueBadge due={o.due_date} status={o.status} today={today} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {seeOrders && (
          <Card title="Últimas vendas" href="/pedidos">
            {fail.recent ? (
              <LoadError what="as últimas vendas" />
            ) : recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma venda ainda.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {recent.map((o) => (
                  <li key={o.id}>
                    <Link
                      href={`/pedidos/${o.id}`}
                      className="flex flex-wrap items-center gap-2 py-2 text-sm hover:bg-muted/50"
                    >
                      <span className="font-semibold">{orderNumber(o.number)}</span>
                      <span className="min-w-0 flex-1 truncate">{o.customer_name}</span>
                      <ChannelBadge channel={o.channel} />
                      {seeMoney && <span className="tabular-nums">{formatCurrency(o.total)}</span>}
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(o.confirmed_at)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}

        {seeStock && (
          <Card title="Estoque crítico" href="/estoque/compras">
            {fail.stock ? (
              <LoadError what="o estoque crítico" />
            ) : critical.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum insumo abaixo do mínimo. 👍</p>
            ) : (
              <ul className="flex flex-col divide-y text-sm">
                {critical.map((m) => (
                  <li key={m.material_id} className="flex justify-between gap-2 py-2">
                    <span className="truncate">{m.name}</span>
                    <span className="shrink-0 text-destructive tabular-nums">
                      {Number(m.available).toLocaleString("pt-BR")} / mín.{" "}
                      {Number(m.min_stock).toLocaleString("pt-BR")} {m.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
    </>
  );
}

/** Início do mês anterior ao da data (AAAA-MM-01). */
function previousMonthStart(today: string) {
  const [year, month] = today.split("-").map(Number);
  const prev = month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
  return `${prev}-01`;
}

async function TeamRanking() {
  const { membership } = await requireOrg();
  const org = membership.organizationId;
  const perms = membership.permissions;
  const showSales = can(perms, "pedidos.ver");
  const showProduction = can(perms, "pcp.ver");
  const showMoney = showSales && can(perms, "financeiro.ver");
  if (!showSales && !showProduction) return null;

  // Horário de Brasília (sem horário de verão desde 2019).
  const at = (day: string) => `${day}T00:00:00-03:00`;
  const today = todayIso();
  const monthStart = at(`${today.slice(0, 7)}-01`);
  const lastMonthStart = at(previousMonthStart(today));
  const supabase = await createClient();
  const none = Promise.resolve({ data: null });

  const nextDay = at(addDays(today, 1));
  // Somas no banco (a API devolve no máximo 1000 linhas); ele já esconde os R$ de quem
  // não vê o financeiro. Pedidos da Shopee não contam como venda de ninguém.
  const ranking = (from: string, to: string) =>
    supabase.rpc("team_ranking", { p_org: org, p_from: from, p_to: to });
  const [membersRes, todayRes, monthRes, lastMonthRes, ratesRes] = await Promise.all([
    supabase
      .from("organization_members")
      .select("user_id, profiles(full_name), organization_roles(name)")
      .eq("organization_id", org)
      .eq("active", true),
    ranking(at(today), nextDay),
    ranking(monthStart, nextDay),
    ranking(lastMonthStart, monthStart),
    showMoney
      ? supabase.from("seller_commissions").select("user_id, rate").eq("organization_id", org)
      : none,
  ]);
  const failed = [membersRes, todayRes, monthRes, lastMonthRes].find((r) => r.error);
  if (failed?.error) {
    console.error("[inicio] ranking indisponível", failed.error.message);
    // Zeros pareceriam o resultado real: melhor dizer que não carregou.
    return (
      <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
        Não foi possível carregar o ranking da equipe agora. Recarregue a página em instantes.
      </p>
    );
  }

  const members = (membersRes.data ?? [])
    .filter((m) => m.profiles)
    .map((m) => ({
      userId: m.user_id,
      name: m.profiles?.full_name ?? "",
      role: m.organization_roles?.name ?? null,
    }));
  const rates = new Map((ratesRes.data ?? []).map((r) => [r.user_id, Number(r.rate)]));
  const stats = (res: typeof todayRes) =>
    rankingFromTotals(members, res.data ?? [], rates, showMoney);
  const monthName = (iso: string) => {
    const name = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: TIME_ZONE }).format(
      new Date(iso),
    );
    return name.charAt(0).toUpperCase() + name.slice(1);
  };

  return (
    <TeamRankingTable
      periods={[
        { key: "hoje", label: "Hoje", rows: stats(todayRes) },
        { key: "mes", label: monthName(monthStart), rows: stats(monthRes) },
        { key: "mes-passado", label: monthName(lastMonthStart), rows: stats(lastMonthRes) },
      ]}
      showSales={showSales}
      showMoney={showMoney}
      showProduction={showProduction}
    />
  );
}

/** Follow-ups de hoje e atrasados: os da pessoa e a fila da equipe (o RLS limita o resto). */
async function MyFollowUps() {
  const { session, membership } = await requireOrg();
  if (!can(membership.permissions, ["crm.ver", "pedidos.gerenciar", "cadastros.gerenciar"])) {
    return null;
  }
  const today = todayIso();
  // Fim do dia em São Paulo.
  const endOfToday = `${addDays(today, 1)}T00:00:00-03:00`;
  const startOfToday = new Date(`${today}T00:00:00-03:00`);
  const supabase = await createClient();
  const { data, error, count } = await supabase
    .from("customer_tasks")
    .select("id, title, kind, due_at, assigned_to, customer_id, customers(name)", {
      count: "exact",
    })
    .eq("organization_id", membership.organizationId)
    .eq("status", "aberta")
    .lt("due_at", endOfToday)
    .or(`assigned_to.is.null,assigned_to.eq.${session.id}`)
    .order("due_at")
    .limit(8);
  if (error) return <LoadError what="os follow-ups" />;
  const tasks = data ?? [];
  return (
    <Card title={`Meus follow-ups${count ? ` (${count})` : ""}`}>
      {tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada para hoje. Bom trabalho!</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {tasks.map((t) => {
            const late = new Date(t.due_at) < startOfToday;
            return (
              <li key={t.id}>
                <Link
                  href={`/cadastros/clientes/${t.customer_id}`}
                  className="flex min-h-11 items-center justify-between gap-3 p-3 hover:bg-muted/50"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{t.title}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {t.customers?.name ?? "Cliente"} ·{" "}
                      {TASK_KIND_LABELS[t.kind as TaskKind] ?? t.kind}
                      {t.assigned_to ? "" : " · fila da equipe"}
                    </p>
                  </div>
                  {late ? (
                    <span className="shrink-0 text-xs font-medium text-destructive">Atrasado</span>
                  ) : (
                    <span className="shrink-0 text-xs text-muted-foreground">Hoje</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
