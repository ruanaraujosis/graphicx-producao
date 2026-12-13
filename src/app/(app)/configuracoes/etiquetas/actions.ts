"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOrg } from "@/lib/auth/dal";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { toTemplate } from "@/lib/labels/load";
import { BUILTIN_TEMPLATES, type LabelKind, labelTemplateSchema } from "@/lib/labels/template";
import { createClient } from "@/lib/supabase/server";

const PAGE = "/configuracoes/etiquetas";
const WRITE = ["configuracoes.gerenciar", "expedicao.gerenciar"] as const;
const UUID = /^[0-9a-f-]{36}$/i;

/** Cria um modelo a partir do embutido do GraphicX ou de outro modelo, e abre o editor. */
export async function createTemplate(kind: LabelKind, fromId: string | null) {
  const { membership } = await requireOrg([...WRITE]);
  if (kind !== "envio" && kind !== "identificacao") return;
  const supabase = await createClient();
  let base = BUILTIN_TEMPLATES[kind];
  if (fromId && UUID.test(fromId)) {
    const { data, error: baseError } = await supabase
      .from("label_templates")
      .select("id, kind, name, width_mm, height_mm, elements, background_path")
      .eq("id", fromId)
      .eq("organization_id", membership.organizationId)
      .maybeSingle();
    if (baseError) throw new Error("Não foi possível ler o modelo de origem. Tente de novo.");
    if (data) base = toTemplate(data);
  }
  const { count, error: countError } = await supabase
    .from("label_templates")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", membership.organizationId)
    .eq("kind", kind);
  // Sem a contagem, o primeiro modelo não viraria o padrão.
  if (countError) throw new Error("Não foi possível criar o modelo. Tente de novo.");
  const { data, error } = await supabase
    .from("label_templates")
    .insert({
      organization_id: membership.organizationId,
      kind,
      name: fromId ? `${base.name} (cópia)`.slice(0, 80) : "Meu modelo",
      width_mm: base.width_mm,
      height_mm: base.height_mm,
      elements: base.elements,
      background_path: base.background_path,
      // O primeiro modelo da gráfica já vira o padrão.
      is_default: !count,
    })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[etiquetas] criar modelo falhou", error?.code ?? "sem linha");
    throw new Error("Não foi possível criar o modelo. Tente de novo.");
  }
  revalidatePath(PAGE);
  redirect(`${PAGE}/${data.id}`);
}

export async function saveTemplate(id: string, input: unknown): Promise<ActionResult> {
  const { membership } = await requireOrg([...WRITE]);
  if (!UUID.test(id)) return { ok: false, error: "Modelo inválido." };
  const parsed = labelTemplateSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira o modelo." };
  const supabase = await createClient();
  const { data: rows, error } = await supabase
    .from("label_templates")
    .update(parsed.data)
    .eq("id", id)
    .eq("organization_id", membership.organizationId)
    .select("id");
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível salvar." }) };
  if (!rows?.length) return { ok: false, error: "Modelo não encontrado. Recarregue a página." };
  revalidatePath(PAGE);
  revalidatePath(`${PAGE}/${id}`);
  return { ok: true, message: "Modelo salvo." };
}

/** Vira o modelo padrão do tipo (o anterior deixa de ser). */
export async function setDefaultTemplate(id: string): Promise<ActionResult> {
  const { membership } = await requireOrg([...WRITE]);
  if (!UUID.test(id)) return { ok: false, error: "Modelo inválido." };
  const supabase = await createClient();
  const { data: t, error: readError } = await supabase
    .from("label_templates")
    .select("kind")
    .eq("id", id)
    .eq("organization_id", membership.organizationId)
    .maybeSingle();
  if (readError)
    return {
      ok: false,
      error: dbErrorMessage(readError, { fallback: "Não foi possível ler o modelo." }),
    };
  if (!t) return { ok: false, error: "Modelo não encontrado." };
  const { data: cleared, error: clearError } = await supabase
    .from("label_templates")
    .update({ is_default: false })
    .eq("organization_id", membership.organizationId)
    .eq("kind", t.kind)
    .eq("is_default", true)
    .select("id");
  if (clearError)
    return {
      ok: false,
      error: dbErrorMessage(clearError, { fallback: "Não foi possível definir o padrão." }),
    };
  const { data: set, error } = await supabase
    .from("label_templates")
    .update({ is_default: true })
    .eq("id", id)
    .eq("organization_id", membership.organizationId)
    .select("id");
  if (error || !set?.length) {
    // Devolve o padrão anterior para a gráfica não ficar sem modelo padrão.
    const previous = (cleared ?? []).map((c) => c.id);
    if (previous.length) {
      const { error: undoError } = await supabase
        .from("label_templates")
        .update({ is_default: true })
        .in("id", previous);
      if (undoError) console.error("[etiquetas] padrão anterior não restaurado", undoError.message);
    }
    if (error)
      return {
        ok: false,
        error: dbErrorMessage(error, { fallback: "Não foi possível definir o padrão." }),
      };
    return { ok: false, error: "Modelo não encontrado. Recarregue a página." };
  }
  revalidatePath(PAGE);
  return { ok: true, message: "Modelo padrão atualizado." };
}

/** Volta a usar o modelo embutido do GraphicX como padrão. */
export async function resetToBuiltinTemplate(kind: LabelKind): Promise<ActionResult> {
  const { membership } = await requireOrg([...WRITE]);
  const supabase = await createClient();
  const { error } = await supabase
    .from("label_templates")
    .update({ is_default: false })
    .eq("organization_id", membership.organizationId)
    .eq("kind", kind)
    .eq("is_default", true);
  if (error)
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível alterar o padrão." }),
    };
  revalidatePath(PAGE);
  return { ok: true, message: "O modelo GraphicX voltou a ser o padrão." };
}

export async function deleteTemplate(id: string): Promise<ActionResult> {
  const { membership } = await requireOrg([...WRITE]);
  if (!UUID.test(id)) return { ok: false, error: "Modelo inválido." };
  const supabase = await createClient();
  const { data: deleted, error } = await supabase
    .from("label_templates")
    .delete()
    .eq("id", id)
    .eq("organization_id", membership.organizationId)
    .select("id");
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível excluir." }) };
  if (!deleted?.length) return { ok: false, error: "Modelo não encontrado. Recarregue a página." };
  revalidatePath(PAGE);
  return { ok: true, message: "Modelo excluído." };
}
