/** Tempo em cada etapa da OS e quem respondeu por ela, a partir da linha do tempo. */
import type { OrderStatus } from "./status";

export type TimelineEvent = {
  type: string;
  to_status: OrderStatus | null;
  actor_id: string | null;
  subject_id?: string | null;
  created_at: string;
};

export type Stage = {
  status: OrderStatus;
  start: string;
  /** Nulo = etapa atual. */
  end: string | null;
  ms: number;
  /** Responsável durante a etapa (o último designado; passa de uma etapa para a outra). */
  responsibleId: string | null;
  /** Quem levou a OS para a etapa. */
  movedById: string | null;
};

/** Etapas em ordem; eventos podem vir em qualquer ordem. */
export function orderStages(events: TimelineEvent[], now: Date): Stage[] {
  const sorted = [...events].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const stages: Stage[] = [];
  for (const e of sorted) {
    const current = stages.at(-1);
    if ((e.type === "criado" || e.type === "status") && e.to_status) {
      if (current && current.status === e.to_status && !current.end) continue;
      if (current && !current.end) current.end = e.created_at;
      stages.push({
        status: e.to_status,
        start: e.created_at,
        end: null,
        ms: 0,
        responsibleId: current?.responsibleId ?? null,
        movedById: e.actor_id,
      });
    } else if (e.type === "responsavel" && current && !current.end) {
      current.responsibleId = e.subject_id ?? null;
    }
  }
  for (const s of stages) {
    s.ms = Math.max(0, (s.end ? Date.parse(s.end) : now.getTime()) - Date.parse(s.start));
  }
  return stages;
}

/** Soma do tempo por etapa (a OS pode passar mais de uma vez pela mesma etapa). */
export function timeByStatus(stages: Stage[]) {
  const total = new Map<OrderStatus, number>();
  for (const s of stages) total.set(s.status, (total.get(s.status) ?? 0) + s.ms);
  return total;
}
