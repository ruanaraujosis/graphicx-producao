import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { postWebhook } from "./deliver";
import { signWebhook } from "./rules";

const TIMEOUT_MS = 8_000;

/**
 * Entrega um lote de avisos. Sucesso = resposta 2xx; o resto volta para a fila
 * com espera crescente (webhook_finish). O log guarda só o status e um erro curto,
 * nunca o segredo nem a resposta do destino.
 */
export async function processWebhooks(limit = 20) {
  const db = createAdminClient();
  const { data: batch, error } = await db.rpc("webhook_claim", { p_limit: limit });
  if (error) throw new Error(`Fila de webhooks indisponível: ${error.message}`);

  let sent = 0;
  let failed = 0;
  await Promise.all(
    (batch ?? []).map(async (delivery) => {
      const body = JSON.stringify(delivery.payload);
      const timestamp = Math.floor(Date.now() / 1000);
      const { status, problem } = await postWebhook(
        delivery.url,
        {
          "Content-Type": "application/json",
          "User-Agent": "graphicX-Webhooks/1",
          "X-GraphicX-Event": delivery.event,
          "X-GraphicX-Delivery": delivery.event_id,
          "X-GraphicX-Signature": signWebhook(delivery.secret, timestamp, body),
        },
        body,
        TIMEOUT_MS,
      );
      const { error: finishError } = await db.rpc("webhook_finish", {
        p_id: delivery.id,
        p_ok: !problem,
        p_status: status,
        p_error: problem,
      });
      // Sem gravar o resultado, a entrega fica "processando" e o claim a solta em 10 min.
      if (finishError) console.error("[webhooks] webhook_finish falhou", finishError.message);
      if (problem) failed++;
      else sent++;
    }),
  );
  return { claimed: batch?.length ?? 0, sent, failed };
}
