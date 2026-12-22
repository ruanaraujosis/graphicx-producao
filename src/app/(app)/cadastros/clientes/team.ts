import "server-only";
import { createClient } from "@/lib/supabase/server";

export type TeamOption = { value: string; label: string };

/** Pessoas ativas da gráfica, para escolher o responsável pela carteira. */
export async function loadTeamOptions(organizationId: string): Promise<TeamOption[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("organization_members")
    .select("user_id, profiles(full_name)")
    .eq("organization_id", organizationId)
    .eq("active", true);
  // Sem a lista, salvar o formulário apagaria o responsável: melhor falhar a página.
  if (error) throw new Error(`Não foi possível carregar a equipe: ${error.message}`);
  return (data ?? [])
    .filter((m) => m.profiles)
    .map((m) => ({ value: m.user_id, label: m.profiles?.full_name ?? "" }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}
