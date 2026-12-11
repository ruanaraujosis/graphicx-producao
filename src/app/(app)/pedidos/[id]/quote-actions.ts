"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { todayIso } from "@/lib/orders/deadline";
import { createClient } from "@/lib/supabase/server";

/** Orçamento da gráfica ativa (o RLS também filtra). */
async function loadQuote(orderId: string) {
  const { membership } = await requireOrg("pedidos.gerenciar");
  const supabase = await createClient();
  const { data: order } = await supabase
    .from("orders")
    .select("id, status")
    .eq("id", orderId)
    .eq("organization_id", membership.organizationId)
    .maybeSingle();
  return { supabase, order };
}

const termsSchema = z.object({
  validUntil: z.iso.date("Informe a validade."),
  terms: z.string().trim().max(2000, "As condições passam de 2.000 caracteres."),
});

/** Validade e condições do orçamento. Mudar depois de enviar trava o link até reenviar. */
export async function saveQuoteTerms(orderId: string, input: unknown): Promise<ActionResult> {
  const parsed = termsSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira os dados." };
  if (parsed.data.validUntil < todayIso())
    return { ok: false, error: "A validade não pode ser uma data que já passou." };

  const { supabase, order } = await loadQuote(orderId);
  if (!order) return { ok: false, error: "Pedido não encontrado." };
  if (order.status !== "orcamento")
    return { ok: false, error: "Só dá para mudar a validade enquanto for orçamento." };

  const { error } = await supabase
    .from("orders")
    .update({
      quote_valid_until: parsed.data.validUntil,
      quote_terms: parsed.data.terms || null,
    })
    .eq("id", order.id);
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível salvar." }) };
  revalidatePath(`/pedidos/${orderId}`);
  return { ok: true, message: "Validade e condições salvas." };
}

/** Grava a versão da proposta e gera o link do cliente (o anterior para de funcionar). */
export async function sendQuote(
  orderId: string,
): Promise<ActionResult<{ token: string; version: number }>> {
  const { supabase, order } = await loadQuote(orderId);
  if (!order) return { ok: false, error: "Pedido não encontrado." };
  const { data, error } = await supabase.rpc("send_quote", { p_order: order.id });
  if (error)
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível enviar a proposta." }),
    };
  const r = data as { token?: string; version?: number } | null;
  if (!r?.token) return { ok: false, error: "Não foi possível enviar a proposta." };
  revalidatePath(`/pedidos/${orderId}`);
  revalidatePath("/pedidos");
  return {
    ok: true,
    message: `Proposta v${r.version ?? 1} pronta. Envie o link ao cliente.`,
    data: { token: r.token, version: r.version ?? 1 },
  };
}
