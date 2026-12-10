import { formatCurrency } from "@/lib/format";
import type { QuoteSnapshot } from "@/lib/orders/quote";

/**
 * Itens e totais da proposta, como foram enviados (retrato da versão). Respeita a
 * configuração "preço de cada item" ou "só o total". Usado no link e na impressão.
 */
export function QuoteItems({ snapshot }: { snapshot: QuoteSnapshot }) {
  const showPrices = snapshot.display === "itens";
  const qty = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
  return (
    <div className="flex flex-col gap-3">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-2 pr-2 font-medium">Item</th>
            <th className="py-2 pr-2 text-right font-medium">Qtd.</th>
            {showPrices && (
              <>
                <th className="hidden py-2 pr-2 text-right font-medium sm:table-cell print:table-cell">
                  Preço
                </th>
                <th className="py-2 text-right font-medium">Total</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {snapshot.items.map((i, n) => (
            <tr key={n} className="border-b align-top last:border-0">
              <td className="py-2 pr-2">{i.description}</td>
              <td className="py-2 pr-2 text-right whitespace-nowrap">{qty(i.quantity)}</td>
              {showPrices && (
                <>
                  <td className="hidden py-2 pr-2 text-right whitespace-nowrap sm:table-cell print:table-cell">
                    {formatCurrency(i.price)}
                  </td>
                  <td className="py-2 text-right whitespace-nowrap">{formatCurrency(i.total)}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="ml-auto flex w-full max-w-xs flex-col gap-1 text-sm">
        {showPrices && (snapshot.discount > 0 || snapshot.shipping > 0) && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Subtotal</dt>
            <dd>{formatCurrency(snapshot.subtotal)}</dd>
          </div>
        )}
        {snapshot.discount > 0 && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Desconto</dt>
            <dd>− {formatCurrency(snapshot.discount)}</dd>
          </div>
        )}
        {snapshot.shipping > 0 && (
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Frete</dt>
            <dd>{formatCurrency(snapshot.shipping)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3 border-t pt-1 text-base font-semibold">
          <dt>Total</dt>
          <dd>{formatCurrency(snapshot.total)}</dd>
        </div>
      </dl>

      {snapshot.terms && (
        <div className="text-sm">
          <p className="font-medium">Condições</p>
          <p className="whitespace-pre-line text-muted-foreground">{snapshot.terms}</p>
        </div>
      )}
    </div>
  );
}
