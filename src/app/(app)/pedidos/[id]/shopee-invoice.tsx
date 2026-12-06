"use client";

import { FileCheck2, Loader2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { attachInvoice } from "./invoice-actions";

export type InvoiceView = {
  number: number;
  series: number;
  access_key: string;
  status: string;
  error: string | null;
};

const STATUS: Record<string, string> = {
  anexada: "Anexada",
  enviando: "Enviando à Shopee",
  enviada: "Enviada à Shopee",
  erro: "Erro no envio",
};

/** NF-e do pedido da Shopee: a gráfica anexa o XML emitido no emissor dela. */
export function ShopeeInvoice({
  orderId,
  invoice,
  canManage,
}: {
  orderId: string;
  invoice: InvoiceView | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();

  const send = (file: File) =>
    start(async () => {
      const form = new FormData();
      form.append("file", file);
      const r = await attachInvoice(orderId, form);
      if (input.current) input.current.value = "";
      if (r.ok) {
        toast.success(r.message);
        router.refresh();
      } else toast.error(r.error);
    });

  const canAttach = canManage && invoice?.status !== "enviada";

  return (
    <div className="mt-3 flex flex-col gap-2 border-t pt-3 text-sm">
      <p className="font-medium">Nota fiscal</p>
      {invoice ? (
        <dl className="flex flex-col gap-1">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">NF-e</dt>
            <dd>
              {invoice.number} · série {invoice.series}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Situação</dt>
            <dd className={invoice.status === "erro" ? "text-destructive" : undefined}>
              {STATUS[invoice.status] ?? invoice.status}
            </dd>
          </div>
          <div className="flex flex-col gap-0.5">
            <dt className="text-muted-foreground">Chave de acesso</dt>
            <dd className="font-mono text-xs break-all">{invoice.access_key}</dd>
          </div>
          {invoice.status === "erro" && invoice.error && (
            <p role="alert" className="text-destructive">
              {invoice.error}
            </p>
          )}
        </dl>
      ) : (
        <p className="text-muted-foreground">
          A Shopee só libera a etiqueta com a NF-e. Emita a nota no seu emissor e anexe o XML
          autorizado.
        </p>
      )}
      {canAttach && (
        <>
          <input
            ref={input}
            type="file"
            accept=".xml,application/xml,text/xml"
            className="sr-only"
            aria-label="Arquivo XML da NF-e"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) send(f);
            }}
          />
          <Button
            variant="outline"
            size="sm"
            className="min-h-11 self-start md:min-h-8"
            disabled={pending}
            onClick={() => input.current?.click()}
          >
            {pending ? <Loader2 className="animate-spin" /> : invoice ? <FileCheck2 /> : <Upload />}
            {invoice ? "Anexar outra nota" : "Anexar nota fiscal (XML)"}
          </Button>
        </>
      )}
    </div>
  );
}
