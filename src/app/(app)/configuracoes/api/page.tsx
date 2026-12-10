import { KeyRound, Send, Webhook } from "lucide-react";
import { Suspense } from "react";
import { BackLink, ListSkeleton } from "@/components/kit/back-link";
import { Pill } from "@/components/kit/data-list";
import { PageHeader } from "@/components/kit/page-header";
import { IconChip } from "@/components/kit/stat-card";
import {
  API_RATE_LIMIT,
  EVENT_LABELS,
  SCOPE_LABELS,
  type ApiScope,
  type WebhookEvent,
} from "@/lib/api/rules";
import { requireOrg } from "@/lib/auth/dal";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import {
  NewApiKeyButton,
  NewWebhookButton,
  RetryDeliveryButton,
  RevokeKeyButton,
  WebhookActions,
} from "./api-client";

export const metadata = { title: "API e webhooks" };

const STATUS_TONE = {
  pendente: "info",
  processando: "info",
  enviado: "success",
  erro: "danger",
} as const;

export default function ApiConfigPage() {
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/configuracoes" label="Configurações" />
      <Suspense fallback={<ListSkeleton />}>
        <ApiSettings />
      </Suspense>
    </div>
  );
}

async function ApiSettings() {
  const { membership } = await requireOrg("integracoes.gerenciar");
  const org = membership.organizationId;
  const supabase = await createClient();
  const [{ data: keys }, { data: hooks }, { data: deliveries }] = await Promise.all([
    supabase
      .from("api_keys")
      .select("id, name, prefix, scopes, last_used_at, revoked_at, created_at")
      .eq("organization_id", org)
      .order("revoked_at", { ascending: true, nullsFirst: true })
      .order("created_at", { ascending: false }),
    supabase
      .from("webhook_endpoints")
      .select("id, url, description, events, active, created_at")
      .eq("organization_id", org)
      .order("created_at"),
    supabase
      .from("webhook_deliveries")
      .select(
        "id, endpoint_id, event, status, attempts, response_status, last_error, created_at, delivered_at",
      )
      .eq("organization_id", org)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);
  const urlOf = new Map((hooks ?? []).map((h) => [h.id, h.url]));

  return (
    <>
      <PageHeader
        title="API e webhooks"
        description="Conecte o site, a loja virtual ou outro sistema ao graphicX."
        actions={<NewApiKeyButton />}
      />

      <section className="flex flex-col gap-3" aria-labelledby="chaves">
        <div className="flex items-center gap-3">
          <IconChip icon={KeyRound} tone="primary" />
          <h2 id="chaves" className="text-lg font-semibold">
            Chaves de API
          </h2>
        </div>
        {(keys ?? []).length === 0 ? (
          <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
            Nenhuma chave ainda. Crie uma para o seu site ler pedidos e produtos ou criar pedidos.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {(keys ?? []).map((k) => (
              <li
                key={k.id}
                className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm md:flex-row md:items-center"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {k.name}
                    <code className="text-xs text-muted-foreground">{k.prefix}_…</code>
                    {k.revoked_at ? (
                      <Pill tone="muted">Revogada</Pill>
                    ) : (
                      <Pill tone="success">Ativa</Pill>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {k.scopes.map((s) => SCOPE_LABELS[s as ApiScope] ?? s).join(" · ")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Criada em {formatDateTime(k.created_at)} ·{" "}
                    {k.last_used_at
                      ? `último uso ${formatDateTime(k.last_used_at)}`
                      : "nunca usada"}
                  </p>
                </div>
                {!k.revoked_at && <RevokeKeyButton id={k.id} name={k.name} />}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="webhooks">
        <div className="flex flex-wrap items-center gap-3">
          <IconChip icon={Webhook} tone="teal" />
          <h2 id="webhooks" className="flex-1 text-lg font-semibold">
            Webhooks
          </h2>
          <NewWebhookButton />
        </div>
        {(hooks ?? []).length === 0 ? (
          <p className="rounded-2xl border bg-card p-5 text-sm text-muted-foreground">
            Nenhum webhook. Cadastre um endereço para receber avisos de pedidos, artes e estoque.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {(hooks ?? []).map((h) => (
              <li
                key={h.id}
                className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm md:flex-row md:items-center"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    <span className="break-all">{h.url}</span>
                    {h.active ? (
                      <Pill tone="success">Ligado</Pill>
                    ) : (
                      <Pill tone="muted">Pausado</Pill>
                    )}
                  </p>
                  {h.description && <p className="text-sm">{h.description}</p>}
                  <p className="text-sm text-muted-foreground">
                    {h.events.map((e) => EVENT_LABELS[e as WebhookEvent] ?? e).join(" · ")}
                  </p>
                </div>
                <WebhookActions id={h.id} active={h.active} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {(deliveries ?? []).length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="entregas">
          <div className="flex items-center gap-3">
            <IconChip icon={Send} tone="info" />
            <h2 id="entregas" className="text-lg font-semibold">
              Últimas entregas
            </h2>
          </div>
          <ul className="flex flex-col gap-2">
            {(deliveries ?? []).map((d) => (
              <li
                key={d.id}
                className="flex flex-col gap-2 rounded-2xl border bg-card p-4 text-sm shadow-sm md:flex-row md:items-center"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <code>{d.event}</code>
                    <Pill tone={STATUS_TONE[d.status as keyof typeof STATUS_TONE] ?? "muted"}>
                      {d.status}
                    </Pill>
                    {d.response_status != null && (
                      <span className="text-muted-foreground">HTTP {d.response_status}</span>
                    )}
                  </p>
                  <p className="text-xs break-all text-muted-foreground">
                    {formatDateTime(d.created_at)} · {urlOf.get(d.endpoint_id) ?? "—"} ·{" "}
                    {d.attempts} {d.attempts === 1 ? "tentativa" : "tentativas"}
                    {d.last_error ? ` · ${d.last_error}` : ""}
                  </p>
                </div>
                {d.status === "erro" && <RetryDeliveryButton id={d.id} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section
        className="flex flex-col gap-3 rounded-2xl border bg-card p-5 text-sm shadow-sm"
        aria-labelledby="guia"
      >
        <h2 id="guia" className="text-lg font-semibold">
          Como usar
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-5">
          <li>
            Envie a chave em <code>Authorization: Bearer gx_…</code>. Limite de {API_RATE_LIMIT}{" "}
            requisições por minuto por chave (acima disso, resposta 429).
          </li>
          <li>
            Leitura: <code>GET /api/v1/pedidos</code>,{" "}
            <code>/api/v1/pedidos/{"{id ou número}"}</code>, <code>/api/v1/clientes</code>,{" "}
            <code>/api/v1/produtos</code> e <code>/api/v1/estoque</code> (paginação com{" "}
            <code>?pagina=</code> e <code>?por_pagina=</code>).
          </li>
          <li>
            Criar pedido: <code>POST /api/v1/pedidos</code> com <code>cliente_nome</code> e{" "}
            <code>itens</code> (<code>sku</code>, <code>quantidade</code>). O preço vem do cadastro.
            Use o cabeçalho <code>Idempotency-Key</code> para não duplicar o pedido se repetir o
            envio.
          </li>
          <li>
            Webhooks: cada aviso é um POST em JSON com <code>X-GraphicX-Signature: t=…,v1=…</code>,
            o HMAC SHA-256 de <code>t.corpo</code> com o segredo. Responda 2xx em até 10 s; senão o
            graphicX tenta de novo (até 8 vezes, com espera crescente).
          </li>
        </ul>
      </section>
    </>
  );
}
