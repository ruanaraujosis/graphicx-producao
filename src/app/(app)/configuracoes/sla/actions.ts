"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import type { ActionResult } from "@/lib/crud";
import { nationalHolidays } from "@/lib/orders/holidays";
import { createClient } from "@/lib/supabase/server";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use o formato 08:00.");
const day = z
  .object({ start: time, end: time })
  .refine((d) => d.end > d.start, { message: "O fim do expediente vem depois do início." })
  .nullable();

const settingsSchema = z
  .object({
    hours_mode: z.enum(["corridas", "comerciais"]),
    schedule: z.array(day).length(7),
    warning_pct: z.number().min(1, "Use de 1 a 100%.").max(100, "Use de 1 a 100%."),
    critical_pct: z.number().min(0, "Use de 0 a 99%.").max(99, "Use de 0 a 99%."),
  })
  .refine((v) => v.critical_pct < v.warning_pct, {
    path: ["critical_pct"],
    message: "O limite crítico precisa ser menor que o de atenção.",
  })
  .refine((v) => v.hours_mode === "corridas" || v.schedule.some(Boolean), {
    path: ["schedule"],
    message: "Em horas comerciais, abra pelo menos um dia da semana.",
  });

function refresh() {
  for (const p of ["/configuracoes/sla", "/pedidos", "/pcp", "/painel/producao", "/relatorios/sla"])
    revalidatePath(p);
}

export async function saveSlaSettings(input: unknown): Promise<ActionResult> {
  const { membership } = await requireOrg("configuracoes.gerenciar");
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira os dados." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("sla_settings")
    .upsert({ organization_id: membership.organizationId, ...parsed.data });
  if (error) return { ok: false, error: "Não foi possível salvar as regras do SLA." };
  refresh();
  return { ok: true, message: "Regras do SLA salvas." };
}

const holidaySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha a data."),
  name: z.string().trim().min(2, "Dê um nome ao feriado.").max(80),
});

export async function addHoliday(input: unknown): Promise<ActionResult> {
  const { membership } = await requireOrg("configuracoes.gerenciar");
  const parsed = holidaySchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Confira os dados." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("sla_holidays")
    .insert({ organization_id: membership.organizationId, ...parsed.data });
  if (error)
    return {
      ok: false,
      error:
        error.code === "23505"
          ? "Essa data já está no calendário."
          : "Não foi possível incluir o feriado.",
    };
  refresh();
  return { ok: true, message: "Feriado incluído." };
}

export async function removeHoliday(id: string): Promise<ActionResult> {
  const { membership } = await requireOrg("configuracoes.gerenciar");
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Feriado inválido." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("sla_holidays")
    .delete()
    .eq("id", id)
    .eq("organization_id", membership.organizationId);
  if (error) return { ok: false, error: "Não foi possível remover o feriado." };
  refresh();
  return { ok: true, message: "Feriado removido." };
}

export async function addNationalHolidays(year: number): Promise<ActionResult> {
  const { membership } = await requireOrg("configuracoes.gerenciar");
  if (!Number.isInteger(year) || year < 2020 || year > 2100)
    return { ok: false, error: "Ano inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("sla_holidays").upsert(
    nationalHolidays(year).map((h) => ({ organization_id: membership.organizationId, ...h })),
    { onConflict: "organization_id,day", ignoreDuplicates: true },
  );
  if (error) return { ok: false, error: "Não foi possível incluir os feriados." };
  refresh();
  return { ok: true, message: `Feriados nacionais de ${year} incluídos.` };
}
