"use client";

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Erro inesperado numa tela do app: mantém o menu e oferece tentar de novo,
 * em vez da página de erro padrão (em inglês e sem a moldura).
 */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <TriangleAlert className="size-10 text-destructive" aria-hidden />
      <h1 className="text-lg font-semibold">Não foi possível carregar esta tela</h1>
      <p className="text-sm text-muted-foreground">
        Pode ser uma instabilidade passageira. Tente de novo; se continuar, avise o administrador da
        gráfica.
      </p>
      <Button className="min-h-11" onClick={() => retry()}>
        Tentar de novo
      </Button>
    </div>
  );
}
