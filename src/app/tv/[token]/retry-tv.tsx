"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";

const RETRY_MS = 30_000;

/** Falha passageira ao carregar o painel: mantém o link salvo e tenta de novo a cada 30 s. */
export function RetryTv() {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), RETRY_MS);
    return () => clearInterval(id);
  }, [router]);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
      <Loader2 className="size-12 animate-spin text-muted-foreground" aria-hidden />
      <p role="status" className="text-xl text-muted-foreground">
        Sem conexão, tentando de novo...
      </p>
    </main>
  );
}
