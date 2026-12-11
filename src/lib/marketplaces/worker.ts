import "server-only";
import { ShopeeError } from "./shopee/client";
import { handlers, PermanentError } from "./handlers";
import { admin, loadShop } from "./store";

/** Processa um lote da fila. Chamado pelo relógio do banco (pg_cron) ou logo após um aviso. */
export async function processJobs(limit = 20) {
  const db = admin();
  const { data: jobs, error } = await db.rpc("marketplace_claim_jobs", { p_limit: limit });
  if (error) throw new Error(`Fila indisponível: ${error.message}`);

  let done = 0;
  let failed = 0;
  for (const job of jobs ?? []) {
    const handler = handlers[job.kind];
    try {
      if (!handler) throw new Error(`Tarefa "${job.kind}" ainda não suportada.`);
      const shop = await loadShop(job.shop_id);
      if (!shop || shop.status === "desconectada") throw new Error("Loja desconectada.");
      await handler({ job, shop });
      const finished = await db.rpc("marketplace_finish_job", { p_job: job.id, p_ok: true });
      if (finished.error)
        console.error("[fila] não foi possível concluir a tarefa", {
          jobId: job.id,
          kind: job.kind,
          error: finished.error.message,
        });
      const synced = await db
        .from("marketplace_shops")
        .update({ last_sync_at: new Date().toISOString() })
        .eq("id", shop.id);
      if (synced.error)
        console.error("[fila] não foi possível gravar a última sincronização", {
          shopId: shop.id,
          error: synced.error.message,
        });
      done++;
    } catch (e) {
      const message =
        e instanceof ShopeeError
          ? `${e.code}: ${e.message}`
          : e instanceof Error
            ? e.message
            : "Erro desconhecido.";
      // Erro que repetir não resolve (falta dado no cadastro): vai direto para "erro".
      const { error: saveErr } =
        e instanceof PermanentError
          ? await db
              .from("marketplace_jobs")
              .update({
                status: "erro",
                last_error: message.slice(0, 2000),
                finished_at: new Date().toISOString(),
              })
              .eq("id", job.id)
          : await db.rpc("marketplace_finish_job", {
              p_job: job.id,
              p_ok: false,
              p_error: message,
            });
      if (saveErr)
        console.error("[fila] não foi possível gravar a falha da tarefa", {
          jobId: job.id,
          kind: job.kind,
          jobError: message,
          error: saveErr.message,
        });
      failed++;
    }
  }
  return { claimed: jobs?.length ?? 0, done, failed };
}
