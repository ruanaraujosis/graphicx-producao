import { AlertTriangle, RotateCcw } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, ListSkeleton } from "@/components/kit/back-link";
import { ChannelBadge } from "@/components/kit/channel-badge";
import { Pill } from "@/components/kit/data-list";
import { PageHeader } from "@/components/kit/page-header";
import { FilesPanel } from "@/components/files/files-panel";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { isRfvLabel, RFV_LABEL_HINTS, RFV_LABEL_NAMES } from "@/lib/crm/rfv";
import { formatDocument, formatPhone } from "@/lib/documents";
import { formatCurrency, formatDateTime, formatPercent } from "@/lib/format";
import { daysBetween, todayIso } from "@/lib/orders/deadline";
import { STATUS_LABELS, type OrderStatus } from "@/lib/orders/status";
import { createClient } from "@/lib/supabase/server";
import { loadTimeline } from "../crm-actions";
import { CustomerFormDialog, type CustomerRow } from "../customer-form";
import {
  CONSENT_CHANNEL_LABELS,
  CONSENT_CHANNELS,
  CONSENT_SOURCE_LABELS,
  type ConsentChannel,
} from "../crm-schema";
import { loadTeamOptions } from "../team";
import {
  ConsentDialog,
  ContactDialog,
  DeleteContactButton,
  ReferralEditor,
  type ContactRow,
} from "./crm-panels";
import { FollowUpsPanel, type TaskRow } from "./follow-ups";
import { CustomerTimeline } from "./timeline";

export const metadata = { title: "Cliente" };

export default function ClientePage({ params }: PageProps<"/cadastros/clientes/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/cadastros/clientes" label="Clientes" />
      <Suspense fallback={<ListSkeleton />}>
        <Cliente params={params} />
      </Suspense>
    </div>
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pedidos que podem ser refeitos: já entregues ao cliente. */
const REORDERABLE: readonly OrderStatus[] = ["entregue", "vendido"];

/** "2026-12-20" → "20/12/2026", sem passar por fuso horário. */
const isoDate = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
const shortDate = (d: string) => isoDate(d).slice(0, 5);

type OrderRow = {
  id: string;
  number: number;
  status: OrderStatus;
  total: number;
  created_at: string;
  reorder_of_id: string | null;
};

async function Cliente({ params }: { params: PageProps<"/cadastros/clientes/[id]">["params"] }) {
  const { session, membership } = await requireOrg(["cadastros.ver", "pedidos.ver", "crm.ver"]);
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const org = membership.organizationId;
  const canManage = can(membership.permissions, [
    "cadastros.gerenciar",
    "pedidos.gerenciar",
    "crm.gerenciar",
  ]);

  const supabase = await createClient();
  const { data: customer, error } = await supabase
    .from("customers")
    .select(
      "id, person_type, name, legal_name, document, email, phone, whatsapp, origin, cep, street, number, complement, district, city, state, notes, active, anonymized_at, tags, owner_id, referred_by_customer_id, default_payment_terms_days, default_discount_pct",
    )
    .eq("id", id)
    .eq("organization_id", org)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o cliente: ${error.message}`);
  if (!customer) notFound();

  const [team, timeline, contactsRes, statusRes, historyRes, referrerRes, referredRes] =
    await Promise.all([
      loadTeamOptions(org),
      loadTimeline(id, null),
      supabase
        .from("customer_contacts")
        .select("id, name, role, email, phone, whatsapp, is_primary, notes")
        .eq("customer_id", id)
        .eq("organization_id", org)
        .order("is_primary", { ascending: false })
        .order("name"),
      supabase
        .from("customer_consent_status")
        .select("channel, granted, source, recorded_at")
        .eq("customer_id", id)
        .eq("organization_id", org),
      supabase
        .from("customer_consents")
        .select("id, channel, granted, source, contact_id, recorded_by, recorded_at")
        .eq("customer_id", id)
        .eq("organization_id", org)
        .order("recorded_at", { ascending: false })
        .limit(20),
      customer.referred_by_customer_id
        ? supabase
            .from("customers")
            .select("id, name")
            .eq("id", customer.referred_by_customer_id)
            .eq("organization_id", org)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      supabase
        .from("customers")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", org)
        .eq("referred_by_customer_id", id),
    ]);
  for (const res of [contactsRes, statusRes, historyRes, referrerRes, referredRes]) {
    if (res.error) throw new Error(`Falha ao carregar o cliente: ${res.error.message}`);
  }

  const perms = membership.permissions;
  const canSummary = can(perms, ["pedidos.ver", "crm.ver"]);
  const canOrders = can(perms, "pedidos.ver");
  // As contas são achadas pelos pedidos do cliente: sem ler pedidos, a lista viria vazia.
  const canFinance = can(perms, "financeiro.ver") && canOrders;
  const canReorder = can(perms, "pedidos.gerenciar") && !customer.anonymized_at;
  const taskColumns =
    "id, kind, title, notes, assigned_to, due_at, status, source, contact_id, completed_at, orders(number, quote_valid_until)";
  const [
    summaryRes,
    ordersRes,
    receivablesRes,
    openTasksRes,
    closedTasksRes,
    templatesRes,
    forecastsRes,
    rfvRes,
  ] = await Promise.all([
    canSummary
      ? supabase.rpc("customer_summary", { p_customer: id }).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    canOrders
      ? supabase
          .from("orders")
          .select("id, number, status, total, created_at, reorder_of_id")
          .eq("organization_id", org)
          .eq("customer_id", id)
          .order("created_at", { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [], error: null }),
    canFinance
      ? supabase
          .from("receivables")
          .select("id, description, gross, due_date, orders!inner(customer_id)")
          .eq("organization_id", org)
          .eq("orders.customer_id", id)
          .eq("status", "aberto")
          .order("due_date")
          .limit(50)
      : Promise.resolve({ data: [], error: null }),
    // Follow-ups: o RLS mostra os da pessoa, os que ela criou e a fila da equipe.
    supabase
      .from("customer_tasks")
      .select(taskColumns)
      .eq("organization_id", org)
      .eq("customer_id", id)
      .eq("status", "aberta")
      .order("due_at")
      .limit(50),
    supabase
      .from("customer_tasks")
      .select(taskColumns)
      .eq("organization_id", org)
      .eq("customer_id", id)
      .neq("status", "aberta")
      .order("completed_at", { ascending: false })
      .limit(10),
    supabase
      .from("message_templates")
      .select("id, name, body")
      .eq("organization_id", org)
      .eq("channel", "whatsapp")
      .order("name"),
    // Recompra prevista por categoria (calculada pela rotina diária). É histórico de compra:
    // só para quem vê o resumo.
    canSummary
      ? supabase
          .from("customer_repurchase_forecasts")
          .select("next_expected_on, avg_interval_days, product_categories(name)")
          .eq("organization_id", org)
          .eq("customer_id", id)
          .order("next_expected_on")
          .limit(5)
      : Promise.resolve({ data: [], error: null }),
    // Classificação RFV: a nota de valor só vem para quem vê o financeiro (o banco decide).
    canSummary
      ? supabase.rpc("customer_rfv", { p_customer: id }).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  for (const res of [
    summaryRes,
    ordersRes,
    receivablesRes,
    openTasksRes,
    closedTasksRes,
    templatesRes,
    forecastsRes,
    rfvRes,
  ]) {
    if (res.error) throw new Error(`Falha ao carregar o cliente: ${res.error.message}`);
  }
  const summary = summaryRes.data;
  const orders = (ordersRes.data ?? []) as OrderRow[];
  const receivables = receivablesRes.data ?? [];
  const today = todayIso();
  const tasks: TaskRow[] = [...(openTasksRes.data ?? []), ...(closedTasksRes.data ?? [])].map(
    ({ orders: order, ...t }) => ({
      ...t,
      order_number: order?.number ?? null,
      quote_valid_until: order?.quote_valid_until ?? null,
    }),
  );

  // Pedidos com arte aprovada: referência ao refazer.
  const approvedArt = new Set<string>();
  if (orders.length > 0) {
    const { data: arts, error: artError } = await supabase
      .from("art_versions")
      .select("order_id")
      .eq("organization_id", org)
      .eq("status", "aprovada")
      .in(
        "order_id",
        orders.map((o) => o.id),
      );
    if (artError) throw new Error(`Falha ao carregar as artes: ${artError.message}`);
    for (const a of arts ?? []) approvedArt.add(a.order_id);
  }
  const forecasts = (forecastsRes.data ?? []).flatMap((f) =>
    f.product_categories
      ? [
          {
            category: f.product_categories.name,
            next_expected_on: f.next_expected_on,
            avg_interval_days: f.avg_interval_days,
          },
        ]
      : [],
  );
  const rfv =
    rfvRes.data && isRfvLabel(rfvRes.data.label)
      ? { ...rfvRes.data, label: rfvRes.data.label }
      : null;
  const lastPurchaseDays = summary?.last_purchase_at
    ? daysBetween(todayIsoOf(summary.last_purchase_at), today)
    : null;

  const contacts = (contactsRes.data ?? []) as ContactRow[];
  const people = new Map(team.map((t) => [t.value, t.label]));
  const contactNames = new Map(contacts.map((c) => [c.id, c.name]));
  const status = new Map((statusRes.data ?? []).map((s) => [s.channel as ConsentChannel, s]));
  const anonymized = Boolean(customer.anonymized_at);
  const editable = canManage && !anonymized;
  const ownerName = customer.owner_id
    ? (people.get(customer.owner_id) ?? "Pessoa fora da equipe")
    : null;
  const referrer = referrerRes.data;

  return (
    <>
      <PageHeader
        title={customer.name}
        description={
          [
            customer.person_type === "pj" ? "Pessoa jurídica" : "Pessoa física",
            formatDocument(customer.document),
            customer.city ? `${customer.city}/${customer.state ?? ""}` : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined
        }
        actions={
          editable ? (
            <CustomerFormDialog
              customer={customer as CustomerRow}
              owners={
                can(membership.permissions, ["crm.gerenciar", "cadastros.gerenciar"])
                  ? team
                  : undefined
              }
            />
          ) : undefined
        }
      />

      <div className="flex flex-wrap gap-2">
        <ChannelBadge channel={customer.origin} />
        {anonymized ? (
          <Pill>Anonimizado</Pill>
        ) : (
          !customer.active && <Pill tone="warning">Inativo</Pill>
        )}
        {customer.tags.map((t) => (
          <Pill key={t}>{t}</Pill>
        ))}
      </div>

      {summary && (summary.overdue_count ?? 0) > 0 && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p className="text-sm">
            <strong>Cliente com conta vencida.</strong>{" "}
            {summary.overdue_count === 1
              ? "1 conta vencida"
              : `${summary.overdue_count} contas vencidas`}{" "}
            somando {formatCurrency(Number(summary.overdue_total ?? 0))}
            {summary.oldest_due ? `, a mais antiga desde ${isoDate(summary.oldest_due)}` : ""}.
          </p>
        </div>
      )}

      {summary && (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Total comprado" value={formatCurrency(Number(summary.total_bought))} />
          <Stat label="Ticket médio" value={formatCurrency(Number(summary.avg_ticket))} />
          <Stat label="Pedidos" value={String(summary.orders_count)} />
          <Stat
            label="Última compra"
            value={
              summary.last_purchase_at
                ? lastPurchaseDays === 0
                  ? "Hoje"
                  : `Há ${lastPurchaseDays} dia${lastPurchaseDays === 1 ? "" : "s"}`
                : "Nunca"
            }
          />
          <Stat label="Orçamentos em aberto" value={String(summary.open_quotes)} />
        </dl>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Relacionamento">
          <dl className="grid gap-3 text-sm">
            <Item label="Responsável pela carteira">{ownerName ?? "Sem responsável"}</Item>
            <Item label="WhatsApp e telefone">
              {[formatPhone(customer.whatsapp), formatPhone(customer.phone)]
                .filter(Boolean)
                .join(" · ") || "—"}
            </Item>
            <Item label="E-mail">{customer.email ?? "—"}</Item>
            <Item
              label="Indicado por"
              action={
                editable ? <ReferralEditor customerId={id} current={referrer ?? null} /> : undefined
              }
            >
              {referrer ? (
                <Link
                  href={`/cadastros/clientes/${referrer.id}`}
                  className="underline-offset-4 hover:underline"
                >
                  {referrer.name}
                </Link>
              ) : (
                "—"
              )}
            </Item>
            {canSummary && (
              <Item label="Próxima compra prevista">
                {forecasts.length > 0 ? (
                  <ul className="flex flex-col gap-1">
                    {forecasts.map((f) => (
                      <li key={f.category}>
                        {f.category}, por volta de {shortDate(f.next_expected_on)}
                        <span className="text-muted-foreground">
                          {" "}
                          (compra a cada {f.avg_interval_days} dias
                          {f.next_expected_on < today ? ", já passou" : ""})
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  "Sem histórico suficiente"
                )}
              </Item>
            )}
            {canSummary && (
              <Item label="Classificação RFV">
                {rfv ? (
                  <span className="flex flex-col gap-1">
                    <span>
                      <Pill>{RFV_LABEL_NAMES[rfv.label]}</Pill>{" "}
                      <span className="text-muted-foreground">{RFV_LABEL_HINTS[rfv.label]}</span>
                    </span>
                    <span className="text-muted-foreground">
                      Recência {rfv.recency_score}, frequência {rfv.frequency_score}
                      {rfv.monetary_score !== null ? `, valor ${rfv.monetary_score}` : ""} (de 1 a
                      5, últimos 12 meses; atualizado em {formatDateTime(rfv.computed_at)})
                    </span>
                  </span>
                ) : (
                  "Sem compras nos últimos 12 meses"
                )}
              </Item>
            )}
            <Item label="Clientes que indicou">{String(referredRes.count ?? 0)}</Item>
            <Item label="Prazo para pagar">
              {customer.default_payment_terms_days > 0
                ? `${customer.default_payment_terms_days} dias`
                : "À vista"}
            </Item>
            <Item label="Desconto padrão">
              {Number(customer.default_discount_pct) > 0
                ? formatPercent(Number(customer.default_discount_pct))
                : "Sem desconto"}
            </Item>
          </dl>
        </Section>

        <Section
          title="Comunicação (ofertas)"
          description="O que o cliente aceitou receber. Avisos do próprio pedido, como arte pronta ou entrega, não dependem disso."
        >
          <ul className="divide-y rounded-xl border">
            {CONSENT_CHANNELS.map((channel) => {
              const s = status.get(channel);
              return (
                <li key={channel} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="font-medium">{CONSENT_CHANNEL_LABELS[channel]}</p>
                    <p className="text-xs text-muted-foreground">
                      {s?.recorded_at
                        ? `${CONSENT_SOURCE_LABELS[s.source as keyof typeof CONSENT_SOURCE_LABELS] ?? ""} · ${formatDateTime(s.recorded_at)}`
                        : "Sem registro"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {s ? (
                      s.granted ? (
                        <Pill tone="success">Aceita</Pill>
                      ) : (
                        <Pill tone="warning">Não aceita</Pill>
                      )
                    ) : (
                      <Pill>Não perguntado</Pill>
                    )}
                    {editable && (
                      <ConsentDialog customerId={id} channel={channel} contacts={contacts} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {(historyRes.data ?? []).length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer py-2 text-muted-foreground">
                Histórico de registros
              </summary>
              <ul className="mt-2 flex flex-col gap-2">
                {(historyRes.data ?? []).map((h) => (
                  <li key={h.id} className="text-xs text-muted-foreground">
                    {formatDateTime(h.recorded_at)} ·{" "}
                    {CONSENT_CHANNEL_LABELS[h.channel as ConsentChannel]}:{" "}
                    {h.granted ? "aceitou" : "recusou"} (
                    {CONSENT_SOURCE_LABELS[h.source as keyof typeof CONSENT_SOURCE_LABELS]})
                    {h.contact_id && contactNames.get(h.contact_id)
                      ? ` · por ${contactNames.get(h.contact_id)}`
                      : ""}
                    {h.recorded_by && people.get(h.recorded_by)
                      ? ` · gravado por ${people.get(h.recorded_by)}`
                      : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Section>
      </div>

      <Tabs defaultValue="linha" className="gap-4">
        <TabsList className="h-auto w-full flex-wrap justify-start md:w-fit">
          <TabsTrigger value="linha">Linha do tempo</TabsTrigger>
          <TabsTrigger value="followups">
            Follow-ups
            {tasks.some((t) => t.status === "aberta")
              ? ` (${tasks.filter((t) => t.status === "aberta").length})`
              : ""}
          </TabsTrigger>
          {canOrders && <TabsTrigger value="pedidos">Pedidos e orçamentos</TabsTrigger>}
          {canFinance && <TabsTrigger value="contas">Contas em aberto</TabsTrigger>}
          {can(perms, "arquivos.ver") && <TabsTrigger value="arquivos">Arquivos</TabsTrigger>}
          <TabsTrigger value="contatos">Contatos</TabsTrigger>
        </TabsList>

        <TabsContent value="followups">
          <Section
            title="Follow-ups"
            description="Próximos contatos com o cliente. Você vê os seus, os que criou e a fila da equipe."
          >
            <FollowUpsPanel
              customerId={id}
              customerName={customer.name}
              customerWhatsapp={customer.whatsapp}
              organizationName={membership.name}
              tasks={tasks}
              contacts={contacts.map((c) => ({ id: c.id, name: c.name, whatsapp: c.whatsapp }))}
              templates={templatesRes.data ?? []}
              team={team}
              canWrite={editable}
              canAssignOthers={can(perms, "crm.gerenciar")}
              currentUserId={session.id}
              whatsappRefused={status.get("whatsapp")?.granted === false}
              today={today}
            />
          </Section>
        </TabsContent>

        <TabsContent value="linha">
          <Section
            title="Linha do tempo"
            description="Pedidos, artes, propostas, anotações, follow-ups concluídos e consentimentos, do mais recente ao mais antigo."
          >
            <CustomerTimeline
              customerId={id}
              initial={timeline}
              people={Object.fromEntries(people)}
              contacts={contacts.map((c) => ({ id: c.id, name: c.name }))}
              canWrite={editable}
              canDelete={can(perms, "crm.gerenciar") && !anonymized}
              currentUserId={session.id}
            />
          </Section>
        </TabsContent>

        {canOrders && (
          <TabsContent value="pedidos">
            <Section title="Pedidos e orçamentos" description="Os 20 mais recentes.">
              {orders.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum pedido ainda.</p>
              ) : (
                <ul className="divide-y rounded-xl border">
                  {orders.map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3 p-3">
                      <div className="min-w-0">
                        <Link
                          href={`/pedidos/${o.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {o.status === "orcamento" ? "Orçamento" : "Pedido"} #{o.number}
                        </Link>
                        <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                          <span>{formatDateTime(o.created_at)}</span>
                          <span>{formatCurrency(Number(o.total))}</span>
                          {approvedArt.has(o.id) && <span>Arte aprovada</span>}
                          {o.reorder_of_id && <span>Refeito</span>}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Pill tone={o.status === "cancelado" ? "danger" : "muted"}>
                          {STATUS_LABELS[o.status]}
                        </Pill>
                        {canReorder && REORDERABLE.includes(o.status) && (
                          <Button
                            asChild
                            variant="outline"
                            size="sm"
                            className="min-h-11 md:min-h-8"
                          >
                            <Link
                              href={`/pedidos/novo?refazer=${o.id}`}
                              aria-label={`Refazer o pedido #${o.number}`}
                            >
                              <RotateCcw aria-hidden />
                              Refazer
                            </Link>
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </TabsContent>
        )}

        {canFinance && (
          <TabsContent value="contas">
            <Section title="Contas em aberto">
              {receivables.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma conta em aberto.</p>
              ) : (
                <ul className="divide-y rounded-xl border">
                  {receivables.map((r) => {
                    const late = r.due_date < today;
                    return (
                      <li key={r.id} className="flex items-center justify-between gap-3 p-3">
                        <div className="min-w-0">
                          <p className="truncate font-medium">{r.description}</p>
                          <p className="text-sm text-muted-foreground">
                            Vence em {isoDate(r.due_date)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {late && <Pill tone="danger">Vencida</Pill>}
                          <span className="font-medium tabular-nums">
                            {formatCurrency(Number(r.gross))}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>
          </TabsContent>
        )}

        {can(perms, "arquivos.ver") && (
          <TabsContent value="arquivos">
            <FilesPanel organizationId={org} permissions={perms} links={{ customerId: id }} />
          </TabsContent>
        )}

        <TabsContent value="contatos">
          <Section
            title="Contatos"
            description="Pessoas que falam pelo cliente: compras, financeiro, marketing."
            actions={editable ? <ContactDialog customerId={id} /> : undefined}
          >
            {contacts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum contato além do cadastro.</p>
            ) : (
              <ul className="divide-y rounded-xl border">
                {contacts.map((c) => (
                  <li key={c.id} className="flex items-start justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium">
                        {c.name}
                        {c.is_primary && <Pill tone="success">Principal</Pill>}
                        {c.role && <Pill>{c.role}</Pill>}
                      </p>
                      <p className="truncate text-sm text-muted-foreground">
                        {[formatPhone(c.whatsapp), formatPhone(c.phone), c.email]
                          .filter(Boolean)
                          .join(" · ") || "Sem telefone nem e-mail"}
                      </p>
                      {c.notes && <p className="mt-1 text-xs text-muted-foreground">{c.notes}</p>}
                    </div>
                    {editable && (
                      <div className="flex shrink-0 gap-1">
                        <ContactDialog customerId={id} contact={c} />
                        <DeleteContactButton customerId={id} contact={c} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </TabsContent>
      </Tabs>
    </>
  );
}

/** Data de um instante em São Paulo ("2026-12-20"). */
function todayIsoOf(value: string) {
  return todayIso(new Date(value));
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border bg-card p-3 shadow-sm">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
    </div>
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
    <section className="rounded-2xl border bg-card p-4 shadow-sm md:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function Item({
  label,
  action,
  children,
}: {
  label: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="break-words">{children}</dd>
      </div>
      {action}
    </div>
  );
}
