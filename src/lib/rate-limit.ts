import "server-only";
import { unstable_rethrow } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Resultado do limite de tentativas. Falha fechado: se o banco não responder, a ação é
 * barrada ("erro"), nunca liberada — senão uma queda viraria tentativas ilimitadas de
 * senha ou de código.
 */
export type RateLimit = "ok" | "limite" | "erro";

export const RATE_LIMIT_MESSAGES = {
  limite: "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
  erro: "Não foi possível conferir agora. Tente de novo em instantes.",
} as const;

/** Só código e mensagem: detalhes do banco podem repetir a chave (que pode ter e-mail). */
function describeError(e: unknown) {
  if (e && typeof e === "object" && "message" in e) {
    const code = "code" in e && e.code ? `${String(e.code)} ` : "";
    return code + String(e.message);
  }
  return String(e);
}

/** Conta uma tentativa na chave e diz se ainda está dentro do limite da janela. */
export async function rateLimitHit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimit> {
  try {
    const { data } = await createAdminClient()
      .rpc("rate_limit_hit", {
        p_key: key,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      })
      // Lança em vez de devolver o erro: assim o fim de uma pré-renderização chega ao Next.
      .throwOnError();
    if (typeof data !== "boolean") {
      console.error("[limite] rate_limit_hit falhou", key.split(":")[0], "resposta inesperada");
      return "erro";
    }
    return data ? "ok" : "limite";
  } catch (e) {
    // Pré-renderização encerrada pelo Next: não é falha do banco; o Next descarta esse resultado.
    unstable_rethrow(e);
    console.error("[limite] rate_limit_hit falhou", key.split(":")[0], describeError(e));
    return "erro";
  }
}

/** Só consulta (não conta tentativa): a chave já passou do limite na janela? */
export async function rateLimitBlocked(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimit> {
  try {
    const { data } = await createAdminClient()
      .rpc("rate_limit_blocked", {
        p_key: key,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      })
      // Lança em vez de devolver o erro: assim o fim de uma pré-renderização chega ao Next.
      .throwOnError();
    if (typeof data !== "boolean") {
      console.error("[limite] rate_limit_blocked falhou", key.split(":")[0], "resposta inesperada");
      return "erro";
    }
    return data ? "limite" : "ok";
  } catch (e) {
    // Pré-renderização encerrada pelo Next: não é falha do banco; o Next descarta esse resultado.
    unstable_rethrow(e);
    console.error("[limite] rate_limit_blocked falhou", key.split(":")[0], describeError(e));
    return "erro";
  }
}
