import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { refreshTokens } from "./shopee/auth";
import { ShopeeError, type CallLog, type ShopCredentials } from "./shopee/client";
import { requireShopeeConfig } from "./shopee/config";

export type ShopRow = Database["public"]["Tables"]["marketplace_shops"]["Row"];

/**
 * Acesso do servidor às integrações (chave secreta). Usar só em rotas e tarefas
 * que já validaram quem chamou (sessão + permissão, assinatura do aviso ou
 * segredo do processador).
 */
export function admin() {
  return createAdminClient();
}

/** Registra uma chamada (só metadados) para a tela de saúde. */
export function logger(
  shop: Pick<ShopRow, "id" | "organization_id">,
  direction: "saida" | "entrada" = "saida",
) {
  const db = admin();
  return (log: CallLog) => {
    void db.from("marketplace_logs").insert({
      organization_id: shop.organization_id,
      shop_id: shop.id,
      direction,
      endpoint: log.endpoint.slice(0, 200),
      ok: log.ok,
      status_code: log.statusCode,
      duration_ms: log.durationMs,
      request_id: log.requestId,
      error: log.error,
    });
  };
}

export async function loadShop(shopId: string) {
  const { data, error } = await admin()
    .from("marketplace_shops")
    .select("*")
    .eq("id", shopId)
    .maybeSingle();
  // Falha de consulta não é "loja inexistente": quem chama não pode tratá-la como desconectada.
  if (error) throw new Error(`Não foi possível carregar a loja: ${error.message}`);
  return data;
}

const REFRESH_MARGIN_MS = 5 * 60_000;

async function readTokens(shopId: string) {
  const { data, error } = await admin()
    .rpc("marketplace_get_tokens", { p_shop: shopId })
    .maybeSingle();
  if (error) throw new Error(`Não foi possível ler a autorização da loja: ${error.message}`);
  if (!data?.access_token || !data.refresh_token) {
    throw new Error("Loja sem autorização. Conecte de novo em Configurações → Integrações.");
  }
  const expires = data.access_expires_at ? new Date(data.access_expires_at).getTime() : 0;
  return { ...data, access_token: data.access_token, refresh_token: data.refresh_token, expires };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Credenciais válidas da loja: renova o access_token quando falta pouco para
 * vencer (ou quando `force`). Uma renovação por vez (a Shopee troca o refresh_token
 * e o antigo morre): quem não pega a trava espera a outra terminar e relê.
 * Só marca a loja como expirada quando a Shopee recusa a autorização.
 */
export async function shopCredentials(shop: ShopRow, force = false): Promise<ShopCredentials> {
  const db = admin();
  const shopId = Number(shop.external_shop_id);
  const current = await readTokens(shop.id);
  if (!force && current.expires - Date.now() > REFRESH_MARGIN_MS) {
    return { shopId, accessToken: current.access_token };
  }

  const { data: locked, error: lockError } = await db.rpc("marketplace_refresh_lock", {
    p_shop: shop.id,
  });
  if (lockError) throw new Error(`Não foi possível renovar a autorização: ${lockError.message}`);
  if (!locked) {
    // Outra renovação em andamento: espera e usa o token que ela gravar.
    for (let i = 0; i < 4; i++) {
      await sleep(1500);
      const again = await readTokens(shop.id);
      if (again.access_token !== current.access_token && again.expires > Date.now()) {
        return { shopId, accessToken: again.access_token };
      }
    }
    throw new Error("A renovação da autorização da loja está em andamento. Tente de novo.");
  }

  // Com a trava: outra renovação pode ter terminado entre a leitura e a trava.
  const fresh = await readTokens(shop.id);
  if (
    fresh.access_token !== current.access_token &&
    fresh.expires - Date.now() > REFRESH_MARGIN_MS
  ) {
    return { shopId, accessToken: fresh.access_token };
  }

  let tokens: Awaited<ReturnType<typeof refreshTokens>>;
  try {
    tokens = await refreshTokens(requireShopeeConfig(), fresh.refresh_token, shopId, {
      onLog: logger(shop),
    });
  } catch (e) {
    // Refresh_token inválido vem às vezes como error_param, com a mensagem citando o token.
    const expired =
      e instanceof ShopeeError &&
      (e.isAuth || /refresh/i.test(e.code) || /refresh[_ ]?token/i.test(e.message));
    const { error: unlockError } = await db.rpc("marketplace_refresh_unlock", { p_shop: shop.id });
    if (unlockError) console.error("[shopee] trava de renovação não liberada", unlockError.message);
    const { error } = await db
      .from("marketplace_shops")
      .update(
        expired
          ? {
              status: "expirada",
              last_error:
                "A autorização da loja expirou. Conecte de novo em Configurações → Integrações.",
            }
          : { last_error: "Não foi possível renovar a autorização agora; tentaremos de novo." },
      )
      .eq("id", shop.id);
    if (error) console.error("[shopee] status da loja não gravado", error.message);
    throw e;
  }

  // A Shopee já trocou o refresh_token: gravar é obrigatório (tenta duas vezes).
  const save = () =>
    db.rpc("marketplace_save_tokens", {
      p_shop: shop.id,
      p_access: tokens.accessToken,
      p_refresh: tokens.refreshToken,
      p_access_expires: tokens.accessExpiresAt.toISOString(),
      p_refresh_expires: tokens.refreshExpiresAt.toISOString(),
    });
  let { error: saveError } = await save();
  if (saveError) ({ error: saveError } = await save());
  if (saveError) {
    console.error("[shopee] tokens renovados não gravados", saveError.message);
    throw new Error("A autorização foi renovada, mas não foi possível gravá-la. Tente de novo.");
  }
  return { shopId, accessToken: tokens.accessToken };
}
