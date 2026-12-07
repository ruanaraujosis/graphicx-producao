import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { slaConfigFrom, type SlaConfig } from "./sla";

/** Regras do SLA da gráfica (com os padrões quando ela ainda não configurou). */
export async function loadSlaConfig(
  supabase: SupabaseClient<Database>,
  organizationId: string,
): Promise<SlaConfig> {
  const [settings, holidays] = await Promise.all([
    supabase
      .from("sla_settings")
      .select("hours_mode, schedule, warning_pct, critical_pct")
      .eq("organization_id", organizationId)
      .maybeSingle(),
    supabase
      .from("sla_holidays")
      .select("day")
      .eq("organization_id", organizationId)
      .order("day"),
  ]);
  return slaConfigFrom(
    settings.data,
    (holidays.data ?? []).map((h) => h.day),
  );
}
