"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import { Pause, Timer, TimerOff } from "lucide-react";
import { cn } from "cn";
import {
  DEFAULT_SLA_CONFIG,
  SLA_LABELS,
  slaDeadline,
  slaOfOrder,
  slaTimeText,
  type SlaConfig,
  type SlaInput,
  type SlaState,
} from "@/lib/orders/sla";

const SlaConfigContext = createContext<SlaConfig>(DEFAULT_SLA_CONFIG);

/** Regras do SLA da gráfica para os selos de dentro (horas, feriados, limites). */
export function SlaConfigProvider({
  config,
  children,
}: {
  config: SlaConfig;
  children: React.ReactNode;
}) {
  return <SlaConfigContext value={config}>{children}</SlaConfigContext>;
}

// Relógio compartilhado: um único intervalo de 1 min para todos os selos da tela.
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(cb: () => void) {
  listeners.add(cb);
  timer ??= setInterval(() => listeners.forEach((l) => l()), 60_000);
  return () => {
    listeners.delete(cb);
    if (!listeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}
const minuteNow = () => Math.floor(Date.now() / 60_000);
const serverNow = () => 0;

const TONES: Record<SlaState, { pill: string; bar: string }> = {
  sem_prazo: { pill: "bg-muted text-muted-foreground", bar: "bg-muted-foreground/40" },
  no_prazo: { pill: "bg-success-soft text-success", bar: "bg-success" },
  atencao: { pill: "bg-warning-soft text-warning", bar: "bg-warning" },
  critico: { pill: "bg-destructive/10 text-destructive", bar: "bg-destructive" },
  atrasado: {
    pill: "bg-destructive text-destructive-foreground",
    bar: "bg-destructive-foreground",
  },
  pausado: { pill: "bg-muted text-muted-foreground", bar: "bg-muted-foreground/60" },
  concluido: { pill: "bg-success-soft text-success", bar: "bg-success" },
  concluido_atrasado: { pill: "bg-destructive/10 text-destructive", bar: "bg-destructive" },
};

/**
 * SLA da OS: percentual restante (100% → 0%, negativo no atraso) e o tempo
 * que falta. Atualiza sozinho a cada minuto; congela quando a OS conclui.
 */
export function SlaBadge({
  order,
  size = "sm",
  className,
}: {
  order: SlaInput;
  size?: "sm" | "lg";
  className?: string;
}) {
  const config = useContext(SlaConfigContext);
  const minute = useSyncExternalStore(subscribe, minuteNow, serverNow);
  const deadline = slaDeadline(order.shipByAt, order.dueDate, order.slaDueAt ?? null);
  const large = size === "lg";

  // Antes da hidratação não há "agora" confiável: reserva o espaço.
  if (minute === 0 && deadline && !order.finishedAt) {
    return (
      <span
        className={cn(
          "inline-flex shrink-0 animate-pulse rounded-full bg-muted",
          large ? "h-9 w-40" : "h-6 w-24",
          className,
        )}
        aria-hidden
      />
    );
  }

  // Com minute = 0 só chegam aqui OS concluídas ou sem prazo, que não usam o "agora".
  const sla = slaOfOrder(order, new Date(minute * 60_000), config);
  const tone = TONES[sla.state];
  const fill = sla.percent === null ? 0 : sla.percent < 0 ? 100 : Math.min(sla.percent, 100);
  const Icon = sla.state === "sem_prazo" ? TimerOff : sla.state === "pausado" ? Pause : Timer;
  const text = slaTimeText(sla);

  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full font-medium whitespace-nowrap tabular-nums",
        large ? "h-9 gap-2 px-3 text-base" : "h-6 gap-1.5 px-2.5 text-xs",
        tone.pill,
        className,
      )}
      title={`SLA: ${SLA_LABELS[sla.state]} — ${text}`}
      role="img"
      aria-label={`SLA ${sla.percent === null ? "sem prazo" : `${formatPct(sla.percent)}`}, ${text}`}
    >
      <Icon className={large ? "size-5" : "size-3.5"} aria-hidden />
      {sla.percent === null ? (
        <span>Sem prazo</span>
      ) : (
        <>
          <span
            className={cn(
              "relative overflow-hidden rounded-full bg-current/20",
              large ? "h-2 w-12" : "h-1.5 w-8",
            )}
            aria-hidden
          >
            <span
              className={cn("absolute inset-y-0 left-0", tone.bar)}
              style={{ width: `${fill}%` }}
            />
          </span>
          <span>{formatPct(sla.percent)}</span>
          <span className={cn("font-normal opacity-90", !large && "hidden sm:inline")}>
            · {text}
          </span>
        </>
      )}
    </span>
  );
}

function formatPct(p: number) {
  return `${p.toLocaleString("pt-BR", { maximumFractionDigits: p > -10 && p < 10 ? 1 : 0 })}%`;
}
