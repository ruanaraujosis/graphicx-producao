"use client";

import { ArrowLeft, CheckCircle2, Expand, ImageOff, Loader2, Radio } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { cn } from "cn";
import { ChannelBadge, type Channel } from "@/components/kit/channel-badge";
import { DueBadge } from "@/components/kit/order-badges";
import { SlaBadge } from "@/components/kit/sla-badge";
import { Button } from "@/components/ui/button";
import type { Permission } from "@/lib/auth/permissions";
import { formatDateTime } from "@/lib/format";
import {
  PANEL_COLUMNS,
  PANEL_SECTORS,
  parseSector,
  sortQueue,
  type PanelDone,
  type PanelOrder,
  type PanelSector,
  type PanelStatus,
} from "@/lib/orders/production-panel";
import { canSetStatus, orderNumber, type OrderStatus } from "@/lib/orders/status";
import { createClient } from "@/lib/supabase/client";
import { changeOrderStatus } from "../../(app)/pedidos/actions";

const UNDO_MS = 10_000;

export function ProductionPanel({
  organizationId,
  organizationName,
  orders: initial,
  done,
  permissions,
  today,
}: {
  organizationId: string;
  organizationName: string;
  orders: PanelOrder[];
  done: PanelDone[];
  permissions: readonly Permission[];
  today: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const sector = parseSector(search.get("setor"));
  const view = search.get("ver") === "feito" ? "feito" : "fazer";
  const [orders, setOrders] = useState(initial);
  const [synced, setSynced] = useState(initial);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [live, setLive] = useState(false);
  const [, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Dados novos do servidor substituem o estado local (depois de agir ou do tempo real).
  if (initial !== synced) {
    setSynced(initial);
    setOrders(initial);
  }

  // Tempo real: mudança em qualquer pedido da gráfica atualiza o painel.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`painel-${organizationId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "orders",
          filter: `organization_id=eq.${organizationId}`,
        },
        () => {
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => router.refresh(), 500);
        },
      )
      .subscribe((s) => setLive(s === "SUBSCRIBED"));
    // Garantia: recarrega a cada 2 minutos (miniaturas e "feito hoje").
    const every = setInterval(() => router.refresh(), 120_000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      clearInterval(every);
      void supabase.removeChannel(channel);
    };
  }, [organizationId, router]);

  const columns = useMemo(
    () =>
      PANEL_SECTORS[sector].columns.map((status) => ({
        status,
        orders: sortQueue(orders.filter((o) => o.status === status)),
      })),
    [orders, sector],
  );

  const href = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) p.set(k, v);
      else p.delete(k);
    }
    return p.size ? `${pathname}?${p}` : pathname;
  };

  function setBusyFor(id: string, on: boolean) {
    setBusy((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function advance(order: PanelOrder) {
    const step = PANEL_COLUMNS[order.status];
    if (busy.has(order.id)) return;
    const from = order.realStatus;
    const before = orders;
    setBusyFor(order.id, true);
    // Some da coluna na hora; o servidor confirma em seguida.
    setOrders((list) =>
      step.next === "expedicao"
        ? list.filter((o) => o.id !== order.id)
        : list.map((o) =>
            o.id === order.id
              ? { ...o, status: step.next as PanelStatus, realStatus: step.next }
              : o,
          ),
    );
    startTransition(async () => {
      const r = await changeOrderStatus(order.id, step.next);
      setBusyFor(order.id, false);
      if (!r.ok) {
        setOrders(before);
        toast.error(r.error);
        return;
      }
      toast.success(`${orderNumber(order.number)} ${step.done}.`, {
        duration: UNDO_MS,
        action: {
          label: "Desfazer",
          onClick: () => undo(order, from),
        },
      });
      router.refresh();
    });
  }

  function undo(order: PanelOrder, to: OrderStatus) {
    startTransition(async () => {
      const r = await changeOrderStatus(order.id, to);
      if (!r.ok) toast.error(r.error);
      else toast.info(`${orderNumber(order.number)} voltou para a etapa anterior.`);
      router.refresh();
    });
  }

  return (
    <div className="flex min-h-dvh flex-col gap-4 bg-background p-4 text-foreground lg:p-6">
      <header className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" asChild className="min-h-12">
          <Link href="/pcp" aria-label="Voltar ao sistema">
            <ArrowLeft />
          </Link>
        </Button>
        <div className="mr-auto">
          <h1 className="font-heading text-2xl font-bold">Produção</h1>
          <p className="text-sm text-muted-foreground">{organizationName}</p>
        </div>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium",
            live ? "bg-success-soft text-success" : "bg-muted text-muted-foreground",
          )}
        >
          <Radio className="size-4" aria-hidden />
          {live ? "Ao vivo" : "Conectando…"}
        </span>
        <Clock />
        <Button
          variant="outline"
          className="min-h-12"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void document.documentElement.requestFullscreen?.();
          }}
        >
          <Expand />
          Tela cheia
        </Button>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Setor" className="flex flex-wrap gap-2">
          {(Object.keys(PANEL_SECTORS) as PanelSector[]).map((s) => (
            <Tab key={s} href={href({ setor: s === "tudo" ? null : s })} active={sector === s}>
              {PANEL_SECTORS[s].label}
            </Tab>
          ))}
        </nav>
        <span className="mx-2 hidden h-8 w-px bg-border sm:block" aria-hidden />
        <nav aria-label="Mostrar" className="flex flex-wrap gap-2">
          <Tab href={href({ ver: null })} active={view === "fazer"}>
            A fazer ({columns.reduce((n, c) => n + c.orders.length, 0)})
          </Tab>
          <Tab href={href({ ver: "feito" })} active={view === "feito"}>
            Feito hoje ({done.length})
          </Tab>
        </nav>
      </div>

      {view === "feito" ? (
        <DoneList done={done} />
      ) : (
        <div
          className={cn(
            "grid flex-1 gap-4",
            columns.length === 3 && "lg:grid-cols-3",
            columns.length === 2 && "md:grid-cols-2",
          )}
        >
          {columns.map((c) => (
            <section
              key={c.status}
              aria-label={PANEL_COLUMNS[c.status].title}
              className="flex min-w-0 flex-col gap-3 rounded-2xl bg-muted/50 p-3"
            >
              <h2 className="flex items-center justify-between px-1 text-lg font-bold">
                {PANEL_COLUMNS[c.status].title}
                <span className="rounded-full bg-background px-3 py-0.5 text-base">
                  {c.orders.length}
                </span>
              </h2>
              {c.orders.length === 0 ? (
                <p className="rounded-xl border border-dashed px-4 py-10 text-center text-muted-foreground">
                  Nada aqui agora.
                </p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {c.orders.map((o) => (
                    <li key={o.id}>
                      <PanelCard
                        order={o}
                        today={today}
                        busy={busy.has(o.id)}
                        allowed={canSetStatus(
                          permissions,
                          o.realStatus,
                          PANEL_COLUMNS[o.status].next,
                        )}
                        onAdvance={() => advance(o)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function PanelCard({
  order,
  today,
  busy,
  allowed,
  onAdvance,
}: {
  order: PanelOrder;
  today: string;
  busy: boolean;
  allowed: boolean;
  onAdvance: () => void;
}) {
  const step = PANEL_COLUMNS[order.status];
  return (
    <article className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-muted">
          {order.thumb ? (
            // eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária.
            <img src={order.thumb} alt="Arte aprovada" className="size-full object-contain" />
          ) : (
            <ImageOff className="size-8 text-muted-foreground" aria-label="Sem miniatura" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-3xl leading-none font-black">{orderNumber(order.number)}</p>
          <p className="mt-1 truncate text-lg font-semibold">{order.customerName}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <DueBadge
              due={order.dueDate}
              status={order.realStatus}
              today={today}
              className="h-7 text-sm"
            />
            <SlaBadge order={order.sla} size="lg" className="h-7 text-sm" />
            <ChannelBadge channel={order.channel as Channel} />
          </div>
        </div>
      </div>
      <ul className="flex flex-col gap-1.5">
        {order.items.map((i, n) => (
          <li key={n} className="rounded-lg bg-muted/60 px-3 py-2">
            <p className="text-base font-semibold">
              {i.quantity.toLocaleString("pt-BR")}× {i.description}
            </p>
            {(i.measure || i.finishing) && (
              <p className="text-base">
                {i.measure && <span className="font-bold">{i.measure}</span>}
                {i.measure && i.finishing && " · "}
                {i.finishing}
              </p>
            )}
          </li>
        ))}
      </ul>
      {order.notes && (
        <p className="line-clamp-2 text-sm text-muted-foreground">Obs.: {order.notes}</p>
      )}
      <Button
        size="lg"
        className="min-h-16 text-lg font-bold"
        disabled={busy || !allowed}
        onClick={onAdvance}
        title={allowed ? undefined : "Seu perfil não pode avançar esta etapa."}
      >
        {busy ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
        {step.action}
      </Button>
    </article>
  );
}

function DoneList({ done }: { done: PanelDone[] }) {
  if (done.length === 0)
    return (
      <p className="rounded-2xl border border-dashed px-6 py-16 text-center text-lg text-muted-foreground">
        Nada concluído hoje ainda.
      </p>
    );
  return (
    <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {done.map((d, i) => (
        <li
          key={`${d.orderId}-${i}`}
          className="flex items-center gap-3 rounded-2xl border bg-card p-4"
        >
          <CheckCircle2 className="size-8 shrink-0 text-success" aria-hidden />
          <div className="min-w-0">
            <p className="text-xl font-bold">
              {orderNumber(d.number)} · {d.step}
            </p>
            <p className="truncate text-muted-foreground">
              {d.customerName} · {d.by} · {formatDateTime(d.at).split(" ").pop()}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

function Tab({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      replace
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex min-h-12 items-center rounded-xl border px-4 text-base font-semibold",
        active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
      )}
    >
      {children}
    </Link>
  );
}

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  return (
    <span className="min-w-16 text-2xl font-bold tabular-nums" aria-label="Hora atual">
      {now
        ? now.toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "America/Sao_Paulo",
          })
        : ""}
    </span>
  );
}
