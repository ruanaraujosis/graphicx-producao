"use client";

import { BellRing } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { askNotification, systemNotify, useCanAskNotification } from "@/lib/browser-notify";
import { artLinkState } from "./actions";

const INTERVAL_MS = 15_000;

/**
 * Mantém o link do cliente em dia sem recarregar: consulta o estado do pedido a
 * cada 15 s (só com a página visível) e, quando muda, atualiza a tela. Prova
 * nova gera aviso na página e, se o cliente permitir, no aparelho.
 */
export function LiveRefresh({
  token,
  stamp,
  pendingVersion,
}: {
  token: string;
  stamp: string | null;
  pendingVersion: string | null;
}) {
  const router = useRouter();
  const last = useRef({ stamp, pendingVersion });
  const canAsk = useCanAskNotification();

  useEffect(() => {
    last.current = { stamp, pendingVersion };
  }, [stamp, pendingVersion]);

  useEffect(() => {
    let busy = false;
    let tick = 0;
    const check = async (force = false) => {
      tick += 1;
      // Em segundo plano, consulta na metade do ritmo (só para poder avisar).
      if (busy || (!force && document.hidden && tick % 2 === 1)) return;
      busy = true;
      try {
        const s = await artLinkState(token);
        if (!s || s.stamp === last.current.stamp) return;
        const newProof = s.pendingVersion && s.pendingVersion !== last.current.pendingVersion;
        last.current = { stamp: s.stamp, pendingVersion: s.pendingVersion };
        router.refresh();
        if (newProof) {
          toast.success("Chegou uma nova prova da sua arte. Confira abaixo!");
          void systemNotify("Nova prova da sua arte", "Toque para conferir e aprovar.");
        }
      } catch {
        // Sem conexão: tenta de novo no próximo ciclo.
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void check(), INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void check(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [token, router]);

  if (!canAsk) return null;
  return (
    <div className="flex flex-col gap-2 rounded-2xl border bg-card p-4 text-sm shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <p className="text-muted-foreground">
        Esta página se atualiza sozinha. Quer um aviso neste aparelho quando chegar uma prova nova?
      </p>
      <Button
        variant="outline"
        className="min-h-11 shrink-0"
        onClick={async () => {
          const ok = await askNotification();
          if (ok) toast.success("Pronto! Deixe esta página aberta para receber o aviso.");
        }}
      >
        <BellRing />
        Avisar quando chegar
      </Button>
    </div>
  );
}
