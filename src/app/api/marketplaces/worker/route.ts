import type { NextRequest } from "next/server";
import { sameSecret } from "@/lib/marketplaces/oauth";
import { processWebhooks } from "@/lib/api/webhooks";
import { processJobs } from "@/lib/marketplaces/worker";

export const maxDuration = 60;

/** O relógio do banco (pg_cron) chama esta rota com o segredo do processador. */
function authorized(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 32) return false;
  return sameSecret(`Bearer ${secret}`, request.headers.get("authorization") ?? "");
}

/** Processador da fila das integrações e das entregas de webhooks. */
export async function POST(request: NextRequest) {
  if (!authorized(request)) return new Response("Não autorizado.", { status: 401 });
  const [jobs, webhooks] = await Promise.allSettled([processJobs(20), processWebhooks(20)]);
  return Response.json({
    jobs: jobs.status === "fulfilled" ? jobs.value : { erro: String(jobs.reason) },
    webhooks: webhooks.status === "fulfilled" ? webhooks.value : { erro: String(webhooks.reason) },
  });
}
