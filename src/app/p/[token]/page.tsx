import type { Metadata } from "next";
import { headers } from "next/headers";
import { CheckCircle2, Clock, FileText, Link2Off, PenLine, XCircle } from "lucide-react";
import { Suspense } from "react";
import { clientIp, isTokenFormat } from "@/app/a/[token]/link";
import { LegalLinks } from "@/components/legal/legal-doc";
import { QuoteItems } from "@/components/kit/quote-items";
import { Skeleton } from "@/components/ui/skeleton";
import { formatCurrency, formatDateTime } from "@/lib/format";
import { formatDay, isQuoteLinkState, parseQuoteSnapshot } from "@/lib/orders/quote";
import { orderNumber } from "@/lib/orders/status";
import { createAdminClient } from "@/lib/supabase/admin";
import { QuoteResponse } from "./client-quote";
import { rateLimitHit } from "@/lib/rate-limit";

export const metadata: Metadata = {
  title: "Proposta",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PropostaPublicaPage({ params }: PageProps<"/p/[token]">) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-5 px-4 py-6">
      <Suspense
        fallback={
          <div className="flex flex-col gap-4">
            <Skeleton className="h-16 w-full rounded-2xl" />
            <Skeleton className="h-80 w-full rounded-2xl" />
          </div>
        }
      >
        <PropostaPublica params={params} />
      </Suspense>
      <p className="mt-auto pt-6 text-center text-xs text-muted-foreground">
        Link seguro gerado pela gráfica · GraphicX · Proposta comercial, não é documento fiscal.
      </p>
      <LegalLinks className="text-xs text-muted-foreground" />
    </main>
  );
}

function Notice({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof XCircle;
  title: string;
  text: string;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-8 text-center shadow-sm">
      <Icon className="size-10 text-muted-foreground" aria-hidden />
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

type View = {
  state: string;
  organization: string;
  number: number;
  version: number;
  sent_at: string;
  valid_until: string;
  snapshot: unknown;
  response: { decision: string; comment: string | null; name: string; created_at: string } | null;
};

async function PropostaPublica({ params }: { params: PageProps<"/p/[token]">["params"] }) {
  const { token } = await params;
  const invalid = (
    <Notice
      icon={Link2Off}
      title="Link inválido ou expirado"
      text="Peça um novo link da proposta para a gráfica pelo WhatsApp."
    />
  );
  if (!isTokenFormat(token)) return invalid;

  const admin = createAdminClient();
  const ip = clientIp(await headers());
  const rl = await rateLimitHit(`proposta-ver:${ip}`, 120, 600);
  if (rl !== "ok") {
    return (
      <Notice
        icon={Clock}
        title={rl === "limite" ? "Muitos acessos" : "Não foi possível abrir agora"}
        text={
          rl === "limite"
            ? "Espere alguns minutos e abra o link de novo."
            : "Tente abrir o link de novo em instantes."
        }
      />
    );
  }

  const { data } = await admin.rpc("quote_link_view", { p_token: token });
  const view = data as View | null;
  if (!view || !isQuoteLinkState(view.state)) return invalid;

  const snapshot = parseQuoteSnapshot(view.snapshot);
  const state = view.state;
  const last = view.response;

  return (
    <>
      <header className="flex flex-col gap-1 rounded-2xl border bg-card p-4 shadow-sm">
        <p className="text-sm text-muted-foreground">{view.organization}</p>
        <h1 className="font-heading text-xl font-bold">
          Proposta comercial · Orçamento {orderNumber(view.number)}
        </h1>
        <p className="text-sm text-muted-foreground">
          Para {snapshot.customer} · versão {view.version}, enviada em{" "}
          {formatDateTime(view.sent_at)} · válida até {formatDay(view.valid_until)}
        </p>
      </header>

      <section className="rounded-2xl border bg-card p-4 shadow-sm">
        <h2 className="mb-2 flex items-center gap-2 font-semibold">
          <FileText className="size-4" aria-hidden />
          Itens
        </h2>
        <QuoteItems snapshot={snapshot} />
      </section>

      {state === "aberta" && (
        <>
          {last?.decision === "ajuste" && (
            <p className="rounded-xl border bg-muted/40 p-3 text-sm">
              Você pediu ajuste em {formatDateTime(last.created_at)}. A gráfica vai revisar; se
              preferir, ainda dá para aceitar esta versão.
            </p>
          )}
          <QuoteResponse
            token={token}
            defaultName={last?.name ?? ""}
            total={formatCurrency(snapshot.total)}
          />
        </>
      )}
      {state === "aceita" && (
        <Notice
          icon={CheckCircle2}
          title="Proposta aceita"
          text={
            last?.decision === "aceita"
              ? `Aceita por ${last.name} em ${formatDateTime(last.created_at)}. A gráfica já está cuidando do seu pedido.`
              : "A gráfica já está cuidando do seu pedido."
          }
        />
      )}
      {state === "fechada" && (
        <Notice
          icon={CheckCircle2}
          title="Orçamento confirmado"
          text="A gráfica confirmou este orçamento e ele já virou pedido."
        />
      )}
      {state === "revisando" && (
        <Notice
          icon={PenLine}
          title="A gráfica está revisando esta proposta"
          text="O orçamento mudou depois do envio. Você recebe um link novo com a versão atualizada."
        />
      )}
      {state === "vencida" && (
        <Notice
          icon={Clock}
          title="Proposta vencida"
          text="A validade desta proposta acabou. Fale com a gráfica para receber uma nova."
        />
      )}
      {state === "substituida" && (
        <Notice
          icon={Link2Off}
          title="Existe uma versão mais nova"
          text="Esta proposta foi substituída. Peça o link mais recente para a gráfica."
        />
      )}
      {state === "cancelada" && (
        <Notice
          icon={XCircle}
          title="Orçamento cancelado"
          text="Este orçamento foi cancelado pela gráfica."
        />
      )}
    </>
  );
}
