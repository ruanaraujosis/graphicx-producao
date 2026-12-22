import {
  FileText,
  History,
  MessageCircle,
  Paperclip,
  Pencil,
  Phone,
  Printer,
  RotateCcw,
  Tag,
} from "lucide-react";
import { FilesPanel } from "@/components/files/files-panel";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { cn } from "cn";
import { BackLink, ListSkeleton } from "@/components/kit/back-link";
import { ChannelBadge } from "@/components/kit/channel-badge";
import { Pill } from "@/components/kit/data-list";
import { DueBadge, StatusPill } from "@/components/kit/order-badges";
import { Button } from "@/components/ui/button";
import { ART_BUCKET, formatBytes } from "@/lib/art/files";
import { parsePins } from "@/lib/art/pins";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { digits, formatPhone } from "@/lib/documents";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { todayIso } from "@/lib/orders/deadline";
import { auditPeople, formatAudit } from "@/lib/orders/audit-format";
import { formatDuration, hasSla, slaInputOf } from "@/lib/orders/sla";
import { loadSlaConfig } from "@/lib/orders/sla-config";
import { orderStages } from "@/lib/orders/stages";
import { SlaBadge, SlaConfigProvider } from "@/components/kit/sla-badge";
import {
  STATUS_LABELS,
  STOCK_STATE_LABELS,
  isBefore,
  orderNumber,
  type OrderStatus,
} from "@/lib/orders/status";
import { orderQrPng, orderUrl } from "@/lib/orders/qrcode";
import { SaleReversal } from "../../vendas/sale-reversal";
import { formatMeasure } from "@/lib/orders/service-order";
import { OrderQrDialog } from "./order-qr-dialog";
import { ProofPins } from "./proof-pins";
import { ShopeeInvoice } from "./shopee-invoice";
import { ShopeeShipping } from "./shopee-shipping";
import { QuoteBox, type QuoteVersionView } from "./quote-box";
import { isQuoteLinkState } from "@/lib/orders/quote";
import { SHOPEE_STATUS_LABELS } from "@/lib/marketplaces/shopee/labels";
import { createClient } from "@/lib/supabase/server";
import {
  ArtLinkBox,
  ArtUploadButton,
  AssigneePicker,
  CommentForm,
  DownloadButton,
  StatusActions,
} from "./order-client";

export const metadata = { title: "Pedido" };

type Params = PageProps<"/pedidos/[id]">["params"];

export default function PedidoPage({ params }: PageProps<"/pedidos/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/pedidos" label="Pedidos" />
      <Suspense fallback={<ListSkeleton />}>
        <Pedido params={params} />
      </Suspense>
    </div>
  );
}

const VERSION_STATUS = {
  pendente: { label: "Aguardando o cliente", tone: "warning" },
  aprovada: { label: "Aprovada", tone: "success" },
  alteracao: { label: "Alteração pedida", tone: "danger" },
  substituida: { label: "Substituída", tone: "muted" },
} as const;

async function Pedido({ params }: { params: Params }) {
  const { id } = await params;
  const { session, membership } = await requireOrg([
    "pedidos.ver",
    "artes.ver",
    "pcp.ver",
    "expedicao.ver",
  ]);
  const perms = membership.permissions;
  const supabase = await createClient();

  const { data: order } = await supabase
    .from("orders")
    .select(
      "id, number, status, channel, kind, customer_id, customer_name, customer_phone, needs_art, due_date, subtotal, discount, shipping, total, notes, internal_notes, tracking_code, cancel_reason, quote_valid_until, quote_terms, quote_sent_at, created_at, confirmed_at, finished_at, sla_due_at, sla_paused_seconds, sla_paused_since, assignee_id, external_id, shop_id, external_status, ship_by_at, package_number, channel_fee, shipment_arranged_at, chat_sent_at, reorder_of_id, payment_terms_days, marketplace_shops(name), payment_methods(name), order_items(id, description, quantity, unit_price, width_cm, height_cm, finishing, stock_state, position, variant_id, product_variants(sku))",
    )
    .eq("id", id)
    .eq("organization_id", membership.organizationId)
    .maybeSingle();
  if (!order) notFound();

  const canSeeArt = can(perms, ["pedidos.ver", "artes.ver", "pcp.ver"]);
  const [eventsRes, linkRes, filesRes, versionsRes, reviewsRes] = await Promise.all([
    supabase
      .from("order_events")
      .select(
        "id, type, from_status, to_status, message, actor_id, actor_label, created_at, subject_id, attachment_path, attachment_name, attachment_size",
      )
      .eq("order_id", id)
      .order("created_at", { ascending: false })
      .limit(300),
    // O token do link do cliente só vai para quem gerencia (o RLS confere de novo).
    can(perms, ["pedidos.gerenciar", "artes.gerenciar"])
      ? supabase
          .from("art_links")
          .select("id, token, expires_at")
          .eq("order_id", id)
          .is("revoked_at", null)
          .gt("expires_at", new Date().toISOString())
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    canSeeArt
      ? supabase
          .from("art_files")
          .select("id, path, file_name, size_bytes, uploaded_by, created_at")
          .eq("order_id", id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    canSeeArt
      ? supabase
          .from("art_versions")
          .select(
            "id, version, proof_path, proof_mime, final_path, final_name, note, status, created_at, reviewed_at",
          )
          .eq("order_id", id)
          .order("version", { ascending: false })
      : Promise.resolve({ data: [] }),
    canSeeArt
      ? supabase
          .from("art_reviews")
          .select("id, version_id, decision, comment, pins, reviewer_name, created_at")
          .eq("order_id", id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const events = eventsRes.data ?? [];

  // Proposta do orçamento: versões, respostas do cliente, link atual e situação.
  const canSeeQuote = can(perms, "pedidos.ver");
  const [quoteVersionsRes, quoteResponsesRes, quoteLinkRes, quoteStateRes] = canSeeQuote
    ? await Promise.all([
        supabase
          .from("quote_versions")
          .select("id, version, total, valid_until, created_at")
          .eq("order_id", id)
          .order("version", { ascending: false }),
        supabase
          .from("quote_responses")
          .select("id, version_id, decision, comment, responder_name, created_at")
          .eq("order_id", id)
          .order("created_at", { ascending: true }),
        can(perms, "pedidos.gerenciar")
          ? supabase
              .from("quote_links")
              .select("token")
              .eq("order_id", id)
              .is("revoked_at", null)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null }),
        supabase.rpc("quote_status", { p_order: id }),
      ])
    : [{ data: [] }, { data: [] }, { data: null }, { data: null }];
  const quoteVersions: QuoteVersionView[] = (quoteVersionsRes.data ?? []).map((v) => ({
    id: v.id,
    version: v.version,
    total: v.total,
    validUntil: v.valid_until,
    createdAt: v.created_at,
    responses: (quoteResponsesRes.data ?? [])
      .filter((r) => r.version_id === v.id)
      .map((r) => ({
        id: r.id,
        decision: r.decision,
        comment: r.comment,
        name: r.responder_name,
        at: r.created_at,
      })),
  }));
  const quoteState = isQuoteLinkState(quoteStateRes.data) ? quoteStateRes.data : null;
  const versions = versionsRes.data ?? [];
  const files = filesRes.data ?? [];
  const reviews = reviewsRes.data ?? [];

  // Equipe (para o responsável), alterações (só quem administra) e anexos.
  const [teamRes, auditRes, slaConfig] = await Promise.all([
    supabase
      .from("organization_members")
      .select("user_id, profiles(full_name)")
      .eq("organization_id", membership.organizationId),
    membership.isAdmin
      ? supabase.rpc("order_audit", { p_order: id })
      : Promise.resolve({ data: null }),
    loadSlaConfig(supabase, membership.organizationId),
  ]);
  const team = (teamRes.data ?? [])
    .map((m) => ({ id: m.user_id, name: m.profiles?.full_name ?? "Sem nome" }))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const auditRows = auditRes.data ?? [];

  // Nomes de quem agiu na linha do tempo e nas alterações.
  const nameById = new Map(team.map((p) => [p.id, p.name]));
  const missing = [
    ...new Set([...events.flatMap((e) => [e.actor_id, e.subject_id]), ...auditPeople(auditRows)]),
  ].filter((x): x is string => !!x && !nameById.has(x));
  if (missing.length) {
    const { data: people } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", missing);
    for (const p of people ?? []) nameById.set(p.id, p.full_name);
  }
  const audit = formatAudit(auditRows, nameById);
  const stages = orderStages(events, new Date());

  const attachmentPaths = events.map((e) => e.attachment_path).filter((x): x is string => !!x);
  const { data: signedAttachments } = attachmentPaths.length
    ? await supabase.storage.from(ART_BUCKET).createSignedUrls(attachmentPaths, 60 * 60)
    : { data: [] };
  const attachmentUrl = new Map((signedAttachments ?? []).map((a) => [a.path, a.signedUrl]));

  // Miniaturas das provas (URLs temporárias).
  const imagePaths = versions
    .filter((v) => v.proof_mime.startsWith("image/"))
    .map((v) => v.proof_path);
  const { data: signed } = imagePaths.length
    ? await supabase.storage.from(ART_BUCKET).createSignedUrls(imagePaths, 60 * 60)
    : { data: [] };
  const urlByPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));

  const items = [...order.order_items].sort((a, b) => a.position - b.position);
  const status = order.status as OrderStatus;
  const canManageOrder = can(perms, "pedidos.gerenciar");
  const canManageArt = can(perms, "artes.gerenciar");
  const canLink = can(perms, ["pedidos.gerenciar", "artes.gerenciar"]);
  const editable =
    canManageOrder && !["enviado", "entregue", "cancelado", "vendido"].includes(status);
  // Provas só antes da impressão (o banco recusa depois).
  const artStage =
    status !== "orcamento" && status !== "cancelado" && isBefore(status, "em_impressao");
  const phone = order.customer_phone ? digits(order.customer_phone) : "";
  const qrPng = await orderQrPng(order.id);

  // NF-e anexada (Shopee): a gráfica emite fora e anexa o XML.
  const { data: invoice } =
    order.channel === "shopee"
      ? await supabase
          .from("order_invoices")
          .select("number, series, access_key, status, error")
          .eq("order_id", order.id)
          .maybeSingle()
      : { data: null };

  // Venda concluída: cancelar/devolver (quanto de cada item já voltou).
  const canReverse =
    order.kind === "venda" && status === "vendido" && can(perms, "pedidos.cancelar");
  const returned = new Map<string, number>();
  if (canReverse) {
    const { data: back } = await supabase
      .from("order_return_items")
      .select("order_item_id, quantity")
      .in(
        "order_item_id",
        order.order_items.map((i) => i.id),
      );
    for (const r of back ?? [])
      returned.set(r.order_item_id, (returned.get(r.order_item_id) ?? 0) + r.quantity);
  }

  // Pedido refeito: número do pedido de origem (a arte aprovada fica lá).
  let reorderFrom: { id: string; number: number } | null = null;
  if (order.reorder_of_id) {
    const { data: from, error: fromError } = await supabase
      .from("orders")
      .select("id, number")
      .eq("id", order.reorder_of_id)
      .eq("organization_id", membership.organizationId)
      .maybeSingle();
    if (fromError) throw new Error(`Falha ao ler o pedido de origem: ${fromError.message}`);
    reorderFrom = from;
  }
  const canReorder = canManageOrder && (status === "entregue" || status === "vendido");

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="font-heading text-2xl font-bold tracking-tight">
            Pedido {orderNumber(order.number)}
            <span className="font-normal text-muted-foreground"> · {order.customer_name}</span>
          </h1>
          <div className="flex flex-wrap gap-1.5">
            <StatusPill status={status} />
            <DueBadge due={order.due_date} status={status} today={todayIso()} />
            {hasSla(order.kind, status) && (
              <SlaConfigProvider config={slaConfig}>
                <SlaBadge order={slaInputOf(order)} />
              </SlaConfigProvider>
            )}
            <ChannelBadge channel={order.channel} />
            {order.needs_art ? <Pill tone="info">Com arte</Pill> : <Pill>Sem arte</Pill>}
          </div>
          {order.cancel_reason && (
            <p className="text-sm text-destructive">Cancelado: {order.cancel_reason}</p>
          )}
          {reorderFrom && (
            <p className="text-sm text-muted-foreground">
              Refeito do{" "}
              <Link
                href={`/pedidos/${reorderFrom.id}`}
                className="font-medium text-foreground underline underline-offset-4"
              >
                pedido {orderNumber(reorderFrom.number)}
              </Link>
              : use a arte aprovada de lá como referência.
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <OrderQrDialog
            orderId={order.id}
            label={orderNumber(order.number)}
            png={qrPng}
            url={orderUrl(order.id)}
          />
          {status !== "cancelado" && status !== "orcamento" && (
            <Button variant="outline" asChild>
              <a
                href={
                  // Etiqueta oficial só para pedido que veio da Shopee; os outros usam o modelo da gráfica.
                  order.external_id && order.shop_id
                    ? `/api/marketplaces/shopee/etiquetas?pedidos=${order.id}&tipo=termica`
                    : `/imprimir/envio?ids=${order.id}`
                }
                target="_blank"
                rel="noreferrer"
              >
                <Tag />
                Etiqueta de envio
              </a>
            </Button>
          )}
          {order.kind !== "venda" && status !== "cancelado" && (
            <Button variant="outline" asChild>
              <a href={`/imprimir/os/${order.id}`} target="_blank" rel="noreferrer">
                <Printer />
                Imprimir OS
              </a>
            </Button>
          )}
          {order.kind === "venda" && (
            <Button variant="outline" asChild>
              <a href={`/imprimir/vendas/${order.id}`} target="_blank" rel="noreferrer">
                <Printer />
                Imprimir venda
              </a>
            </Button>
          )}
          {canReorder && (
            <Button variant="outline" asChild>
              <Link href={`/pedidos/novo?refazer=${order.id}`}>
                <RotateCcw />
                Refazer
              </Link>
            </Button>
          )}
          {editable && (
            <Button variant="outline" asChild>
              <Link href={`/pedidos/${order.id}/editar`}>
                <Pencil />
                Editar
              </Link>
            </Button>
          )}
          {canReverse && (
            <SaleReversal
              orderId={order.id}
              items={order.order_items.map((i) => ({
                id: i.id,
                description: i.description,
                quantity: i.quantity,
                returned: returned.get(i.id) ?? 0,
              }))}
            />
          )}
          <StatusActions
            orderId={order.id}
            status={status}
            needsArt={order.needs_art}
            permissions={perms}
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          {/* Itens */}
          <Card title="Itens">
            <ul className="divide-y">
              {items.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{i.description}</p>
                    <p className="text-xs text-muted-foreground">
                      {i.quantity.toLocaleString("pt-BR")} × {formatCurrency(i.unit_price)}
                      {i.product_variants?.sku ? ` · ${i.product_variants.sku}` : " · avulso"}
                    </p>
                    {(formatMeasure(i.width_cm, i.height_cm) || i.finishing) && (
                      <p className="text-xs text-muted-foreground">
                        {[formatMeasure(i.width_cm, i.height_cm), i.finishing]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {i.variant_id && (
                      <Pill
                        tone={
                          i.stock_state === "baixado"
                            ? "secondary"
                            : i.stock_state === "reservado"
                              ? "info"
                              : "muted"
                        }
                      >
                        {STOCK_STATE_LABELS[i.stock_state]}
                      </Pill>
                    )}
                    <span className="font-medium">
                      {formatCurrency(Math.round(i.quantity * i.unit_price * 100) / 100)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          {/* Proposta do orçamento */}
          {canSeeQuote && (status === "orcamento" || quoteVersions.length > 0) && (
            <Card
              title="Proposta"
              description="O cliente confere o orçamento pelo link e aceita ou pede ajuste. Não é documento fiscal."
            >
              <QuoteBox
                orderId={order.id}
                orderLabel={orderNumber(order.number)}
                orgName={membership.name}
                customerName={order.customer_name}
                customerPhone={order.customer_phone}
                isQuote={status === "orcamento"}
                validUntil={order.quote_valid_until}
                terms={order.quote_terms}
                today={todayIso()}
                link={quoteLinkRes.data}
                state={quoteState}
                versions={quoteVersions}
                canManage={canManageOrder}
              />
            </Card>
          )}

          {/* Arte */}
          {order.needs_art && canSeeArt && (
            <Card
              title="Arte"
              description="O cliente envia os arquivos e aprova a prova pelo link. Cada prova enviada vira uma versão."
              actions={
                canManageArt && artStage ? (
                  <ArtUploadButton
                    orderId={order.id}
                    kind="prova"
                    label="Enviar prova"
                    variant="default"
                  />
                ) : undefined
              }
            >
              <div className="flex flex-col gap-5">
                <ArtLinkBox
                  orderId={order.id}
                  orderLabel={orderNumber(order.number)}
                  orgName={membership.name}
                  customerName={order.customer_name}
                  customerPhone={order.customer_phone}
                  link={linkRes.data}
                  canManage={canLink && status !== "cancelado"}
                />

                <section aria-labelledby="arquivos-cliente">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 id="arquivos-cliente" className="text-sm font-semibold">
                      Arquivos do cliente
                    </h3>
                    {canLink && (
                      <ArtUploadButton
                        orderId={order.id}
                        kind="cliente"
                        label="Anexar"
                        variant="ghost"
                      />
                    )}
                  </div>
                  {files.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nenhum arquivo ainda.</p>
                  ) : (
                    <ul className="divide-y rounded-xl border">
                      {files.map((f) => (
                        <li
                          key={f.id}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <FileText
                              className="size-4 shrink-0 text-muted-foreground"
                              aria-hidden
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{f.file_name}</p>
                              <p className="text-xs text-muted-foreground">
                                {[
                                  formatBytes(f.size_bytes),
                                  formatDateTime(f.created_at),
                                  f.uploaded_by ? "anexado pela equipe" : "enviado pelo cliente",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </div>
                          </div>
                          <DownloadButton path={f.path} fileName={f.file_name} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section aria-labelledby="provas">
                  <h3 id="provas" className="mb-2 text-sm font-semibold">
                    Provas
                  </h3>
                  {versions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nenhuma prova enviada. Use “Enviar prova” (JPG, PNG, WebP ou PDF): a marca
                      d&apos;água é aplicada automaticamente.
                    </p>
                  ) : (
                    <ul className="grid gap-3 sm:grid-cols-2">
                      {versions.map((v) => {
                        const vs = VERSION_STATUS[v.status];
                        const vReviews = reviews.filter((r) => r.version_id === v.id);
                        const thumb = urlByPath.get(v.proof_path);
                        // Pontos do pedido de alteração mais recente (reviews vêm do mais novo).
                        const lastChange = vReviews.find(
                          (r) => r.decision === "alteracao" && parsePins(r.pins).length > 0,
                        );
                        return (
                          <li key={v.id} className="flex flex-col gap-2 rounded-xl border p-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold">v{v.version}</span>
                              <Pill tone={vs.tone}>{vs.label}</Pill>
                            </div>
                            {thumb ? (
                              <ProofPins
                                src={thumb}
                                version={v.version}
                                pins={parsePins(lastChange?.pins)}
                                comment={lastChange?.comment ?? null}
                                reviewer={lastChange?.reviewer_name ?? null}
                              />
                            ) : (
                              <div className="flex aspect-video items-center justify-center rounded-lg border bg-muted text-sm text-muted-foreground">
                                PDF
                              </div>
                            )}
                            <p className="text-xs text-muted-foreground">
                              Enviada {formatDateTime(v.created_at)}
                            </p>
                            {vReviews.map((r) => (
                              <p
                                key={r.id}
                                className={cn(
                                  "rounded-lg px-2 py-1.5 text-xs",
                                  r.decision === "aprovada"
                                    ? "bg-success-soft text-success"
                                    : "bg-destructive/10 text-destructive",
                                )}
                              >
                                {r.decision === "aprovada" ? "Aprovada" : "Alteração"} por{" "}
                                {r.reviewer_name ?? "cliente"} em {formatDateTime(r.created_at)}
                                {r.comment ? `: “${r.comment}”` : ""}
                                {Array.isArray(r.pins) && r.pins.length > 0
                                  ? ` (${r.pins.length} ponto(s) marcados)`
                                  : ""}
                              </p>
                            ))}
                            <div className="flex flex-wrap gap-1">
                              <DownloadButton
                                path={v.proof_path}
                                fileName={`prova-v${v.version}.${v.proof_mime === "application/pdf" ? "pdf" : "jpg"}`}
                                label="Prova"
                              />
                              {v.final_path ? (
                                <DownloadButton
                                  path={v.final_path}
                                  fileName={v.final_name ?? undefined}
                                  label="Arquivo final"
                                />
                              ) : (
                                v.status === "aprovada" &&
                                canManageArt && (
                                  <ArtUploadButton
                                    orderId={order.id}
                                    kind="final"
                                    versionId={v.id}
                                    label="Anexar final"
                                    variant="ghost"
                                  />
                                )
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            </Card>
          )}

          {/* Linha do tempo */}
          <Card title="Linha do tempo">
            {can(perms, [
              "pedidos.gerenciar",
              "artes.gerenciar",
              "pcp.gerenciar",
              "expedicao.gerenciar",
            ]) && (
              <div className="mb-4">
                <CommentForm orderId={order.id} />
              </div>
            )}
            <ol className="flex flex-col gap-3">
              {events.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
                  <div className="min-w-0">
                    <p className="text-sm">
                      <span className="font-medium">
                        {e.actor_label ??
                          (e.actor_id ? nameById.get(e.actor_id) : null) ??
                          "Sistema"}
                      </span>{" "}
                      {eventText(e, e.subject_id ? nameById.get(e.subject_id) : undefined)}
                    </p>
                    {e.message && e.type !== "prova" && (
                      <p className="text-sm whitespace-pre-line text-muted-foreground">
                        {e.message}
                      </p>
                    )}
                    {e.attachment_path && (
                      <a
                        href={attachmentUrl.get(e.attachment_path) ?? "#"}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm hover:bg-muted"
                      >
                        <Paperclip className="size-4" aria-hidden />
                        <span className="max-w-64 truncate">{e.attachment_name ?? "Anexo"}</span>
                        {e.attachment_size != null && (
                          <span className="text-xs text-muted-foreground">
                            {formatBytes(e.attachment_size)}
                          </span>
                        )}
                      </a>
                    )}
                    <p className="text-xs text-muted-foreground">{formatDateTime(e.created_at)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          {order.kind === "producao" && stages.length > 0 && (
            <Card
              title="Tempo em cada etapa"
              description="Quanto a OS ficou em cada etapa e quem respondeu por ela."
            >
              <ol className="flex flex-col divide-y">
                {stages.map((st, i) => (
                  <li
                    key={`${st.status}-${st.start}`}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <StatusPill status={st.status} />
                      <span className="text-sm text-muted-foreground">
                        {st.responsibleId
                          ? (nameById.get(st.responsibleId) ?? "Alguém")
                          : "Sem responsável"}
                      </span>
                    </span>
                    <span className="text-sm tabular-nums">
                      <span className="font-medium">
                        {formatDuration(st.ms)}
                        {!st.end && i === stages.length - 1 ? " (agora)" : ""}
                      </span>
                      <span className="text-muted-foreground">
                        {" "}
                        · desde {formatDateTime(st.start)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </Card>
          )}

          {audit.length > 0 && (
            <Card
              title="Alterações"
              description="O que mudou na OS e nos itens, campo a campo. Só quem administra a gráfica vê."
            >
              <ol className="flex flex-col gap-3">
                {audit.map((a) => (
                  <li key={a.id} className="flex gap-3">
                    <History className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-sm">
                        <span className="font-medium">
                          {a.actorId ? (nameById.get(a.actorId) ?? "Alguém") : "Sistema"}
                        </span>{" "}
                        {a.title.charAt(0).toLowerCase() + a.title.slice(1)}
                      </p>
                      {a.changes.length > 0 && (
                        <ul className="mt-1 flex flex-col gap-0.5 text-sm">
                          {a.changes.map((c) => (
                            <li key={c.field} className="text-muted-foreground">
                              <span className="text-foreground">{c.field}:</span>{" "}
                              <span className="line-through decoration-muted-foreground/60">
                                {c.before}
                              </span>{" "}
                              → <span className="text-foreground">{c.after}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="text-xs text-muted-foreground">{formatDateTime(a.at)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <FilesPanel
            organizationId={membership.organizationId}
            permissions={perms}
            links={{ orderId: order.id }}
          />
          {order.kind === "producao" && !["enviado", "entregue", "cancelado"].includes(status) && (
            <Card
              title="Responsável"
              description="Quem cuida da OS. Continua o mesmo quando a OS muda de etapa."
            >
              {can(perms, [
                "pedidos.gerenciar",
                "artes.gerenciar",
                "pcp.gerenciar",
                "expedicao.gerenciar",
              ]) ? (
                <AssigneePicker
                  orderId={order.id}
                  assigneeId={order.assignee_id}
                  currentUserId={session.id}
                  team={team}
                />
              ) : (
                <p className="text-sm">
                  {order.assignee_id
                    ? (nameById.get(order.assignee_id) ?? "Alguém")
                    : "Sem responsável"}
                </p>
              )}
            </Card>
          )}
          <Card title="Resumo">
            <dl className="flex flex-col gap-1.5 text-sm">
              <Row label="Subtotal" value={formatCurrency(order.subtotal)} />
              {order.shipping > 0 && <Row label="Frete" value={formatCurrency(order.shipping)} />}
              {order.discount > 0 && (
                <Row label="Desconto" value={`− ${formatCurrency(order.discount)}`} />
              )}
              <Row label="Total" value={formatCurrency(order.total)} strong />
              <Row label="Pagamento" value={order.payment_methods?.name ?? "Não informado"} />
              <Row
                label="Prazo para pagar"
                value={
                  order.payment_terms_days > 0 ? `${order.payment_terms_days} dias` : "À vista"
                }
              />
              <Row label="Criado em" value={formatDateTime(order.created_at)} />
              {order.tracking_code && <Row label="Rastreio" value={order.tracking_code} />}
              {order.channel_fee != null && (
                <>
                  <Row
                    label="Taxas do marketplace"
                    value={`− ${formatCurrency(order.channel_fee)}`}
                  />
                  <Row
                    label="Você recebe"
                    value={formatCurrency(order.total - order.channel_fee)}
                    strong
                  />
                </>
              )}
            </dl>
          </Card>

          {order.external_id && (
            <Card title="Marketplace">
              <dl className="flex flex-col gap-1.5 text-sm">
                {order.marketplace_shops?.name && (
                  <Row label="Loja" value={order.marketplace_shops.name} />
                )}
                <Row label="Pedido" value={order.external_id} />
                {order.external_status && (
                  <Row
                    label="Situação lá"
                    value={SHOPEE_STATUS_LABELS[order.external_status] ?? order.external_status}
                  />
                )}
                {order.ship_by_at && (
                  <Row label="Postar até" value={formatDateTime(order.ship_by_at)} strong />
                )}
                {order.package_number && <Row label="Pacote" value={order.package_number} />}
                {order.chat_sent_at && (
                  <Row
                    label="Link da arte no chat"
                    value={`Enviado ${formatDateTime(order.chat_sent_at)}`}
                  />
                )}
              </dl>
              {order.channel === "shopee" && status !== "cancelado" && (
                <ShopeeShipping
                  orderId={order.id}
                  canArrange={
                    !order.shipment_arranged_at &&
                    ["READY_TO_SHIP", "RETRY_SHIP"].includes(order.external_status ?? "")
                  }
                  canManage={can(perms, "expedicao.gerenciar")}
                  canTrack={Boolean(order.tracking_code)}
                />
              )}
              {order.channel === "shopee" && status !== "cancelado" && (
                <ShopeeInvoice
                  orderId={order.id}
                  invoice={invoice}
                  canManage={can(perms, "nfe.gerenciar")}
                />
              )}
            </Card>
          )}

          <Card title="Cliente">
            <p className="font-medium">{order.customer_name}</p>
            {phone && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button variant="outline" size="sm" asChild className="min-h-11 md:min-h-8">
                  <a
                    href={`https://wa.me/${phone.length <= 11 ? `55${phone}` : phone}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle />
                    {formatPhone(phone)}
                  </a>
                </Button>
                <Button variant="ghost" size="sm" asChild className="min-h-11 md:min-h-8">
                  <a href={`tel:+55${phone}`}>
                    <Phone />
                    Ligar
                  </a>
                </Button>
              </div>
            )}
            {order.customer_id && can(perms, ["cadastros.ver", "pedidos.ver"]) && (
              <Link
                href={`/cadastros/clientes?q=${encodeURIComponent(order.customer_name)}`}
                className="mt-2 inline-block text-sm text-primary hover:underline"
              >
                Ver cadastro
              </Link>
            )}
          </Card>

          {order.notes && (
            <Card title="Observações">
              <p className="text-sm whitespace-pre-line">{order.notes}</p>
            </Card>
          )}
          {order.internal_notes && (
            <Card title="Observação interna">
              <p className="text-sm whitespace-pre-line">{order.internal_notes}</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Só a equipe vê. Não sai na impressão.
              </p>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function eventText(
  e: {
    type: string;
    from_status: OrderStatus | null;
    to_status: OrderStatus | null;
    message: string | null;
    actor_id: string | null;
    subject_id: string | null;
  },
  subjectName?: string,
) {
  switch (e.type) {
    case "criado":
      return e.to_status === "orcamento" ? "criou o orçamento" : "criou o pedido";
    case "status":
      return `moveu para ${e.to_status ? STATUS_LABELS[e.to_status] : "?"}`;
    case "comentario":
      return "comentou";
    case "link_arte":
      return "gerou o link do cliente";
    case "arquivo_cliente":
      return "enviou um arquivo";
    case "prova":
      return `enviou a ${e.message?.match(/v\d+/)?.[0] ?? "prova"} para aprovação`;
    case "arte_aprovada":
      return "aprovou a arte";
    case "alteracao_pedida":
      return "pediu alteração na arte";
    case "arte_final":
      return "anexou o arquivo final";
    case "proposta_enviada":
      return `enviou a proposta ${e.message?.match(/v\d+/)?.[0] ?? ""}`.trim();
    case "proposta_aceita":
      return "aceitou a proposta";
    case "proposta_ajuste":
      return "pediu ajuste na proposta";
    case "desconto_autorizado":
      return "liberou o desconto acima do limite do vendedor";
    case "devolucao":
      return "registrou uma devolução";
    case "responsavel": {
      const stage = e.to_status ? ` em ${STATUS_LABELS[e.to_status]}` : "";
      if (!e.subject_id) return `deixou a etapa sem responsável${stage}`;
      if (e.subject_id === e.actor_id) return `assumiu a etapa${stage}`;
      return `designou ${subjectName ?? "alguém"} como responsável${stage}`;
    }
    default:
      return e.type;
  }
}

function Card({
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

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("text-right", strong && "text-base font-semibold")}>{value}</dd>
    </div>
  );
}
