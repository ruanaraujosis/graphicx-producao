/**
 * SLA da ordem de serviço (mesma conta de `private.sla_percent` no banco).
 *   Início: confirmação do pedido. Prazo: limite de postagem da Shopee ou o fim
 *   do dia da data de entrega (Brasília). Fim: chegada em Expedição.
 *   Percentual restante: 100% no início, 0% no prazo, negativo depois.
 */

const HOUR = 3_600_000;

export type SlaState =
  | "sem_prazo"
  | "no_prazo"
  | "atencao"
  | "critico"
  | "atrasado"
  | "concluido"
  | "concluido_atrasado";

export const SLA_LABELS: Record<SlaState, string> = {
  sem_prazo: "Sem prazo",
  no_prazo: "No prazo",
  atencao: "Atenção",
  critico: "Crítico",
  atrasado: "Atrasado",
  concluido: "Concluído no prazo",
  concluido_atrasado: "Concluído com atraso",
};

/** Dados do pedido que o SLA usa. */
export type SlaInput = {
  confirmedAt: string | null;
  createdAt?: string | null;
  shipByAt: string | null;
  dueDate: string | null;
  finishedAt: string | null;
};

export type Sla = {
  state: SlaState;
  /** Percentual restante (pode ser negativo); null sem prazo. */
  percent: number | null;
  /** Milissegundos até o prazo (negativo = atraso); null sem prazo. */
  remainingMs: number | null;
  deadline: Date | null;
};

/** Prazo do SLA: limite de postagem ou o fim do dia da data de entrega (23h59 em Brasília). */
export function slaDeadline(shipByAt: string | null, dueDate: string | null): Date | null {
  if (shipByAt) return new Date(shipByAt);
  if (!dueDate) return null;
  // Meia-noite do dia seguinte em Brasília (UTC−3, sem horário de verão).
  const end = new Date(`${dueDate.slice(0, 10)}T00:00:00-03:00`);
  return new Date(end.getTime() + 24 * HOUR);
}

export function computeSla({
  start,
  deadline,
  finishedAt,
  now,
}: {
  start: string | Date | null;
  deadline: Date | null;
  finishedAt: string | Date | null;
  now: Date;
}): Sla {
  if (!deadline) return { state: "sem_prazo", percent: null, remainingMs: null, deadline: null };
  const begin = start ? new Date(start) : now;
  const at = finishedAt ? new Date(finishedAt) : now;
  const window = Math.max(deadline.getTime() - begin.getTime(), HOUR);
  const remainingMs = deadline.getTime() - at.getTime();
  const percent = Math.round((remainingMs / window) * 1000) / 10;
  let state: SlaState;
  if (finishedAt) state = remainingMs >= 0 ? "concluido" : "concluido_atrasado";
  else if (remainingMs < 0) state = "atrasado";
  else if (percent < 10) state = "critico";
  else if (percent < 25) state = "atencao";
  else state = "no_prazo";
  return { state, percent, remainingMs, deadline };
}

/** "2d 4h", "3h 20min", "15min" (sempre positivo; o sinal vai no texto). */
export function formatDuration(ms: number) {
  const minutes = Math.floor(Math.abs(ms) / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return hours ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return mins ? `${hours}h ${mins}min` : `${hours}h`;
  return `${mins}min`;
}

/** Texto curto do tempo: "faltam 2d 4h", "atrasado 5h", "concluído 3h antes". */
export function slaTimeText(sla: Sla) {
  if (sla.remainingMs === null) return "sem prazo definido";
  const d = formatDuration(sla.remainingMs);
  switch (sla.state) {
    case "concluido":
      return `concluído ${d} antes do prazo`;
    case "concluido_atrasado":
      return `concluído com ${d} de atraso`;
    case "atrasado":
      return `atrasado ${d}`;
    default:
      return `faltam ${d}`;
  }
}

/** Horas em texto ("1d 6h") para relatórios com médias em horas. */
export function hoursText(hours: number) {
  return formatDuration(hours * HOUR);
}

/** SLA só vale para OS de produção já confirmadas (não orçamento, venda de balcão ou cancelada). */
export function hasSla(kind: string, status: string) {
  return kind === "producao" && status !== "orcamento" && status !== "cancelado";
}

/** Retorno de `public.sla_report` (horas em decimal). */
export type SlaReport = {
  summary: {
    finished: number;
    with_deadline: number;
    on_time: number;
    late: number;
    avg_lead_hours: number;
    avg_delay_hours: number;
    avg_sla_pct: number;
  };
  open: { total: number; no_deadline: number; late: number; at_risk: number };
  channels: {
    channel: string;
    finished: number;
    on_time: number;
    late: number;
    avg_lead_hours: number;
  }[];
  sellers: {
    user_id: string;
    name: string;
    finished: number;
    on_time: number;
    late: number;
    avg_lead_hours: number;
  }[];
  late_orders: {
    id: string;
    number: number;
    customer_name: string;
    channel: string;
    deadline: string;
    finished_at: string;
    delay_hours: number;
    sla_pct: number;
  }[];
};

/** Percentual no prazo entre os que tinham prazo (null sem base). */
export function onTimeRate(onTime: number, late: number) {
  const total = onTime + late;
  return total ? Math.round((onTime / total) * 1000) / 10 : null;
}
