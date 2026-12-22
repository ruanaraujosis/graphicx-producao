import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, ListSkeleton } from "@/components/kit/back-link";
import { PageHeader } from "@/components/kit/page-header";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import type { SalesChannel } from "@/lib/catalog/pricing";
import { createClient } from "@/lib/supabase/server";
import { loadDiscountLimits, loadOrderFormOptions } from "../data";
import { OrderForm, type OrderFormReorder } from "../order-form";

export const metadata = { title: "Novo pedido" };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function NovoPedidoPage({ searchParams }: PageProps<"/pedidos/novo">) {
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/pedidos" label="Pedidos" />
      <PageHeader
        title="Novo pedido"
        description="Balcão, WhatsApp ou orçamento. Pedidos da Shopee chegam sozinhos pela integração."
      />
      <Suspense fallback={<ListSkeleton />}>
        <NovoPedido searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NovoPedido({
  searchParams,
}: {
  searchParams: PageProps<"/pedidos/novo">["searchParams"];
}) {
  const { membership } = await requireOrg("pedidos.gerenciar");
  const org = membership.organizationId;
  const params = await searchParams;
  const refazer = typeof params.refazer === "string" ? params.refazer : null;
  const [{ variants, payments }, limits, reorder] = await Promise.all([
    loadOrderFormOptions(org),
    loadDiscountLimits(org),
    refazer ? loadReorder(org, refazer) : Promise.resolve(undefined),
  ]);
  return (
    <OrderForm
      variants={variants}
      payments={payments}
      reorder={reorder}
      canEditRecipePrice={can(membership.permissions, "pedidos.alterar_preco")}
      discountLimits={limits}
    />
  );
}

/** Pedido de origem do "Refazer": itens, cliente e as condições comerciais atuais do cliente. */
async function loadReorder(org: string, id: string): Promise<OrderFormReorder> {
  if (!UUID_RE.test(id)) notFound();
  const supabase = await createClient();
  const { data: order, error } = await supabase
    .from("orders")
    .select(
      "id, number, status, channel, customer_id, customer_name, customer_phone, needs_art, payment_method_id, order_items(variant_id, description, quantity, unit_price, width_cm, height_cm, finishing, position)",
    )
    .eq("id", id)
    .eq("organization_id", org)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o pedido de origem: ${error.message}`);
  // Só pedido já entregue ao cliente é refeito (o botão aparece só nesses).
  if (!order || (order.status !== "entregue" && order.status !== "vendido")) notFound();

  const [customerRes, artRes] = await Promise.all([
    order.customer_id
      ? supabase
          .from("customers")
          .select("default_payment_terms_days, default_discount_pct, anonymized_at")
          .eq("id", order.customer_id)
          .eq("organization_id", org)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("art_versions")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org)
      .eq("order_id", order.id)
      .eq("status", "aprovada"),
  ]);
  if (customerRes.error) throw new Error(`Falha ao ler o cliente: ${customerRes.error.message}`);
  if (artRes.error) throw new Error(`Falha ao ler a arte: ${artRes.error.message}`);
  const customer = customerRes.data;
  // Cliente anonimizado não é refeito com os dados antigos.
  if (customer?.anonymized_at) notFound();

  return {
    fromId: order.id,
    fromNumber: order.number,
    hasApprovedArt: (artRes.count ?? 0) > 0,
    channel: order.channel as SalesChannel,
    customer_id: order.customer_id,
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    needs_art: order.needs_art,
    payment_method_id: order.payment_method_id,
    payment_terms_days: customer?.default_payment_terms_days ?? 0,
    discount_pct: Number(customer?.default_discount_pct ?? 0),
    items: [...order.order_items]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        variant_id: i.variant_id,
        description: i.description,
        quantity: Number(i.quantity),
        unit_price: Number(i.unit_price),
        width_cm: i.width_cm === null ? null : Number(i.width_cm),
        height_cm: i.height_cm === null ? null : Number(i.height_cm),
        finishing: i.finishing,
      })),
  };
}
