"use client";

import { CalendarPlus, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "cn";
import { parseDecimal } from "@/lib/form-schemas";
import { formatDate } from "@/lib/format";
import type { DayHours } from "@/lib/orders/sla";
import { addHoliday, addNationalHolidays, removeHoliday, saveSlaSettings } from "./actions";

type Values = {
  hours_mode: "corridas" | "comerciais";
  schedule: (DayHours | null)[];
  warning_pct: number;
  critical_pct: number;
};

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MODES = [
  {
    value: "corridas",
    label: "Horas corridas",
    hint: "O relógio corre 24 horas por dia, todos os dias.",
  },
  {
    value: "comerciais",
    label: "Horário comercial",
    hint: "Só conta o expediente abaixo; noites, dias fechados e feriados ficam de fora.",
  },
] as const;

const fmt = (n: number) => n.toLocaleString("pt-BR");

export function SlaSettingsForm({
  initial,
  holidays,
  canManage,
}: {
  initial: Values;
  holidays: { id: string; day: string; name: string }[];
  canManage: boolean;
}) {
  const [values, setValues] = useState(initial);
  const [warningText, setWarningText] = useState(fmt(initial.warning_pct));
  const [criticalText, setCriticalText] = useState(fmt(initial.critical_pct));
  const [pending, start] = useTransition();
  const business = values.hours_mode === "comerciais";

  const setDay = (i: number, hours: DayHours | null) =>
    setValues((v) => ({ ...v, schedule: v.schedule.map((d, j) => (j === i ? hours : d)) }));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    start(async () => {
      const r = await saveSlaSettings({
        ...values,
        warning_pct: parseDecimal(warningText) ?? -1,
        critical_pct: parseDecimal(criticalText) ?? -1,
      });
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submit} className="flex flex-col gap-6">
        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="mb-1 font-heading text-lg font-semibold">Como contar o tempo</h2>
          <p className="mb-4 text-sm text-muted-foreground">
            O relógio começa na confirmação, para enquanto a OS espera o cliente (orçamento, arte ou
            aprovação) e termina quando o pedido é enviado.
          </p>
          <fieldset disabled={!canManage} className="grid gap-3 sm:grid-cols-2">
            <legend className="sr-only">Modo de contagem</legend>
            {MODES.map((m) => (
              <label
                key={m.value}
                className={cn(
                  "flex min-h-11 cursor-pointer gap-3 rounded-xl border p-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  values.hours_mode === m.value && "border-primary bg-primary/5",
                )}
              >
                <input
                  type="radio"
                  name="hours_mode"
                  value={m.value}
                  checked={values.hours_mode === m.value}
                  onChange={() => setValues((v) => ({ ...v, hours_mode: m.value }))}
                  className="mt-1 size-4 accent-primary"
                />
                <span>
                  <span className="block text-sm font-medium">{m.label}</span>
                  <span className="block text-xs text-muted-foreground">{m.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </section>

        <section
          className={cn("rounded-2xl border p-5 shadow-sm", business ? "bg-card" : "bg-muted/40")}
        >
          <h2 className="mb-1 font-heading text-lg font-semibold">Expediente</h2>
          <p className="mb-4 text-sm text-muted-foreground">
            {business
              ? "Horário em que a produção trabalha em cada dia da semana."
              : "Só vale no horário comercial. Também define o fim do prazo padrão dos produtos."}
          </p>
          <fieldset disabled={!canManage}>
            <legend className="sr-only">Expediente por dia da semana</legend>
            <ul className="divide-y">
              {WEEKDAYS.map((name, i) => {
                const hours = values.schedule[i];
                return (
                  <li
                    key={name}
                    className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-2"
                  >
                    <label className="flex min-h-11 items-center gap-3">
                      <Switch
                        checked={!!hours}
                        onCheckedChange={(open) =>
                          setDay(i, open ? { start: "08:00", end: "18:00" } : null)
                        }
                        aria-label={`${name} aberto`}
                      />
                      <span className="w-20 text-sm font-medium">{name}</span>
                    </label>
                    {hours ? (
                      <span className="flex items-center gap-2 text-sm">
                        <Input
                          type="time"
                          value={hours.start}
                          onChange={(e) => setDay(i, { ...hours, start: e.target.value })}
                          className="min-h-11 w-28"
                          aria-label={`${name}: início`}
                        />
                        às
                        <Input
                          type="time"
                          value={hours.end}
                          onChange={(e) => setDay(i, { ...hours, end: e.target.value })}
                          className="min-h-11 w-28"
                          aria-label={`${name}: fim`}
                        />
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">Fechado</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </fieldset>
        </section>

        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="mb-1 font-heading text-lg font-semibold">Cores do selo</h2>
          <p className="mb-4 text-sm text-muted-foreground">
            Quanto do prazo ainda resta quando o selo fica amarelo (atenção) e vermelho (crítico).
          </p>
          <fieldset disabled={!canManage} className="grid gap-4 sm:grid-cols-2">
            <legend className="sr-only">Limites de cor</legend>
            <div className="flex flex-col gap-2">
              <Label htmlFor="sla-warning">Atenção abaixo de (%)</Label>
              <Input
                id="sla-warning"
                inputMode="decimal"
                value={warningText}
                onChange={(e) => setWarningText(e.target.value)}
                className="min-h-11"
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="sla-critical">Crítico abaixo de (%)</Label>
              <Input
                id="sla-critical"
                inputMode="decimal"
                value={criticalText}
                onChange={(e) => setCriticalText(e.target.value)}
                className="min-h-11"
              />
            </div>
          </fieldset>
        </section>

        {canManage && (
          <Button type="submit" className="min-h-11 self-end" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Save />}
            Salvar
          </Button>
        )}
      </form>

      <Holidays holidays={holidays} canManage={canManage} business={business} />
    </div>
  );
}

function Holidays({
  holidays,
  canManage,
  business,
}: {
  holidays: { id: string; day: string; name: string }[];
  canManage: boolean;
  business: boolean;
}) {
  const year = new Date().getFullYear();
  const [day, setDay] = useState("");
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const upcoming = holidays.filter((h) => h.day >= `${year}-01-01`);

  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) toast.success(r.message);
      else toast.error(r.error);
    });

  return (
    <section className="rounded-2xl border bg-card p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">Feriados</h2>
          <p className="text-sm text-muted-foreground">
            {business
              ? "Dias em que a gráfica não trabalha: não contam no prazo."
              : "Só contam no horário comercial; com horas corridas ficam guardados."}
          </p>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            {[year, year + 1].map((y) => (
              <Button
                key={y}
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={pending}
                onClick={() => run(() => addNationalHolidays(y))}
              >
                <CalendarPlus />
                Nacionais de {y}
              </Button>
            ))}
          </div>
        )}
      </div>

      {canManage && (
        <form
          className="mb-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await addHoliday({ day, name });
              if (r.ok) {
                setDay("");
                setName("");
              }
              return r;
            });
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="hol-day">Data</Label>
            <Input
              id="hol-day"
              type="date"
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className="min-h-11 w-44"
            />
          </div>
          <div className="flex min-w-48 flex-1 flex-col gap-2">
            <Label htmlFor="hol-name">Nome</Label>
            <Input
              id="hol-name"
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Aniversário da cidade"
              className="min-h-11"
            />
          </div>
          <Button type="submit" className="min-h-11" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Plus />}
            Incluir
          </Button>
        </form>
      )}

      {upcoming.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nenhum feriado cadastrado a partir deste ano.
        </p>
      ) : (
        <ul className="divide-y">
          {upcoming.map((h) => (
            <li key={h.id} className="flex min-h-12 items-center justify-between gap-3 py-1.5">
              <span className="text-sm">
                <span className="font-medium tabular-nums">
                  {formatDate(`${h.day}T12:00:00-03:00`)}
                </span>{" "}
                <span className="text-muted-foreground">· {h.name}</span>
              </span>
              {canManage && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  disabled={pending}
                  aria-label={`Remover ${h.name}`}
                  onClick={() => run(() => removeHoliday(h.id))}
                >
                  <Trash2 />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
