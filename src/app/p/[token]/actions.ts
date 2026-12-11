"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { clientIp, isTokenFormat } from "@/app/a/[token]/link";
import type { ActionResult } from "@/lib/crud";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Resposta do cliente à proposta (sem login). Quem autoriza é o token: o banco
 * confere o link, a validade e se o orçamento mudou depois do envio.
 */

const responseSchema = z
  .object({
    decision: z.enum(["aceita", "ajuste"]),
    name: z.string().trim().min(2, "Informe seu nome.").max(120),
    comment: z.string().trim().max(2000).optional(),
  })
  .refine((v) => v.decision === "aceita" || (v.comment && v.comment.length >= 3), {
    message: "Conte o que precisa ajustar.",
    path: ["comment"],
  });

export async function respondQuote(token: string, input: unknown): Promise<ActionResult> {
  if (!isTokenFormat(token)) return { ok: false, error: "Link inválido." };
  const parsed = responseSchema.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Resposta inválida." };

  const h = await headers();
  const ip = clientIp(h);
  const admin = createAdminClient();
  const { data: allowed } = await admin.rpc("rate_limit_hit", {
    p_key: `proposta-resposta:${ip}`,
    p_limit: 20,
    p_window_seconds: 600,
  });
  if (allowed === false)
    return { ok: false, error: "Muitas tentativas. Espere alguns minutos e tente de novo." };

  const v = parsed.data;
  const { error } = await admin.rpc("respond_quote", {
    p_token: token,
    p_decision: v.decision,
    p_comment: v.comment || null,
    p_name: v.name,
    p_ip: ip === "desconhecido" ? null : ip,
    p_user_agent: h.get("user-agent")?.slice(0, 500) ?? null,
  });
  if (error) {
    const known = ["42501", "23514", "22023"].includes(error.code ?? "");
    return { ok: false, error: known ? error.message : "Não foi possível registrar sua resposta." };
  }
  revalidatePath(`/p/${token}`);
  return {
    ok: true,
    message:
      v.decision === "aceita"
        ? "Proposta aceita! A gráfica já foi avisada e vai seguir com o seu pedido."
        : "Pedido de ajuste enviado. A gráfica vai revisar e mandar uma nova proposta.",
  };
}
