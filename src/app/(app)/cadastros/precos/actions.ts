"use server";

import { revalidatePath } from "next/cache";
import { requireOrg } from "@/lib/auth/dal";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { SALES_CHANNELS } from "@/lib/catalog/pricing";
import { createClient } from "@/lib/supabase/server";
import { rulesSchema } from "./schema";

export async function saveChannelRules(raw: Record<string, unknown>): Promise<ActionResult> {
  const { membership } = await requireOrg("cadastros.gerenciar");
  const parsed = rulesSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const supabase = await createClient();
  const rows = SALES_CHANNELS.map((channel) => ({
    organization_id: membership.organizationId,
    channel,
    adjustment_pct: parsed.data[channel],
  }));
  const { error } = await supabase
    .from("channel_price_rules")
    .upsert(rows, { onConflict: "organization_id,channel" });
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível salvar." }) };

  revalidatePath("/cadastros/precos");
  revalidatePath("/cadastros/produtos", "layout");
  return { ok: true, message: "Ajustes de preço por canal salvos." };
}
