"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import type { Permission } from "@/lib/auth/permissions";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { ilikeTerm } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { consentSchema, contactSchema, referralSchema } from "./crm-schema";

/** Quem pode mexer no cadastro do cliente (igual ao RLS de customers e das tabelas do CRM). */
const MANAGE: readonly Permission[] = ["cadastros.gerenciar", "pedidos.gerenciar", "crm.gerenciar"];
const VIEW: readonly Permission[] = ["cadastros.ver", "pedidos.ver", "crm.ver"];

const uuid = z.uuid();

function pathOf(customerId: string) {
  return `/cadastros/clientes/${customerId}`;
}

/** Cliente da gráfica ativa e não anonimizado (o RLS e os gatilhos conferem de novo). */
async function activeCustomer(customerId: string, organizationId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, anonymized_at")
    .eq("id", customerId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o cliente: ${error.message}`);
  return data && !data.anonymized_at ? data : null;
}

export async function saveContact(
  customerId: string,
  contactId: string | null,
  raw: Record<string, unknown>,
): Promise<ActionResult> {
  const { membership } = await requireOrg(MANAGE);
  const customer = uuid.safeParse(customerId);
  const contact = contactId === null ? null : uuid.safeParse(contactId);
  if (!customer.success || (contact && !contact.success)) {
    return { ok: false, error: "Contato inválido." };
  }
  const parsed = contactSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (!(await activeCustomer(customer.data, membership.organizationId))) {
    return { ok: false, error: "Cliente não encontrado." };
  }

  const supabase = await createClient();
  const org = membership.organizationId;
  // Grava primeiro sem a marca de principal: se os dados forem recusados, o principal atual fica.
  const values = { ...parsed.data, is_primary: false };
  const { data: saved, error } = contact
    ? await supabase
        .from("customer_contacts")
        .update(values)
        .eq("id", contact.data)
        .eq("customer_id", customer.data)
        .eq("organization_id", org)
        .select("id")
    : await supabase
        .from("customer_contacts")
        .insert({ ...values, customer_id: customer.data, organization_id: org })
        .select("id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, {
        unique: "Este cliente já tem um contato principal.",
        fallback: "Não foi possível salvar o contato.",
      }),
    };
  }
  if (!saved?.length) return { ok: false, error: "Contato não encontrado." };

  // Um contato principal por cliente: tira a marca dos outros e põe neste.
  if (parsed.data.is_primary) {
    const savedId = saved[0].id;
    const unset = await supabase
      .from("customer_contacts")
      .update({ is_primary: false })
      .eq("organization_id", org)
      .eq("customer_id", customer.data)
      .eq("is_primary", true)
      .neq("id", savedId);
    const set = unset.error
      ? unset
      : await supabase
          .from("customer_contacts")
          .update({ is_primary: true })
          .eq("id", savedId)
          .eq("organization_id", org);
    if (set.error) {
      revalidatePath(pathOf(customer.data));
      return {
        ok: false,
        error: "Contato salvo, mas não foi possível marcá-lo como principal. Tente de novo.",
      };
    }
  }
  revalidatePath(pathOf(customer.data));
  return {
    ok: true,
    message: contact ? "Contato atualizado." : `Contato ${parsed.data.name} adicionado.`,
  };
}

export async function deleteContact(customerId: string, contactId: string): Promise<ActionResult> {
  const { membership } = await requireOrg(MANAGE);
  const customer = uuid.safeParse(customerId);
  const contact = uuid.safeParse(contactId);
  if (!customer.success || !contact.success) return { ok: false, error: "Contato inválido." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_contacts")
    .delete()
    .eq("id", contact.data)
    .eq("customer_id", customer.data)
    .eq("organization_id", membership.organizationId)
    .select("id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, {
        inUse:
          "Este contato respondeu sobre ofertas e fica guardado como prova do consentimento. Edite os dados em vez de remover.",
        fallback: "Não foi possível remover o contato.",
      }),
    };
  }
  if (!data?.length) return { ok: false, error: "Contato não encontrado." };
  revalidatePath(pathOf(customer.data));
  return { ok: true, message: "Contato removido." };
}

/** Registra uma decisão do cliente sobre ofertas num canal (histórico; nunca altera o anterior). */
export async function recordConsent(
  customerId: string,
  raw: Record<string, unknown>,
): Promise<ActionResult> {
  const { membership } = await requireOrg(MANAGE);
  const customer = uuid.safeParse(customerId);
  if (!customer.success) return { ok: false, error: "Cliente inválido." };
  const parsed = consentSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (!(await activeCustomer(customer.data, membership.organizationId))) {
    return { ok: false, error: "Cliente não encontrado." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("customer_consents").insert({
    ...parsed.data,
    customer_id: customer.data,
    organization_id: membership.organizationId,
  });
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível registrar o consentimento." }),
    };
  }
  revalidatePath(pathOf(customer.data));
  return {
    ok: true,
    message: parsed.data.granted ? "Consentimento registrado." : "Recusa registrada.",
  };
}

export async function setReferral(
  customerId: string,
  raw: Record<string, unknown>,
): Promise<ActionResult> {
  const { membership } = await requireOrg(MANAGE);
  const customer = uuid.safeParse(customerId);
  if (!customer.success) return { ok: false, error: "Cliente inválido." };
  const parsed = referralSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Escolha um cliente da lista." };
  if (parsed.data.referred_by_customer_id === customer.data) {
    return { ok: false, error: "O cliente não pode indicar a si mesmo." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update({ referred_by_customer_id: parsed.data.referred_by_customer_id })
    .eq("id", customer.data)
    .eq("organization_id", membership.organizationId)
    .is("anonymized_at", null)
    .select("id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível salvar a indicação." }),
    };
  }
  if (!data?.length) return { ok: false, error: "Cliente não encontrado." };
  revalidatePath(pathOf(customer.data));
  return {
    ok: true,
    message: parsed.data.referred_by_customer_id ? "Indicação registrada." : "Indicação removida.",
  };
}

/** Busca clientes da gráfica pelo nome, para o campo "Indicado por". */
export async function searchCustomers(
  q: string,
  exceptId: string,
): Promise<{ value: string; label: string; hint?: string }[]> {
  const { membership } = await requireOrg(VIEW);
  const term = typeof q === "string" ? q.trim().slice(0, 80) : "";
  const except = uuid.safeParse(exceptId);
  if (term.length < 2 || !except.success) return [];

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .select("id, name, city, state")
    .eq("organization_id", membership.organizationId)
    .is("anonymized_at", null)
    .neq("id", except.data)
    .ilike("name", ilikeTerm(term))
    .order("name")
    .limit(10);
  if (error) throw new Error(`Falha ao buscar clientes: ${error.message}`);
  return (data ?? []).map((c) => ({
    value: c.id,
    label: c.name,
    hint: c.city ? `${c.city}/${c.state ?? ""}` : undefined,
  }));
}
