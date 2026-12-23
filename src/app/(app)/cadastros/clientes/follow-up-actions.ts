"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import type { Permission } from "@/lib/auth/permissions";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { createClient } from "@/lib/supabase/server";
import { ASSIGN_ME, ASSIGN_QUEUE, dueAtOf, taskSchema } from "./crm-schema";

/** Igual ao RLS de customer_tasks. */
const MANAGE: readonly Permission[] = ["cadastros.gerenciar", "pedidos.gerenciar", "crm.gerenciar"];

const uuid = z.uuid();

function revalidate(customerId: string) {
  revalidatePath(`/cadastros/clientes/${customerId}`);
  revalidatePath("/inicio");
}

/** Cria um follow-up ou edita um visível (o banco confere quem pode passar para outra pessoa). */
export async function saveTask(
  customerId: string,
  taskId: string | null,
  raw: Record<string, unknown>,
): Promise<ActionResult> {
  const { session, membership } = await requireOrg(MANAGE);
  const customer = uuid.safeParse(customerId);
  const task = taskId === null ? null : uuid.safeParse(taskId);
  if (!customer.success || (task && !task.success)) {
    return { ok: false, error: "Follow-up inválido." };
  }
  const parsed = taskSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { assigned, due_date, ...rest } = parsed.data;
  const values = {
    ...rest,
    due_at: dueAtOf(due_date),
    assigned_to: assigned === ASSIGN_ME ? session.id : assigned === ASSIGN_QUEUE ? null : assigned,
  };

  const supabase = await createClient();
  const org = membership.organizationId;
  const { data, error } = task
    ? await supabase
        .from("customer_tasks")
        .update(values)
        .eq("id", task.data)
        .eq("customer_id", customer.data)
        .eq("organization_id", org)
        .select("id")
    : await supabase
        .from("customer_tasks")
        .insert({ ...values, customer_id: customer.data, organization_id: org })
        .select("id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível salvar o follow-up." }),
    };
  }
  if (!data?.length) return { ok: false, error: "Follow-up não encontrado." };
  revalidate(customer.data);
  return { ok: true, message: task ? "Follow-up atualizado." : "Follow-up criado." };
}

const statusSchema = z.enum(["aberta", "feita", "cancelada"]);

/** Concluir, cancelar ou reabrir. */
export async function setTaskStatus(taskId: string, status: string): Promise<ActionResult> {
  const { membership } = await requireOrg(MANAGE);
  const task = uuid.safeParse(taskId);
  const next = statusSchema.safeParse(status);
  if (!task.success || !next.success) return { ok: false, error: "Follow-up inválido." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_tasks")
    .update({ status: next.data })
    .eq("id", task.data)
    .eq("organization_id", membership.organizationId)
    .select("customer_id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível atualizar o follow-up." }),
    };
  }
  if (!data?.length) return { ok: false, error: "Follow-up não encontrado." };
  revalidate(data[0].customer_id);
  return {
    ok: true,
    message:
      next.data === "feita"
        ? "Follow-up concluído."
        : next.data === "cancelada"
          ? "Follow-up cancelado."
          : "Follow-up reaberto.",
  };
}

/** Pega um follow-up da fila da equipe para si. */
export async function takeTask(taskId: string): Promise<ActionResult> {
  const { session, membership } = await requireOrg(MANAGE);
  const task = uuid.safeParse(taskId);
  if (!task.success) return { ok: false, error: "Follow-up inválido." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_tasks")
    .update({ assigned_to: session.id })
    .eq("id", task.data)
    .eq("organization_id", membership.organizationId)
    .is("assigned_to", null)
    .select("customer_id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível assumir o follow-up." }),
    };
  }
  if (!data?.length) return { ok: false, error: "Outra pessoa já assumiu este follow-up." };
  revalidate(data[0].customer_id);
  return { ok: true, message: "Follow-up é seu agora." };
}
