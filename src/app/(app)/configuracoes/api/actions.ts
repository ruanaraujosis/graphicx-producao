"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  API_SCOPES,
  generateApiKey,
  generateWebhookSecret,
  WEBHOOK_EVENTS,
  parseWebhookUrl,
} from "@/lib/api/rules";
import { requireOrg } from "@/lib/auth/dal";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const PAGE = "/configuracoes/api";
const PERMISSION = "integracoes.gerenciar";

const keySchema = z.object({
  name: z.string().trim().min(1, "Dê um nome à chave.").max(60),
  scopes: z.array(z.enum(API_SCOPES)).min(1, "Escolha pelo menos um acesso."),
});

/** Cria a chave e devolve o texto completo uma única vez. */
export async function createApiKey(input: unknown): Promise<ActionResult<{ key: string }>> {
  const { membership } = await requireOrg(PERMISSION);
  const parsed = keySchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const { key, prefix, hash } = generateApiKey();
  const supabase = await createClient();
  const { error } = await supabase.from("api_keys").insert({
    organization_id: membership.organizationId,
    name: parsed.data.name,
    prefix,
    key_hash: hash,
    scopes: [...new Set(parsed.data.scopes)],
  });
  if (error)
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível criar a chave." }),
    };
  revalidatePath(PAGE);
  return {
    ok: true,
    message: "Chave criada. Copie agora: ela não aparece de novo.",
    data: { key },
  };
}

export async function revokeApiKey(id: string): Promise<ActionResult> {
  const { membership } = await requireOrg(PERMISSION);
  const supabase = await createClient();
  const { error } = await supabase
    .from("api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("organization_id", membership.organizationId)
    .is("revoked_at", null);
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível revogar." }) };
  revalidatePath(PAGE);
  return { ok: true, message: "Chave revogada. Quem usava recebe 401 a partir de agora." };
}

const webhookSchema = z.object({
  url: z.string().trim().max(500),
  description: z.string().trim().max(120).optional(),
  events: z.array(z.enum(WEBHOOK_EVENTS)).min(1, "Escolha pelo menos um evento."),
});

/** Cadastra o webhook e devolve o segredo de assinatura uma única vez. */
export async function createWebhook(input: unknown): Promise<ActionResult<{ secret: string }>> {
  const { membership } = await requireOrg(PERMISSION);
  const parsed = webhookSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const target = parseWebhookUrl(parsed.data.url);
  if ("error" in target) return { ok: false, error: target.error };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("webhook_endpoints")
    .insert({
      organization_id: membership.organizationId,
      url: target.url,
      description: parsed.data.description || null,
      events: [...new Set(parsed.data.events)],
    })
    .select("id")
    .single();
  if (error || !data)
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível salvar o webhook." }),
    };

  // O segredo fica numa tabela sem acesso pelo app: grava com a chave secreta, já autorizado.
  const secret = generateWebhookSecret();
  const { error: secretError } = await createAdminClient()
    .from("webhook_secrets")
    .insert({ endpoint_id: data.id, organization_id: membership.organizationId, secret });
  if (secretError) {
    await supabase.from("webhook_endpoints").delete().eq("id", data.id);
    return { ok: false, error: "Não foi possível gerar o segredo do webhook." };
  }
  revalidatePath(PAGE);
  return {
    ok: true,
    message: "Webhook salvo. Copie o segredo agora: ele não aparece de novo.",
    data: { secret },
  };
}

export async function setWebhookActive(id: string, active: boolean): Promise<ActionResult> {
  const { membership } = await requireOrg(PERMISSION);
  const supabase = await createClient();
  const { error } = await supabase
    .from("webhook_endpoints")
    .update({ active })
    .eq("id", id)
    .eq("organization_id", membership.organizationId);
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível alterar." }) };
  revalidatePath(PAGE);
  return {
    ok: true,
    message: active ? "Webhook ligado." : "Webhook pausado: novos eventos não são enviados.",
  };
}

export async function deleteWebhook(id: string): Promise<ActionResult> {
  const { membership } = await requireOrg(PERMISSION);
  const supabase = await createClient();
  const { error } = await supabase
    .from("webhook_endpoints")
    .delete()
    .eq("id", id)
    .eq("organization_id", membership.organizationId);
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível apagar." }) };
  revalidatePath(PAGE);
  return { ok: true, message: "Webhook apagado." };
}

export async function retryDelivery(id: number): Promise<ActionResult> {
  await requireOrg(PERMISSION);
  const supabase = await createClient();
  const { error } = await supabase.rpc("webhook_retry", { p_id: id });
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível reenviar." }) };
  revalidatePath(PAGE);
  return { ok: true, message: "Entrega de volta na fila. Sai em até 1 minuto." };
}
