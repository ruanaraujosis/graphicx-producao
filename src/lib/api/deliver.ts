import "server-only";
import { request } from "node:https";
import type { LookupFunction } from "node:net";
import { isIP } from "node:net";
import { BlockedAddressError, isPublicIp, safeLookup } from "./ssrf";

export type DeliveryResult = { status?: number; problem?: string };

/**
 * POST do webhook: só https, sem seguir redirecionamento (3xx é falha), com tempo
 * máximo e o lookup que recusa a rede interna. Nunca lê o corpo da resposta.
 */
export function postWebhook(
  url: string,
  headers: Record<string, string>,
  body: string,
  timeoutMs: number,
  lookup: LookupFunction = safeLookup(),
): Promise<DeliveryResult> {
  return new Promise((resolve) => {
    let target: URL;
    try {
      target = new URL(url);
    } catch {
      return resolve({ problem: "Endereço do destino inválido." });
    }
    if (target.protocol !== "https:") return resolve({ problem: "O destino precisa ser https." });
    // O lookup não roda para IP literal: confere aqui.
    const literal = target.hostname.replace(/^\[|\]$/g, "");
    if (isIP(literal) && !isPublicIp(literal)) {
      return resolve({ problem: new BlockedAddressError().message });
    }
    // Sem proxy: o lookup precisa resolver o próprio destino.

    let settled = false;
    const finish = (result: DeliveryResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    let req: ReturnType<typeof request>;
    try {
      req = request(
        target,
        {
          method: "POST",
          lookup,
          headers: { ...headers, "Content-Length": Buffer.byteLength(body).toString() },
        },
        (res) => {
          const status = res.statusCode ?? 0;
          // Não lê o corpo: fecha logo para o destino não segurar a conexão.
          res.destroy();
          if (status >= 300 && status < 400) {
            finish({ status, problem: "Redirecionamento não permitido." });
          } else if (status < 200 || status >= 300) {
            finish({ status, problem: `O destino respondeu ${status}.` });
          } else {
            finish({ status });
          }
        },
      );
    } catch {
      return resolve({ problem: "Não foi possível montar a requisição para o destino." });
    }
    const timer = setTimeout(() => {
      req.destroy();
      finish({ problem: `O destino não respondeu em ${Math.round(timeoutMs / 1000)} s.` });
    }, timeoutMs);
    req.on("error", (e) => {
      finish({
        problem:
          e instanceof BlockedAddressError ? e.message : "Não foi possível conectar ao destino.",
      });
    });
    req.end(body);
  });
}
