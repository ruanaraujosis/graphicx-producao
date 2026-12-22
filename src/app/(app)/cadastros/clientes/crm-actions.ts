"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import type { Permission } from "@/lib/auth/permissions";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { ilikeTerm } from "@/lib/list-params";
import type { Database } from "@/lib/supabase/database.types";
import { createClient } from "@/lib/supabase/server";
import {
  consentSchema,
  contactSchema,
  noteSchema,
  referralSchema,
  TIMELINE_PAGE,
} from "./crm-schema";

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

export type TimelineItem = Database["public"]["Functions"]["customer_timeline"]["Returns"][number];
export type TimelineCursor = { at: string; key: string };

/** Instante devolvido pelo banco (com microssegundos e fuso). */
const timestamp = z
  .string()
  .max(40)
  .refine((v) => !Number.isNaN(Date.parse(v)));

/**
 * Uma página da linha do tempo (do mais novo ao mais antigo). O banco aplica o RLS de cada
 * parte: quem não vê pedidos, por exemplo, recebe só anotações e consentimentos.
 */
export async function loadTimeline(
  customerId: string,
  cursor: TimelineCursor | null,
): Promise<{ items: TimelineItem[]; hasMore: boolean }> {
  const { membership } = await requireOrg(VIEW);
  const customer = uuid.safeParse(customerId);
  const at = cursor ? timestamp.safeParse(cursor.at) : null;
  const key = cursor ? z.string().max(60).safeParse(cursor.key) : null;
  if (!customer.success || (at && !at.success) || (key && !key.success)) {
    return { items: [], hasMore: false };
  }

  const supabase = await createClient();
  // Só clientes da gráfica ativa (o RLS conferiria só a participação na gráfica).
  const { data: owned, error: ownedError } = await supabase
    .from("customers")
    .select("id")
    .eq("id", customer.data)
    .eq("organization_id", membership.organizationId)
    .maybeSingle();
  if (ownedError) throw new Error("Falha ao carregar a linha do tempo.");
  if (!owned) return { items: [], hasMore: false };

  const { data, error } = await supabase.rpc("customer_timeline", {
    p_customer: customer.data,
    ...(at?.success && key?.success ? { p_before_at: at.data, p_before_key: key.data } : {}),
    p_limit: TIMELINE_PAGE + 1,
  });
  if (error) {
    console.error("Linha do tempo:", error.message);
    throw new Error("Falha ao carregar a linha do tempo.");
  }
  const rows = data ?? [];
  return { items: rows.slice(0, TIMELINE_PAGE), hasMore: rows.length > TIMELINE_PAGE };
}

/** Grava uma anotação nova ou edita a própria (o banco só deixa o autor editar). */
export async function saveNote(
  customerId: string,
  noteId: string | null,
  raw: Record<string, unknown>,
): Promise<ActionResult> {
  const { membership } = await requireOrg(MANAGE);
  const customer = uuid.safeParse(customerId);
  const note = noteId === null ? null : uuid.safeParse(noteId);
  if (!customer.success || (note && !note.success)) {
    return { ok: false, error: "Anotação inválida." };
  }
  const parsed = noteSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (!(await activeCustomer(customer.data, membership.organizationId))) {
    return { ok: false, error: "Cliente não encontrado." };
  }

  const supabase = await createClient();
  const org = membership.organizationId;
  const { data, error } = note
    ? await supabase
        .from("customer_notes")
        .update(parsed.data)
        .eq("id", note.data)
        .eq("customer_id", customer.data)
        .eq("organization_id", org)
        .select("id")
    : await supabase
        .from("customer_notes")
        .insert({ ...parsed.data, customer_id: customer.data, organization_id: org })
        .select("id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível salvar a anotação." }),
    };
  }
  // Na edição, o RLS só encontra a anotação de quem a escreveu.
  if (!data?.length) return { ok: false, error: "Só quem escreveu a anotação pode editá-la." };
  revalidatePath(pathOf(customer.data));
  return { ok: true, message: note ? "Anotação atualizada." : "Anotação gravada." };
}

export async function deleteNote(customerId: string, noteId: string): Promise<ActionResult> {
  const { membership } = await requireOrg("crm.gerenciar");
  const customer = uuid.safeParse(customerId);
  const note = uuid.safeParse(noteId);
  if (!customer.success || !note.success) return { ok: false, error: "Anotação inválida." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_notes")
    .delete()
    .eq("id", note.data)
    .eq("customer_id", customer.data)
    .eq("organization_id", membership.organizationId)
    .select("id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível apagar a anotação." }),
    };
  }
  if (!data?.length) return { ok: false, error: "Anotação não encontrada." };
  revalidatePath(pathOf(customer.data));
  return { ok: true, message: "Anotação apagada." };
}
