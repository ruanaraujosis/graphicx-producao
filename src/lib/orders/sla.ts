/**
 * SLA da ordem de serviço (mesma conta de `private.sla_*` no banco).
 *   Início: confirmação do pedido. Fim: pedido enviado (ou entregue no balcão).
 *   Prazo: limite de postagem da Shopee, o fim do dia da data de entrega
 *   (Brasília) ou, sem data, o prazo de produção dos produtos.
 *   Pausa enquanto espera o cliente (Orçamento, Aguardando arte e Aguardando
 *   aprovação). Em horas comerciais só conta o expediente da gráfica.
 *   Percentual restante: 100% no início, 0% no prazo, negativo depois.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Brasília é UTC−3 o ano todo (sem horário de verão desde 2019). */
const SP_OFFSET = 3 * HOUR;

export type SlaState =
  | "sem_prazo"
  | "no_prazo"
  | "atencao"
  | "critico"
  | "atrasado"
  | "pausado"
  | "concluido"
  | "concluido_atrasado";

export const SLA_LABELS: Record<SlaState, string> = {
  sem_prazo: "Sem prazo",
  no_prazo: "No prazo",
  atencao: "Atenção",
  critico: "Crítico",
  atrasado: "Atrasado",
  pausado: "Pausado (esperando o cliente)",
  concluido: "Concluído no prazo",
  concluido_atrasado: "Concluído com atraso",
};

/** Etapas em que o relógio do SLA para (a OS espera o cliente). */
export const SLA_PAUSED_STATUSES = [
  "orcamento",
  "aguardando_arte",
  "aguardando_aprovacao",
] as const;

export type DayHours = { start: string; end: string };

/** Regras do SLA da gráfica (tabela `sla_settings` + feriados). */
export type SlaConfig = {
  mode: "corridas" | "comerciais";
  /** 7 posições, 0 = domingo; null = fechado. */
  schedule: (DayHours | null)[];
  /** Datas AAAA-MM-DD. */
  holidays: string[];
  warningPct: number;
  criticalPct: number;
};

export const DEFAULT_SCHEDULE: (DayHours | null)[] = [
  null,
  { start: "08:00", end: "18:00" },
  { start: "08:00", end: "18:00" },
  { start: "08:00", end: "18:00" },
  { start: "08:00", end: "18:00" },
  { start: "08:00", end: "18:00" },
  { start: "08:00", end: "12:00" },
];

export const DEFAULT_SLA_CONFIG: SlaConfig = {
  mode: "corridas",
  schedule: DEFAULT_SCHEDULE,
  holidays: [],
  warningPct: 25,
  criticalPct: 10,
};

/** Dados do pedido que o SLA usa. */
export type SlaInput = {
  confirmedAt: string | null;
  createdAt?: string | null;
  shipByAt: string | null;
  dueDate: string | null;
  finishedAt: string | null;
  /** Prazo padrão pelos produtos (sem data de entrega). */
  slaDueAt?: string | null;
  /** Tempo de trabalho já pausado, em segundos. */
  pausedSeconds?: number | null;
  /** Início da pausa atual. */
  pausedSince?: string | null;
};

/** Colunas de `orders` que montam o `SlaInput`. */
export const SLA_ORDER_COLUMNS =
  "confirmed_at, created_at, ship_by_at, due_date, finished_at, sla_due_at, sla_paused_seconds, sla_paused_since";

export function slaInputOf(o: {
  confirmed_at: string | null;
  created_at?: string | null;
  ship_by_at: string | null;
  due_date: string | null;
  finished_at: string | null;
  sla_due_at?: string | null;
  sla_paused_seconds?: number | null;
  sla_paused_since?: string | null;
}): SlaInput {
  return {
    confirmedAt: o.confirmed_at,
    createdAt: o.created_at ?? null,
    shipByAt: o.ship_by_at,
    dueDate: o.due_date,
    finishedAt: o.finished_at,
    slaDueAt: o.sla_due_at ?? null,
    pausedSeconds: o.sla_paused_seconds ?? 0,
    pausedSince: o.sla_paused_since ?? null,
  };
}

export type Sla = {
  state: SlaState;
  /** Percentual restante (pode ser negativo); null sem prazo. */
  percent: number | null;
  /** Tempo de trabalho até o prazo (negativo = atraso); null sem prazo. */
  remainingMs: number | null;
  deadline: Date | null;
  /** Em horas comerciais o tempo é de expediente ("úteis"). */
  business: boolean;
};

/** Prazo do SLA: limite de postagem, fim do dia da entrega (Brasília) ou o prazo padrão. */
export function slaDeadline(
  shipByAt: string | null,
  dueDate: string | null,
  slaDueAt: string | null = null,
): Date | null {
  if (shipByAt) return new Date(shipByAt);
  if (dueDate) {
    // Meia-noite do dia seguinte em Brasília.
    const end = new Date(`${dueDate.slice(0, 10)}T00:00:00-03:00`);
    return new Date(end.getTime() + DAY);
  }
  return slaDueAt ? new Date(slaDueAt) : null;
}

function minutesOf(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

/** Data AAAA-MM-DD em Brasília de um instante. */
export function spDateKey(ms: number) {
  return new Date(ms - SP_OFFSET).toISOString().slice(0, 10);
}

/** Tempo de trabalho entre dois instantes, conforme a regra da gráfica (= `private.sla_work_seconds`). */
export function workMs(config: SlaConfig, from: number, to: number): number {
  if (!(to > from)) return 0;
  if (config.mode === "corridas") return to - from;
  const holidays = new Set(config.holidays);
  let total = 0;
  // Meia-noite de Brasília do dia de `from`.
  let day = Date.parse(`${spDateKey(from)}T00:00:00-03:00`);
  for (let i = 0; day < to && i <= 800; i++, day += DAY) {
    const hours = config.schedule[new Date(day).getUTCDay()];
    if (!hours || holidays.has(spDateKey(day))) continue;
    const open = day + minutesOf(hours.start) * 60_000;
    const close = day + minutesOf(hours.end) * 60_000;
    const a = Math.max(open, from);
    const b = Math.min(close, to);
    if (b > a) total += b - a;
  }
  return total;
}

export function computeSla({
  start,
  deadline,
  finishedAt,
  now,
  pausedSeconds = 0,
  pausedSince = null,
  config = DEFAULT_SLA_CONFIG,
}: {
  start: string | Date | null;
  deadline: Date | null;
  finishedAt: string | Date | null;
  now: Date;
  pausedSeconds?: number | null;
  pausedSince?: string | Date | null;
  config?: SlaConfig;
}): Sla {
  const business = config.mode === "comerciais";
  if (!deadline)
    return { state: "sem_prazo", percent: null, remainingMs: null, deadline: null, business };
  const begin = (start ? new Date(start) : now).getTime();
  const at = (finishedAt ? new Date(finishedAt) : now).getTime();
  const paused = !finishedAt && pausedSince ? new Date(pausedSince).getTime() : null;

  const budget = workMs(config, begin, deadline.getTime());
  const consumed = Math.max(
    0,
    workMs(config, begin, at) -
      (pausedSeconds ?? 0) * 1000 -
      (paused !== null ? workMs(config, Math.max(paused, begin), at) : 0),
  );
  const remainingMs = budget - consumed;
  const percent = Math.round((remainingMs / Math.max(budget, HOUR)) * 1000) / 10;

  let state: SlaState;
  if (finishedAt) state = remainingMs >= 0 ? "concluido" : "concluido_atrasado";
  else if (paused !== null) state = "pausado";
  else if (remainingMs < 0) state = "atrasado";
  else if (percent < config.criticalPct) state = "critico";
  else if (percent < config.warningPct) state = "atencao";
  else state = "no_prazo";
  return { state, percent, remainingMs, deadline, business };
}

/** SLA de um pedido com a regra da gráfica. */
export function slaOfOrder(order: SlaInput, now: Date, config: SlaConfig = DEFAULT_SLA_CONFIG) {
  return computeSla({
    start: order.confirmedAt ?? order.createdAt ?? null,
    deadline: slaDeadline(order.shipByAt, order.dueDate, order.slaDueAt ?? null),
    finishedAt: order.finishedAt,
    now,
    pausedSeconds: order.pausedSeconds,
    pausedSince: order.pausedSince,
    config,
  });
}

/** "2d 4h", "3h 20min", "15min" (sempre positivo; o sinal vai no texto). */
export function formatDuration(ms: number, { hoursOnly = false } = {}) {
  const minutes = Math.floor(Math.abs(ms) / 60_000);
  const days = hoursOnly ? 0 : Math.floor(minutes / 1440);
  const hours = Math.floor((minutes - days * 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return hours ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return mins ? `${hours}h ${mins}min` : `${hours}h`;
  return `${mins}min`;
}

/** Texto curto do tempo: "faltam 2d 4h", "atrasado 5h", "concluído 3h antes". */
export function slaTimeText(sla: Sla) {
  if (sla.remainingMs === null) return "sem prazo definido";
  // Em horas comerciais, "1d" confundiria (24h de expediente): fala em horas úteis.
  const d = sla.business
    ? `${formatDuration(sla.remainingMs, { hoursOnly: true })} úteis`
    : formatDuration(sla.remainingMs);
  switch (sla.state) {
    case "concluido":
      return `concluído ${d} antes do prazo`;
    case "concluido_atrasado":
      return `concluído com ${d} de atraso`;
    case "atrasado":
      return `atrasado ${d}`;
    case "pausado":
      return sla.remainingMs < 0 ? `pausado, atrasado ${d}` : `pausado, faltam ${d}`;
    default:
      return `faltam ${d}`;
  }
}

/** Horas em texto ("1d 6h") para relatórios com médias em horas. */
export function hoursText(hours: number, business = false) {
  return business
    ? `${formatDuration(hours * HOUR, { hoursOnly: true })} úteis`
    : formatDuration(hours * HOUR);
}

/** SLA só vale para OS de produção já confirmadas (não orçamento, venda de balcão ou cancelada). */
export function hasSla(kind: string, status: string) {
  return kind === "producao" && status !== "orcamento" && status !== "cancelado";
}

/** Retorno de `public.sla_report` (horas em decimal, de trabalho na regra da gráfica). */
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
  open: { total: number; no_deadline: number; late: number; at_risk: number; paused?: number };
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

/** Lê o `sla_settings` do banco no formato do app. */
export function slaConfigFrom(
  row: {
    hours_mode: string;
    schedule: unknown;
    warning_pct: number;
    critical_pct: number;
  } | null,
  holidays: string[],
): SlaConfig {
  if (!row) return { ...DEFAULT_SLA_CONFIG, holidays };
  const raw = Array.isArray(row.schedule) ? row.schedule : [];
  const schedule = Array.from({ length: 7 }, (_, i) => {
    const d = raw[i] as { start?: unknown; end?: unknown } | null | undefined;
    return d && typeof d.start === "string" && typeof d.end === "string"
      ? { start: d.start, end: d.end }
      : null;
  });
  return {
    mode: row.hours_mode === "comerciais" ? "comerciais" : "corridas",
    schedule,
    holidays,
    warningPct: Number(row.warning_pct),
    criticalPct: Number(row.critical_pct),
  };
}
