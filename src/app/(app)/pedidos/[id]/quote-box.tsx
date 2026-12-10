"use client";

import { Copy, Loader2, MessageCircle, Printer, Save, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Pill } from "@/components/kit/data-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { digits } from "@/lib/documents";
import { formatCurrency, formatDateTime } from "@/lib/format";
import {
  QUOTE_STATE_LABELS,
  formatDay,
  quoteValidity,
  type QuoteLinkState,
} from "@/lib/orders/quote";
import { saveQuoteTerms, sendQuote } from "./quote-actions";

const subscribeNothing = () => () => {};

const STATE_TONES: Record<QuoteLinkState, "muted" | "success" | "warning" | "danger" | "info"> = {
  aberta: "info",
  vencida: "danger",
  revisando: "warning",
  substituida: "muted",
  aceita: "success",
  fechada: "success",
  cancelada: "muted",
};

export type QuoteVersionView = {
  id: string;
  version: number;
  total: number;
  validUntil: string;
  createdAt: string;
  responses: { id: string; decision: string; comment: string | null; name: string; at: string }[];
};

export function QuoteBox({
  orderId,
  orderLabel,
  orgName,
  customerName,
  customerPhone,
  isQuote,
  validUntil,
  terms,
  today,
  link,
  state,
  versions,
  canManage,
}: {
  orderId: string;
  orderLabel: string;
  orgName: string;
  customerName: string;
  customerPhone: string | null;
  isQuote: boolean;
  validUntil: string | null;
  terms: string | null;
  today: string;
  link: { token: string } | null;
  state: QuoteLinkState | null;
  versions: QuoteVersionView[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [date, setDate] = useState(validUntil ?? "");
  const [text, setText] = useState(terms ?? "");
  const dirty = date !== (validUntil ?? "") || text !== (terms ?? "");
  const origin = useSyncExternalStore(
    subscribeNothing,
    () => window.location.origin,
    () => "",
  );

  const url = link ? `${origin}/p/${link.token}` : "";
  const firstName = customerName.split(" ")[0];
  const validity = validUntil ? ` válida até ${formatDay(validUntil)}` : "";
  const message = `Olá, ${firstName}! Aqui é da ${orgName}. Segue a proposta do orçamento ${orderLabel},${validity}. Pelo link você confere os itens e aceita ou pede ajuste:\n${url}`;
  const phone = customerPhone ? digits(customerPhone) : "";
  const waUrl = `https://wa.me/${phone ? (phone.length <= 11 ? `55${phone}` : phone) : ""}?text=${encodeURIComponent(message)}`;
  const badge = isQuote ? quoteValidity(validUntil, today) : null;
  const showLink = !!link && (state === "aberta" || state === "vencida");
  const editable = canManage && isQuote;

  function save() {
    start(async () => {
      const r = await saveQuoteTerms(orderId, { validUntil: date, terms: text });
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(
          versions.length ? `${r.message} Reenvie a proposta para o cliente ver.` : r.message,
        );
        router.refresh();
      }
    });
  }

  function send() {
    if (dirty) {
      toast.error("Salve a validade e as condições antes de enviar.");
      return;
    }
    start(async () => {
      const r = await sendQuote(orderId);
      if (!r.ok) toast.error(r.error);
      else {
        toast.success(r.message);
        router.refresh();
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-1.5">
        {badge && <Pill tone={badge.tone}>{badge.label}</Pill>}
        {state && <Pill tone={STATE_TONES[state]}>{QUOTE_STATE_LABELS[state]}</Pill>}
        {!state && isQuote && <Pill>Proposta ainda não enviada</Pill>}
      </div>

      {state === "revisando" && (
        <p className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
          O orçamento mudou depois do envio. O link mostra ao cliente que a proposta está em
          revisão. Reenvie para ele aceitar a versão nova.
        </p>
      )}

      {editable ? (
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <div className="flex flex-col gap-2">
            <Label htmlFor="quote-valid">Validade</Label>
            <Input
              id="quote-valid"
              type="date"
              min={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="min-h-11"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="quote-terms">Condições</Label>
            <Textarea
              id="quote-terms"
              rows={2}
              maxLength={2000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Pagamento, prazo de produção, frete…"
            />
          </div>
          {dirty && (
            <Button
              variant="outline"
              className="min-h-11 sm:col-span-2 sm:justify-self-end"
              onClick={save}
              disabled={pending}
            >
              {pending ? <Loader2 className="animate-spin" /> : <Save />}
              Salvar validade e condições
            </Button>
          )}
        </div>
      ) : (
        terms && (
          <p className="text-sm whitespace-pre-line">
            <span className="text-muted-foreground">Condições: </span>
            {terms}
          </p>
        )
      )}

      {showLink && (
        <div className="flex flex-col gap-3 rounded-xl border bg-muted/40 p-4">
          <p className="truncate font-mono text-xs text-muted-foreground" title={url}>
            {url || "…"}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild className="min-h-11 md:min-h-9">
              <a href={waUrl} target="_blank" rel="noreferrer">
                <MessageCircle />
                Enviar pelo WhatsApp
              </a>
            </Button>
            <Button
              variant="outline"
              className="min-h-11 md:min-h-9"
              onClick={async () => {
                await navigator.clipboard.writeText(url);
                toast.success("Link copiado.");
              }}
            >
              <Copy />
              Copiar link
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {editable && (
          <Button onClick={send} disabled={pending} className="min-h-11 md:min-h-9">
            {pending ? <Loader2 className="animate-spin" /> : <Send />}
            {versions.length
              ? `Reenviar proposta (v${versions[0].version + 1})`
              : "Enviar proposta"}
          </Button>
        )}
        {versions.length > 0 && (
          <Button variant="outline" asChild className="min-h-11 md:min-h-9">
            <a href={`/imprimir/propostas/${orderId}`} target="_blank" rel="noreferrer">
              <Printer />
              Imprimir proposta
            </a>
          </Button>
        )}
      </div>

      {versions.length > 0 && (
        <section aria-labelledby="versoes-proposta">
          <h3 id="versoes-proposta" className="mb-2 text-sm font-semibold">
            Versões enviadas
          </h3>
          <ul className="divide-y rounded-xl border">
            {versions.map((v) => (
              <li key={v.id} className="flex flex-col gap-1 px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    v{v.version} · {formatCurrency(v.total)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(v.createdAt)} · válida até {formatDay(v.validUntil)}
                  </span>
                </div>
                {v.responses.map((r) => (
                  <p key={r.id} className="text-xs">
                    <span
                      className={
                        r.decision === "aceita" ? "font-medium text-success" : "font-medium"
                      }
                    >
                      {r.name} {r.decision === "aceita" ? "aceitou" : "pediu ajuste"}
                    </span>
                    <span className="text-muted-foreground"> em {formatDateTime(r.at)}</span>
                    {r.comment && <span className="block whitespace-pre-line">{r.comment}</span>}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
