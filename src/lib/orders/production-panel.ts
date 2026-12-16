/** Painel touch da produção: filas, setores e o botão de cada etapa. */
import type { SlaInput } from "./sla";
import type { OrderStatus } from "./status";

export const PANEL_STATUSES = ["aprovado", "em_impressao", "acabamento"] as const;
export type PanelStatus = (typeof PANEL_STATUSES)[number];

export const PANEL_COLUMNS: Record<
  PanelStatus,
  { title: string; action: string; next: OrderStatus; done: string }
> = {
  aprovado: {
    title: "Fila para imprimir",
    action: "Começar impressão",
    next: "em_impressao",
    done: "foi para impressão",
  },
  em_impressao: {
    title: "Imprimindo",
    action: "Impressão concluída",
    next: "acabamento",
    done: "foi para o acabamento",
  },
  acabamento: {
    title: "Acabamento",
    action: "Acabamento concluído",
    next: "expedicao",
    done: "está pronto para a expedição",
  },
};

/** Setor da TV: a da impressora vê só a impressão, a do acabamento só o acabamento. */
export const PANEL_SECTORS = {
  tudo: { label: "Tudo", columns: PANEL_STATUSES },
  impressao: { label: "Impressão", columns: ["aprovado", "em_impressao"] as const },
  acabamento: { label: "Acabamento", columns: ["acabamento"] as const },
} as const;
export type PanelSector = keyof typeof PANEL_SECTORS;

export function parseSector(value: unknown): PanelSector {
  return typeof value === "string" && Object.hasOwn(PANEL_SECTORS, value)
    ? (value as PanelSector)
    : "tudo";
}

export type PanelOrder = {
  id: string;
  number: number;
  /** Coluna do painel ("novo" sem arte entra na fila como aprovado). */
  status: PanelStatus;
  /** Status de verdade no banco (de onde o pedido sai ao avançar ou desfazer). */
  realStatus: OrderStatus;
  channel: string;
  customerName: string;
  dueDate: string | null;
  notes: string | null;
  since: string | null;
  thumb: string | null;
  sla: SlaInput;
  items: {
    description: string;
    quantity: number;
    measure: string | null;
    finishing: string | null;
  }[];
};

export type PanelDone = {
  orderId: string;
  number: number;
  customerName: string;
  step: string;
  by: string;
  at: string;
};

/** Ordem da fila: atrasados e prazos mais próximos primeiro; sem prazo por último. */
export function sortQueue<T extends { dueDate: string | null; number: number }>(list: T[]) {
  return [...list].sort((a, b) => {
    if (a.dueDate !== b.dueDate) {
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    }
    return a.number - b.number;
  });
}
