/**
 * Relatório de pedidos e vendas (Fase 10.2): período, filtros e formato dos dados
 * devolvidos pela função `sales_report` do banco.
 */
import { addDays, daysBetween } from "@/lib/orders/deadline";

export const PERIOD_PRESETS = {
  "7d": "7 dias",
  "30d": "30 dias",
  mes: "Este mês",
  "mes-anterior": "Mês passado",
  "90d": "90 dias",
  ano: "Este ano",
} as const;
export type PeriodPreset = keyof typeof PERIOD_PRESETS;

export const GROUPS = { dia: "Dia", semana: "Semana", mes: "Mês" } as const;
export type Group = keyof typeof GROUPS;

/** Maior período aceito pelo banco. */
export const MAX_DAYS = 732;

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Data AAAA-MM-DD que existe no calendário (31/02 não passa). */
const validIso = (v: unknown): v is string => {
  if (typeof v !== "string" || !ISO.test(v)) return false;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

export type ReportPeriod = {
  from: string;
  to: string;
  /** Atalho escolhido; null = datas digitadas. */
  preset: PeriodPreset | null;
  group: Group;
  days: number;
};

/** Agrupamento padrão: dia até 2 meses, semana até 6 meses, mês acima disso. */
export function defaultGroup(days: number): Group {
  if (days <= 62) return "dia";
  if (days <= 186) return "semana";
  return "mes";
}

/** Lê `?periodo=`, `?de=`, `?ate=` e `?agrupar=` (datas em São Paulo). */
export function parsePeriod(params: Record<string, unknown>, today: string): ReportPeriod {
  let from: string;
  let to = today;
  let preset: PeriodPreset | null = null;

  // Só uma das datas preenchida: a outra fica em branco sem quebrar o relatório
  // ("de" sozinho vai até hoje; "até" sozinho volta 30 dias).
  const de = validIso(params.de) ? params.de : null;
  const ate = validIso(params.ate) ? params.ate : null;
  if ((de || ate) && (!de || !ate || de <= ate)) {
    to = ate && ate < today ? ate : today;
    from = de ?? addDays(to, -29);
    if (from > to) from = to;
    if (daysBetween(from, to) + 1 > MAX_DAYS) from = addDays(to, -(MAX_DAYS - 1));
  } else {
    preset =
      typeof params.periodo === "string" && Object.hasOwn(PERIOD_PRESETS, params.periodo)
        ? (params.periodo as PeriodPreset)
        : "30d";
    const [y, m] = today.split("-").map(Number);
    const pad = (n: number) => String(n).padStart(2, "0");
    switch (preset) {
      case "7d":
        from = addDays(today, -6);
        break;
      case "mes":
        from = `${y}-${pad(m)}-01`;
        break;
      case "mes-anterior": {
        const start = new Date(Date.UTC(y, m - 2, 1));
        const end = new Date(Date.UTC(y, m - 1, 0));
        from = start.toISOString().slice(0, 10);
        to = end.toISOString().slice(0, 10);
        break;
      }
      case "90d":
        from = addDays(today, -89);
        break;
      case "ano":
        from = `${y}-01-01`;
        break;
      default:
        from = addDays(today, -29);
    }
  }
  const days = daysBetween(from, to) + 1;
  const group =
    typeof params.agrupar === "string" && Object.hasOwn(GROUPS, params.agrupar)
      ? (params.agrupar as Group)
      : defaultGroup(days);
  return { from, to, preset, group, days };
}

export type Summary = {
  from: string;
  to: string;
  orders: number;
  gross: number;
  fees: number;
  net: number;
  discounts: number;
  avg_ticket: number;
  canceled: number;
  canceled_value: number;
  returns: number;
  returns_value: number;
};

export type SalesReport = {
  group: Group;
  summary: Summary;
  previous: Summary;
  last_year: Summary | null;
  series: { bucket: string; orders: number; gross: number; net: number; prev_gross: number }[];
  sellers: {
    user_id: string | null;
    name: string;
    role: string | null;
    orders: number;
    gross: number;
    avg_ticket: number;
    discounts: number;
  }[];
  roles: { role: string; people: number; orders: number; gross: number }[];
  channels: { channel: string; orders: number; gross: number; net: number }[];
  products: {
    product: string;
    variant: string | null;
    sku: string | null;
    quantity: number;
    revenue: number;
    orders: number;
  }[];
  customers: {
    name: string;
    customer_id: string | null;
    orders: number;
    gross: number;
    avg_ticket: number;
    last_at: string;
    last_order_id: string;
  }[];
  /** dow: 1 = segunda ... 7 = domingo (ISO); hour: 0 a 23, horário de São Paulo. */
  heatmap: { dow: number; hour: number; orders: number; gross: number }[];
  quotes: { created: number; converted: number };
};

/** Variação percentual com uma casa; null quando não há base de comparação. */
export function change(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Fatia de um total em pontos percentuais (uma casa). */
export function share(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 1000) / 10 : 0;
}

export const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"] as const;

/** Matriz 7 × 24 (segunda a domingo × hora) com a quantidade de pedidos. */
export function heatmapMatrix(cells: SalesReport["heatmap"]) {
  const matrix = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  let max = 0;
  for (const c of cells) {
    if (c.dow < 1 || c.dow > 7 || c.hour < 0 || c.hour > 23) continue;
    matrix[c.dow - 1][c.hour] += c.orders;
    max = Math.max(max, matrix[c.dow - 1][c.hour]);
  }
  return { matrix, max };
}

/** Rótulo de cada barra da evolução: dia "06/12", semana "sem. 30/11", mês "dez/26". */
export function bucketLabel(bucket: string, group: Group) {
  const [y, m, d] = bucket.split("-");
  if (group === "mes") {
    const month = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" })
      .format(new Date(`${bucket}T12:00:00Z`))
      .replace(".", "");
    return `${month}/${y.slice(2)}`;
  }
  return group === "semana" ? `sem. ${d}/${m}` : `${d}/${m}`;
}
