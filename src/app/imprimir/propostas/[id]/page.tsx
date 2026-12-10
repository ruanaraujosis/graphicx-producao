import { notFound } from "next/navigation";
import { Suspense } from "react";
import { QuoteItems } from "@/components/kit/quote-items";
import { formatAddress } from "@/lib/address";
import { formatDocument, formatPhone } from "@/lib/documents";
import { formatDateTime } from "@/lib/format";
import { requireOrg } from "@/lib/auth/dal";
import { formatDay, parseQuoteSnapshot } from "@/lib/orders/quote";
import { orderNumber } from "@/lib/orders/status";
import { createClient } from "@/lib/supabase/server";
import { PrintButton } from "../../vendas/[id]/print-button";

export const metadata = { title: "Proposta comercial" };

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Proposta impressa: a última versão enviada ao cliente (ou a escolhida em ?v=).
 * Proposta comercial, não é documento fiscal.
 */
export default function PropostaPrintPage({
  params,
  searchParams,
}: PageProps<"/imprimir/propostas/[id]">) {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted-foreground">Preparando…</p>}>
      <Documento params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Documento({
  params,
  searchParams,
}: {
  params: PageProps<"/imprimir/propostas/[id]">["params"];
  searchParams: PageProps<"/imprimir/propostas/[id]">["searchParams"];
}) {
  const { id } = await params;
  const { v } = await searchParams;
  if (!UUID.test(id)) notFound();
  const { membership } = await requireOrg("pedidos.ver");
  const org = membership.organizationId;
  const supabase = await createClient();

  const wanted = typeof v === "string" ? Number.parseInt(v, 10) : NaN;
  let versionQuery = supabase
    .from("quote_versions")
    .select("version, snapshot, valid_until, created_at, orders!inner(number, customer_phone)")
    .eq("organization_id", org)
    .eq("order_id", id);
  versionQuery = Number.isInteger(wanted)
    ? versionQuery.eq("version", wanted)
    : versionQuery.order("version", { ascending: false }).limit(1);

  const [versionRes, orgRes] = await Promise.all([
    versionQuery.maybeSingle(),
    supabase
      .from("organizations")
      .select(
        "name, legal_name, document, phone, cep, street, number, complement, district, city, state",
      )
      .eq("id", org)
      .single(),
  ]);
  const version = versionRes.data;
  const grafica = orgRes.data;
  if (!version || !grafica) notFound();

  const snapshot = parseQuoteSnapshot(version.snapshot);
  const number = orderNumber(version.orders.number);

  return (
    <div className="min-h-screen bg-muted/40 print:bg-white">
      <PrintButton summary={`Proposta ${number} (v${version.version})`} />
      <article className="mx-auto my-6 w-full max-w-[210mm] bg-white p-[12mm] text-[11pt] leading-snug text-black shadow-sm print:my-0 print:p-[8mm] print:shadow-none [&_.text-muted-foreground]:text-black/60">
        <header className="flex items-start justify-between gap-6 border-b border-black pb-4">
          <div className="min-w-0">
            <p className="text-xl font-bold">{grafica.name}</p>
            {grafica.legal_name && <p>{grafica.legal_name}</p>}
            {grafica.document && <p>CNPJ/CPF {formatDocument(grafica.document)}</p>}
            {formatAddress(grafica) && <p>{formatAddress(grafica)}</p>}
            {grafica.phone && <p>Telefone {formatPhone(grafica.phone)}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1 text-right">
            <p className="text-lg font-bold">Proposta comercial</p>
            <p>
              Orçamento {number} · versão {version.version}
            </p>
            <p>Emitida em {formatDateTime(version.created_at)}</p>
            <p className="font-semibold">Válida até {formatDay(version.valid_until)}</p>
          </div>
        </header>

        <section className="border-b border-black py-3">
          <p>
            <span className="font-semibold">Cliente:</span> {snapshot.customer}
          </p>
          {version.orders.customer_phone && (
            <p>
              <span className="font-semibold">Telefone:</span>{" "}
              {formatPhone(version.orders.customer_phone)}
            </p>
          )}
        </section>

        <section className="py-4">
          <QuoteItems snapshot={snapshot} />
        </section>

        <footer className="mt-6 border-t border-black pt-3 text-xs">
          <p>
            Proposta comercial válida até {formatDay(version.valid_until)}. Preços e prazos podem
            mudar depois dessa data. Não é documento fiscal.
          </p>
          <div className="mt-10 grid grid-cols-2 gap-8">
            <p className="border-t border-black pt-1 text-center">De acordo do cliente</p>
            <p className="border-t border-black pt-1 text-center">Data</p>
          </div>
        </footer>
      </article>
    </div>
  );
}
