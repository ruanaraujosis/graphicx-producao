import { cn } from "cn";
import { formatCurrency } from "@/lib/format";
import {
  bucketLabel,
  type Group,
  heatmapMatrix,
  type SalesReport,
  WEEKDAYS,
} from "@/lib/reports/sales";

/** Evolução da receita bruta: barras do período e marcador do período anterior. */
export function EvolutionChart({ series, group }: { series: SalesReport["series"]; group: Group }) {
  const max = Math.max(1, ...series.map((s) => Math.max(s.gross, s.prev_gross)));
  const step = Math.max(1, Math.ceil(series.length / 8));
  return (
    <figure className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded-sm bg-primary" />
          Receita bruta do período
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-3 rounded-full bg-foreground/60" />
          Período anterior
        </span>
      </div>
      <div
        className="flex h-48 items-end gap-0.5 border-b border-border"
        role="img"
        aria-label="Gráfico da receita bruta por período; os valores estão na tabela abaixo."
      >
        {series.map((s) => (
          <div
            key={s.bucket}
            className="group relative flex h-full min-w-0 flex-1 items-end"
            title={`${bucketLabel(s.bucket, group)}: ${formatCurrency(s.gross)} em ${s.orders} pedido(s) · anterior ${formatCurrency(s.prev_gross)}`}
          >
            <div
              className="w-full rounded-t-[4px] bg-primary transition-opacity group-hover:opacity-80"
              style={{ height: `${(s.gross / max) * 100}%` }}
            />
            {s.prev_gross > 0 && (
              <div
                aria-hidden
                className="absolute inset-x-0 h-0.5 rounded-full bg-foreground/60"
                style={{ bottom: `${(s.prev_gross / max) * 100}%` }}
              />
            )}
          </div>
        ))}
      </div>
      <div className="flex gap-0.5 text-[11px] text-muted-foreground" aria-hidden>
        {series.map((s, i) => (
          <span key={s.bucket} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
            {i % step === 0 ? bucketLabel(s.bucket, group) : ""}
          </span>
        ))}
      </div>
      <details className="text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-primary md:min-h-8">
          Ver em tabela
        </summary>
        <div className="mt-2 max-h-72 overflow-auto rounded-xl border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-left">
              <tr>
                <th className="px-3 py-2 font-medium">Período</th>
                <th className="px-3 py-2 text-right font-medium">Pedidos</th>
                <th className="px-3 py-2 text-right font-medium">Bruta</th>
                <th className="px-3 py-2 text-right font-medium">Líquida</th>
                <th className="px-3 py-2 text-right font-medium">Anterior</th>
              </tr>
            </thead>
            <tbody>
              {series.map((s) => (
                <tr key={s.bucket} className="border-t">
                  <td className="px-3 py-1.5">{bucketLabel(s.bucket, group)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{s.orders}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatCurrency(s.gross)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{formatCurrency(s.net)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">
                    {formatCurrency(s.prev_gross)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

const LEVELS = ["bg-muted", "bg-primary/20", "bg-primary/45", "bg-primary/70", "bg-primary"];

function level(value: number, max: number) {
  if (!value || !max) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4)));
}

/** Dias e horários de pico: quantidade de pedidos por dia da semana e hora. */
export function Heatmap({ cells }: { cells: SalesReport["heatmap"] }) {
  const { matrix, max } = heatmapMatrix(cells);
  return (
    <figure className="flex flex-col gap-3">
      <div
        tabIndex={0}
        className="overflow-x-auto rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <table className="border-separate border-spacing-0.5 text-[11px] text-muted-foreground">
          <caption className="sr-only">Pedidos por dia da semana (linhas) e hora (colunas)</caption>
          <thead>
            <tr>
              <th scope="col" className="w-9" />
              {Array.from({ length: 24 }, (_, h) => (
                <th key={h} scope="col" className="w-5 min-w-5 font-normal">
                  {h % 3 === 0 ? `${h}h` : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matrix.map((row, d) => (
              <tr key={WEEKDAYS[d]}>
                <th scope="row" className="pr-1 text-left font-medium">
                  {WEEKDAYS[d]}
                </th>
                {row.map((value, h) => (
                  <td
                    key={h}
                    title={`${WEEKDAYS[d]}, ${h}h: ${value} pedido(s)`}
                    className={cn("size-5 min-w-5 rounded-[4px]", LEVELS[level(value, max)])}
                  >
                    <span className="sr-only">{value}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        Menos
        {LEVELS.map((c) => (
          <span key={c} aria-hidden className={cn("size-3 rounded-sm", c)} />
        ))}
        Mais
        <span className="ml-2">(máximo: {max} pedido(s) na mesma hora)</span>
      </div>
    </figure>
  );
}

/** Barra horizontal de participação (canais, perfis). */
export function ShareBar({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 w-20 overflow-hidden rounded-full bg-muted" aria-hidden>
        <span
          className="block h-full rounded-full bg-primary"
          style={{ width: `${Math.min(100, value)}%` }}
        />
      </span>
      <span className="tabular-nums">{value.toLocaleString("pt-BR")}%</span>
    </span>
  );
}
