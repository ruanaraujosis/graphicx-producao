import { TriangleAlert } from "lucide-react";
import { cn } from "cn";

/**
 * Aviso de que uma leitura falhou. Use no lugar do "vazio" ou do R$ 0,00, que
 * pareceriam o resultado real.
 */
export function LoadError({
  what,
  className,
}: {
  /** O que não carregou, ex.: "as contas a pagar". */
  what: string;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive",
        className,
      )}
    >
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>Não foi possível carregar {what}. Tente recarregar a página.</p>
    </div>
  );
}

/** Aviso discreto de que a lista foi cortada no limite da consulta. */
export function LimitNotice({ limit, what = "pedidos" }: { limit: number; what?: string }) {
  return (
    <p className="rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
      Mostrando os primeiros {limit} {what}. Conclua ou avance os mais antigos para ver o restante.
    </p>
  );
}
