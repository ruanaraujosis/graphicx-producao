"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import { filtersFromParams, segmentNameSchema } from "@/lib/crm/segments";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { createClient } from "@/lib/supabase/server";

const PATH = "/cadastros/clientes/segmentos";

/** Salva os filtros da tela (query string) como segmento; com id, atualiza o segmento. */
export async function saveSegment(
  segmentId: string | null,
  name: string,
  query: string,
): Promise<ActionResult & { id?: string }> {
  const { membership } = await requireOrg("crm.gerenciar");
  const id = segmentId === null ? null : z.uuid().safeParse(segmentId);
  if (id && !id.success) return { ok: false, error: "Segmento inválido." };
  const parsedName = segmentNameSchema.safeParse(name);
  if (!parsedName.success) return { ok: false, error: parsedName.error.issues[0].message };
  if (typeof query !== "string" || query.length > 2000)
    return { ok: false, error: "Confira os filtros." };
  const filters = filtersFromParams(Object.fromEntries(new URLSearchParams(query)));
  if (!filters.ok) return { ok: false, error: filters.error };

  const supabase = await createClient();
  const org = membership.organizationId;
  const row = { name: parsedName.data, filters: filters.filters };
  const { data, error } = id
    ? await supabase
        .from("customer_segments")
        .update(row)
        .eq("id", id.data)
        .eq("organization_id", org)
        .select("id")
    : await supabase
        .from("customer_segments")
        .insert({ ...row, organization_id: org })
        .select("id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, {
        unique: "Já existe um segmento com esse nome.",
        fallback: "Não foi possível salvar o segmento.",
      }),
    };
  }
  const saved = data?.[0]?.id;
  if (!saved) return { ok: false, error: "Segmento não encontrado." };
  revalidatePath(PATH);
  return { ok: true, message: id ? "Segmento atualizado." : "Segmento salvo.", id: saved };
}

export async function deleteSegment(segmentId: string): Promise<ActionResult> {
  const { membership } = await requireOrg("crm.gerenciar");
  const id = z.uuid().safeParse(segmentId);
  if (!id.success) return { ok: false, error: "Segmento inválido." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customer_segments")
    .delete()
    .eq("id", id.data)
    .eq("organization_id", membership.organizationId)
    .select("id");
  if (error) {
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível apagar o segmento." }),
    };
  }
  if (!data?.length) return { ok: false, error: "Segmento não encontrado." };
  revalidatePath(PATH);
  return { ok: true, message: "Segmento apagado." };
}
