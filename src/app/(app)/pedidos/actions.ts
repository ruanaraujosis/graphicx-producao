"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import { customerSchema, withoutCrmFields } from "@/app/(app)/cadastros/clientes/schema";
import { dbErrorMessage, saveOrgRecord, type ActionResult } from "@/lib/crud";
import { digits } from "@/lib/documents";
import { ilikeTerm } from "@/lib/list-params";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/orders/status";
import { createClient } from "@/lib/supabase/server";
import { commentSchema, orderSchema } from "./schema";
import { MAX_ART_FILE_BYTES, artPath, isArtPathOf } from "@/lib/art/files";

function revalidateOrders(id?: string) {
  revalidatePath("/pedidos");
  revalidatePath("/pcp");
  revalidatePath("/artes");
  if (id) revalidatePath(`/pedidos/${id}`);
}

/** Cria (orçamento ou pedido) ou atualiza um pedido com os itens, numa transação. */
export async function saveOrder(
  input: unknown,
  id?: string,
): Promise<ActionResult<{ id: string }>> {
  const { membership } = await requireOrg("pedidos.gerenciar");
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira os dados do pedido." };
  }
  const v = parsed.data;
  const fields = {
    channel: v.channel,
    customer_id: v.customer_id,
    customer_name: v.customer_name,
    customer_phone: v.customer_phone,
    needs_art: v.needs_art,
    due_date: v.due_date,
    payment_method_id: v.payment_method_id,
    payment_terms_days: v.payment_terms_days,
    discount: v.discount,
    shipping: v.shipping,
    notes: v.notes,
    internal_notes: v.internal_notes ?? "",
  };
  const authorization = v.authorization_id ?? undefined;
  const items = v.items.map((i) => ({
    id: i.id,
    variant_id: i.variant_id,
    description: i.description,
    quantity: i.quantity,
    unit_price: i.unit_price,
    width_cm: i.width_cm,
    height_cm: i.height_cm,
    finishing: i.finishing,
  }));

  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.rpc("update_order", {
      p_order: id,
      p_fields: fields,
      p_items: items,
      p_authorization: authorization,
    });
    if (error) {
      return {
        ok: false,
        error: dbErrorMessage(error, { fallback: "Não foi possível salvar o pedido." }),
      };
    }
    revalidateOrders(id);
    return { ok: true, message: "Pedido atualizado.", data: { id } };
  }

  // O pedido de origem só entra na criação (o banco também não deixa trocar depois).
  const createFields = { ...fields, reorder_of_id: v.reorder_of_id ?? "" };
  const status: OrderStatus = v.as_quote ? "orcamento" : v.needs_art ? "aguardando_arte" : "novo";
  const { data, error } = await supabase.rpc("create_order", {
    p_org: membership.organizationId,
    p_status: status,
    p_fields: createFields,
    p_items: items,
    p_authorization: authorization,
  });
  if (error || !data) {
    return {
      ok: false,
      error: error
        ? dbErrorMessage(error, { fallback: "Não foi possível criar o pedido." })
        : "Não foi possível criar o pedido.",
    };
  }
  revalidateOrders();
  return {
    ok: true,
    message: v.as_quote ? "Orçamento criado." : "Pedido criado.",
    data: { id: data },
  };
}

export type CustomerHit = {
  id: string;
  name: string;
  phone: string | null;
  /** Condições comerciais do cliente, para preencher o pedido. */
  paymentTermsDays: number;
  discountPct: number;
};

/** Busca rápida de clientes para o formulário do pedido. */
export async function searchCustomers(q: string): Promise<CustomerHit[]> {
  const { membership } = await requireOrg(["pedidos.gerenciar", "vendas.gerenciar"]);
  const term = q.trim();
  if (term.length < 2) return [];
  const supabase = await createClient();
  const phone = digits(term);
  const filters = [`name.ilike.${ilikeTerm(term)}`, `legal_name.ilike.${ilikeTerm(term)}`];
  if (phone.length >= 4) filters.push(`whatsapp.ilike.%${phone}%`, `phone.ilike.%${phone}%`);
  const { data } = await supabase
    .from("customers")
    .select("id, name, whatsapp, phone, default_payment_terms_days, default_discount_pct")
    .eq("organization_id", membership.organizationId)
    .eq("active", true)
    .or(filters.join(","))
    .order("name")
    .limit(8);
  return (data ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.whatsapp ?? c.phone,
    paymentTermsDays: c.default_payment_terms_days,
    discountPct: Number(c.default_discount_pct),
  }));
}

/** Muda o status. O banco confere quem pode mover para qual etapa. */
export async function changeOrderStatus(
  orderId: string,
  status: string,
  note?: string,
): Promise<ActionResult> {
  await requireOrg([
    "pedidos.gerenciar",
    "artes.gerenciar",
    "pcp.gerenciar",
    "expedicao.gerenciar",
  ]);
  if (!(ORDER_STATUSES as readonly string[]).includes(status)) {
    return { ok: false, error: "Status inválido." };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_order_status", {
    p_order: orderId,
    p_status: status as OrderStatus,
    p_note: note?.trim() || null,
  });
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível mudar o status." }),
    };
  }
  revalidateOrders(orderId);
  return { ok: true, message: "Status atualizado." };
}

export async function addOrderComment(input: unknown): Promise<ActionResult> {
  const { membership } = await requireOrg([
    "pedidos.gerenciar",
    "artes.gerenciar",
    "pcp.gerenciar",
    "expedicao.gerenciar",
  ]);
  const parsed = commentSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Comentário inválido." };
  const { attachment } = parsed.data;
  if (
    attachment &&
    !isArtPathOf(attachment.path, membership.organizationId, parsed.data.order_id, "anexos")
  )
    return { ok: false, error: "Anexo inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("order_events").insert({
    organization_id: membership.organizationId,
    order_id: parsed.data.order_id,
    type: "comentario",
    message: parsed.data.message,
    attachment_path: attachment?.path ?? null,
    attachment_name: attachment?.name ?? null,
    attachment_size: attachment?.size ?? null,
  });
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível comentar." }),
    };
  }
  revalidatePath(`/pedidos/${parsed.data.order_id}`);
  return { ok: true, message: "Comentário registrado." };
}

const COMMENT_PERMISSIONS = [
  "pedidos.gerenciar",
  "artes.gerenciar",
  "pcp.gerenciar",
  "expedicao.gerenciar",
] as const;

/** Caminho para o navegador enviar o anexo do comentário (o RLS do Storage confere). */
export async function prepareOrderAttachment(input: {
  orderId: string;
  fileName: string;
  size: number;
}): Promise<ActionResult<{ path: string }>> {
  const { membership } = await requireOrg([...COMMENT_PERMISSIONS]);
  if (!z.uuid().safeParse(input.orderId).success || !input.fileName)
    return { ok: false, error: "Arquivo inválido." };
  if (!(input.size > 0) || input.size > MAX_ART_FILE_BYTES)
    return { ok: false, error: "Arquivo grande demais (máximo 50 MB)." };
  const supabase = await createClient();
  const { data: order } = await supabase
    .from("orders")
    .select("id")
    .eq("id", input.orderId)
    .eq("organization_id", membership.organizationId)
    .maybeSingle();
  if (!order) return { ok: false, error: "Pedido não encontrado." };
  return {
    ok: true,
    message: "",
    data: { path: artPath(membership.organizationId, order.id, "anexos", input.fileName) },
  };
}

/** Designa (ou tira) o responsável pela OS. */
export async function setOrderAssignee(
  orderId: string,
  userId: string | null,
): Promise<ActionResult> {
  await requireOrg([...COMMENT_PERMISSIONS]);
  if (!z.uuid().safeParse(orderId).success || (userId && !z.uuid().safeParse(userId).success))
    return { ok: false, error: "Dados inválidos." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_order_assignee", { p_order: orderId, p_user: userId });
  if (error)
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível mudar o responsável." }),
    };
  revalidateOrders(orderId);
  return { ok: true, message: userId ? "Responsável definido." : "Etapa sem responsável." };
}

/** Cadastra o cliente sem sair do pedido (quem cria pedidos pode cadastrar clientes). */
export async function createCustomerFromOrder(
  raw: Record<string, unknown>,
): Promise<ActionResult<{ id: string }>> {
  const parsed = customerSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  // Etiquetas e responsável ficam no cadastro completo (Cadastros → Clientes).
  return saveOrgRecord({
    table: "customers",
    permission: "pedidos.gerenciar",
    values: withoutCrmFields(parsed.data),
    revalidate: "/cadastros/clientes",
    messages: {
      created: `Cliente ${parsed.data.name} cadastrado e selecionado no pedido.`,
      updated: "Cliente atualizado.",
      unique: "Já existe um cliente com esse CPF/CNPJ. Busque pelo nome.",
      fallback: "Não foi possível cadastrar o cliente.",
    },
  });
}
