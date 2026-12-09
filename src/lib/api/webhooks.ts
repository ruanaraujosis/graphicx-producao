import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { signWebhook } from "./rules";

const TIMEOUT_MS = 10_000;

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
      let status: number | undefined;
      let problem: string | undefined;
      try {
        const response = await fetch(delivery.url, {
          method: "POST",
          redirect: "manual",
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "graphicX-Webhooks/1",
            "X-GraphicX-Event": delivery.event,
            "X-GraphicX-Delivery": delivery.event_id,
            "X-GraphicX-Signature": signWebhook(delivery.secret, timestamp, body),
          },
          body,
        });
        status = response.status;
        if (!response.ok) problem = `O destino respondeu ${response.status}.`;
        await response.body?.cancel();
      } catch (e) {
        problem =
          e instanceof Error && e.name === "TimeoutError"
            ? "O destino não respondeu em 10 s."
            : "Não foi possível conectar ao destino.";
      }
      await db.rpc("webhook_finish", {
        p_id: delivery.id,
        p_ok: !problem,
        p_status: status,
        p_error: problem,
      });
      if (problem) failed++;
      else sent++;
    }),
  );
  return { claimed: batch?.length ?? 0, sent, failed };
}
