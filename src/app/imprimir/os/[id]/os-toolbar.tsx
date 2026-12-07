"use client";

import { Printer } from "lucide-react";
import Link from "next/link";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { OS_MODEL_COOKIE, OS_MODELS, type OsModel } from "@/lib/orders/service-order";

/** Guarda o modelo escolhido para as próximas impressões (neste aparelho). */
function remember(m: OsModel) {
  document.cookie = `${OS_MODEL_COOKIE}=${m}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

/** Barra da OS (some no papel): escolher o modelo e imprimir. A escolha fica guardada. */
export function OsToolbar({
  orderId,
  model,
  summary,
  warnings,
}: {
  orderId: string;
  model: OsModel;
  summary: string;
  warnings: string[];
}) {
  return (
    <div className="sticky top-0 z-10 flex flex-col gap-2 border-b bg-background px-4 py-3 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted-foreground">{summary}</p>
        <nav aria-label="Modelo da OS" className="flex flex-wrap gap-2">
          {(Object.keys(OS_MODELS) as OsModel[]).map((m) => (
            <Link
              key={m}
              href={`/imprimir/os/${orderId}?modelo=${m}`}
              onClick={() => remember(m)}
              replace
              aria-current={model === m ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full border px-4 text-sm md:min-h-9",
                model === m
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card hover:bg-muted",
              )}
            >
              {OS_MODELS[m]}
            </Link>
          ))}
        </nav>
        <Button
          className="min-h-11 md:min-h-9"
          onClick={() => {
            remember(model);
            window.print();
          }}
        >
          <Printer />
          Imprimir
        </Button>
      </div>
      {warnings.length > 0 && (
        <ul className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
