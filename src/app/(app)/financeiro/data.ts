import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Opções dos formulários de contas a pagar. */
export async function payableOptions(org: string) {
  const supabase = await createClient();
  const [suppliers, categories] = await Promise.all([
    supabase
      .from("suppliers")
      .select("id, name")
      .eq("organization_id", org)
      .eq("active", true)
      .order("name"),
    supabase
      .from("expense_categories")
      .select("id, name, active")
      .eq("organization_id", org)
      .order("name"),
  ]);
  if (suppliers.error || categories.error) {
    throw new Error(
      `Opções de contas a pagar indisponíveis: ${(suppliers.error ?? categories.error)?.message}`,
    );
  }
  return {
    suppliers: (suppliers.data ?? []).map((s) => ({ value: s.id, label: s.name })),
    categoryOptions: (categories.data ?? [])
      .filter((c) => c.active)
      .map((c) => ({ value: c.id, label: c.name })),
    categories: categories.data ?? [],
  };
}

/** Faturamento confirmado desde uma data (competência), agrupado por dia. */
export async function revenueSince(org: string, fromIso: string) {
  const supabase = await createClient();
  // Somado por dia (em São Paulo) no banco: a API devolve no máximo 1000 linhas.
  const { data, error } = await supabase.rpc("revenue_by_day", { p_org: org, p_from: fromIso });
  if (error) throw new Error(`Faturamento indisponível: ${error.message}`);
  return (data ?? []).map((r) => ({ total: Number(r.total), day: r.day }));
}
