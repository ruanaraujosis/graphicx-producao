import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  API_IP_RATE_LIMIT,
  API_RATE_LIMIT,
  type ApiScope,
  bearerToken,
  hashApiKey,
  looksLikeApiKey,
} from "./rules";
import { clientIp } from "@/lib/client-ip";
import { type RateLimit, rateLimitHit } from "@/lib/rate-limit";

export type ApiContext = {
  organizationId: string;
  keyId: string;
  db: ReturnType<typeof createAdminClient>;
};

/** Resposta de erro da API: { erro: { codigo, mensagem } }. */
export function apiError(status: number, codigo: string, mensagem: string, headers?: HeadersInit) {
  return Response.json({ erro: { codigo, mensagem } }, { status, headers });
}

/** Falha de banco na API: registra o contexto (sem dados do cliente) e responde 500. */
export function apiDbError(contexto: string, error: { code?: string; message?: string }) {
  console.error(`[api/v1] ${contexto}: falha no banco`, error.code ?? "", error.message ?? "");
  return apiError(500, "erro_interno", "Erro interno ao consultar os dados. Tente de novo.");
}

/**
 * Confere o limite de 60/min (por chave e por origem, antes de consultar o banco),
 * a chave (hash) e o escopo. Devolve o contexto ou a resposta de erro. Toda
 * consulta seguinte filtra por organizationId.
 */
export async function authenticateApi(
  request: Request,
  scope: ApiScope,
): Promise<ApiContext | Response> {
  const token = bearerToken(request.headers.get("authorization"));
  if (!token || !looksLikeApiKey(token)) {
    return apiError(
      401,
      "nao_autorizado",
      "Envie a chave no cabeçalho Authorization: Bearer <chave>.",
    );
  }
  const hash = hashApiKey(token);
  const limited = rateLimitResponse(
    await rateLimitHit(`api-ip:${clientIp(request.headers)}`, API_IP_RATE_LIMIT, 60),
    API_IP_RATE_LIMIT,
  );
  if (limited) return limited;
  const keyLimited = rateLimitResponse(
    await rateLimitHit(`api:${hash.slice(0, 32)}`, API_RATE_LIMIT, 60),
    API_RATE_LIMIT,
  );
  if (keyLimited) return keyLimited;

  const db = createAdminClient();
  const { data: key, error: keyError } = await db
    .from("api_keys")
    .select("id, organization_id, scopes, revoked_at, last_used_at")
    .eq("key_hash", hash)
    .maybeSingle();
  if (keyError) {
    console.error("[api/v1] consulta da chave: falha no banco", keyError.code ?? "");
    return apiError(503, "indisponivel", "Serviço indisponível. Tente de novo em instantes.", {
      "Retry-After": "5",
    });
  }
  if (!key || key.revoked_at) {
    return apiError(401, "nao_autorizado", "Chave inválida ou revogada.");
  }
  if (!key.scopes.includes(scope)) {
    return apiError(403, "sem_escopo", `Esta chave não tem o escopo ${scope}.`);
  }
  // Último uso: no máximo uma escrita por minuto por chave.
  if (!key.last_used_at || Date.now() - Date.parse(key.last_used_at) > 60_000) {
    const { error: usedError } = await db
      .from("api_keys")
      .update({ last_used_at: new Date().toISOString() })
      .eq("id", key.id);
    if (usedError) console.error("[api/v1] last_used_at não gravado", usedError.code ?? "");
  }
  return { organizationId: key.organization_id, keyId: key.id, db };
}

/** Resposta para o limite de requisições, ou null se está dentro dele. */
function rateLimitResponse(rl: RateLimit, limit: number) {
  if (rl === "ok") return null;
  if (rl === "erro") {
    return apiError(503, "indisponivel", "Serviço indisponível. Tente de novo em instantes.", {
      "Retry-After": "5",
    });
  }
  return apiError(429, "limite", `Limite de ${limit} requisições por minuto.`, {
    "Retry-After": "60",
  });
}

/** Paginação: ?pagina=1&por_pagina=50 (máx. 100). */
export function pageParams(url: URL) {
  const page = Math.max(1, Number.parseInt(url.searchParams.get("pagina") ?? "1", 10) || 1);
  const size = Math.min(
    100,
    Math.max(1, Number.parseInt(url.searchParams.get("por_pagina") ?? "50", 10) || 50),
  );
  return { page, size, from: (page - 1) * size, to: page * size - 1 };
}

export function pageBody<T>(dados: T[], page: number, size: number, total: number | null) {
  return { dados, pagina: page, por_pagina: size, total: total ?? dados.length };
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
