"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { createClient } from "@/lib/supabase/server";
import { crmSettingsSchema, templateSchema } from "./schema";

const PATH = "/configuracoes/crm";

export async function saveCrmSettings(input: unknown): Promise<ActionResult> {
  const { membership } = await requireOrg("crm.gerenciar");
  const parsed = crmSettingsSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira os dados." };

  const supabase = await createClient();
  const org = membership.organizationId;
  // Atualiza a linha da gráfica; só cria na primeira vez (a gráfica da linha não muda).
  const updated = await supabase
    .from("crm_settings")
    .update(parsed.data)
    .eq("organization_id", org)
    .select("organization_id");
  const { error } = updated.error
    ? updated
    : updated.data?.length
      ? { error: null }
      : await supabase.from("crm_settings").insert({ organization_id: org, ...parsed.data });
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível salvar as regras." }),
    };
  }
  revalidatePath(PATH);
  return { ok: true, message: "Regras do CRM salvas." };
}

export async function saveTemplate(
  templateId: string | null,
  raw: Record<string, unknown>,
): Promise<ActionResult> {
  const { membership } = await requireOrg("crm.gerenciar");
  const id = templateId === null ? null : z.uuid().safeParse(templateId);
  if (id && !id.success) return { ok: false, error: "Modelo inválido." };
  const parsed = templateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const org = membership.organizationId;
  const { data, error } = id
    ? await supabase
        .from("message_templates")
        .update(parsed.data)
        .eq("id", id.data)
        .eq("organization_id", org)
        .select("id")
    : await supabase
        .from("message_templates")
        .insert({ ...parsed.data, organization_id: org })
        .select("id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, {
        unique: "Já existe um modelo com esse nome.",
        fallback: "Não foi possível salvar o modelo.",
      }),
    };
  }
  if (!data?.length) return { ok: false, error: "Modelo não encontrado." };
  revalidatePath(PATH);
  return { ok: true, message: id ? "Modelo atualizado." : "Modelo criado." };
}

export async function deleteTemplate(templateId: string): Promise<ActionResult> {
  const { membership } = await requireOrg("crm.gerenciar");
  const id = z.uuid().safeParse(templateId);
  if (!id.success) return { ok: false, error: "Modelo inválido." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("message_templates")
    .delete()
    .eq("id", id.data)
    .eq("organization_id", membership.organizationId)
    .select("id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível apagar o modelo." }),
    };
  }
  if (!data?.length) return { ok: false, error: "Modelo não encontrado." };
  revalidatePath(PATH);
  return { ok: true, message: "Modelo apagado." };
}
