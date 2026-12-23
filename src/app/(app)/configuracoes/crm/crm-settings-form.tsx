"use client";

import { Loader2, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmButton } from "@/components/kit/confirm-button";
import { Pill } from "@/components/kit/data-list";
import { EntityFormDialog } from "@/components/kit/entity-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  TEMPLATE_CHANNEL_LABELS,
  TEMPLATE_CHANNELS,
  type TemplateChannel,
} from "@/lib/crm/follow-ups";
import { deleteTemplate, saveCrmSettings, saveTemplate } from "./actions";
import { templateSchema, type CrmSettingsValues } from "./schema";

type Rule = {
  enabled:
    "quote_expiring_enabled" | "post_delivery_enabled" | "inactive_enabled" | "repurchase_enabled";
  days: "quote_expiring_days" | "post_delivery_days" | "inactive_days" | "repurchase_days";
  label: string;
  hint: string;
  daysLabel: string;
  min: number;
  max: number;
};

const RULES: Rule[] = [
  {
    enabled: "quote_expiring_enabled",
    days: "quote_expiring_days",
    label: "Orçamento vencendo",
    hint: "Lembra de procurar o cliente antes de a proposta perder a validade.",
    daysLabel: "Dias antes de vencer",
    min: 1,
    max: 30,
  },
  {
    enabled: "post_delivery_enabled",
    days: "post_delivery_days",
    label: "Pós-entrega",
    hint: "Pergunta se ficou tudo certo depois que o pedido foi entregue.",
    daysLabel: "Dias depois da entrega",
    min: 1,
    max: 90,
  },
  {
    enabled: "inactive_enabled",
    days: "inactive_days",
    label: "Cliente sem comprar",
    hint: "Avisa quando um cliente que já comprou some por muito tempo.",
    daysLabel: "Dias sem comprar",
    min: 30,
    max: 730,
  },
  {
    enabled: "repurchase_enabled",
    days: "repurchase_days",
    label: "Recompra prevista",
    hint: "Calcula quando o cliente costuma voltar a comprar cada categoria de produto e lembra antes.",
    daysLabel: "Dias antes da data prevista",
    min: 1,
    max: 60,
  },
];

export function CrmRulesForm({
  initial,
  canManage,
}: {
  initial: CrmSettingsValues;
  canManage: boolean;
}) {
  const [values, setValues] = useState(initial);
  const [pending, start] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const result = await saveCrmSettings(values);
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <ul className="divide-y rounded-xl border">
        {RULES.map((r) => (
          <li
            key={r.enabled}
            className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between"
          >
            <div className="flex items-start gap-3">
              <Switch
                id={r.enabled}
                checked={values[r.enabled]}
                disabled={!canManage}
                onCheckedChange={(v) => setValues((s) => ({ ...s, [r.enabled]: v }))}
                className="mt-0.5"
              />
              <div>
                <Label htmlFor={r.enabled} className="font-medium">
                  {r.label}
                </Label>
                <p className="text-sm text-muted-foreground">{r.hint}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 md:w-56">
              <Label htmlFor={r.days} className="shrink-0 text-sm text-muted-foreground">
                {r.daysLabel}
              </Label>
              <Input
                id={r.days}
                type="number"
                inputMode="numeric"
                min={r.min}
                max={r.max}
                className="min-h-11 w-20 md:min-h-9"
                value={values[r.days]}
                disabled={!canManage || !values[r.enabled]}
                onChange={(e) => setValues((s) => ({ ...s, [r.days]: Number(e.target.value) }))}
              />
            </div>
          </li>
        ))}
      </ul>
      {canManage && (
        <Button type="submit" className="min-h-11 self-start md:min-h-9" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar regras
        </Button>
      )}
    </form>
  );
}

type Template = { id: string; name: string; channel: string; body: string };

export function TemplatesPanel({
  templates,
  canManage,
}: {
  templates: Template[];
  canManage: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      {canManage && (
        <div>
          <TemplateDialog />
        </div>
      )}
      {templates.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum modelo ainda.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {templates.map((t) => (
            <li key={t.id} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {t.name}
                  <Pill>{TEMPLATE_CHANNEL_LABELS[t.channel as TemplateChannel] ?? t.channel}</Pill>
                </p>
                <p className="mt-1 text-sm break-words whitespace-pre-wrap text-muted-foreground">
                  {t.body}
                </p>
              </div>
              {canManage && (
                <div className="flex shrink-0 gap-1">
                  <TemplateDialog template={t} />
                  <ConfirmButton
                    trigger={
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 md:size-8"
                        aria-label={`Apagar o modelo ${t.name}`}
                      >
                        <Trash2 />
                      </Button>
                    }
                    title={`Apagar o modelo ${t.name}?`}
                    description="O modelo deixa de aparecer no botão do WhatsApp. Mensagens já enviadas não mudam."
                    confirmLabel="Apagar"
                    action={() => deleteTemplate(t.id)}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TemplateDialog({ template }: { template?: Template }) {
  return (
    <EntityFormDialog
      wide
      title={template ? "Editar modelo" : "Novo modelo"}
      description="Variáveis que viram os dados do cliente: {cliente}, {contato}, {pedido}, {validade} e {grafica}."
      trigger={
        template ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 md:size-8"
            aria-label={`Editar o modelo ${template.name}`}
          >
            <Pencil />
          </Button>
        ) : (
          <Button variant="outline">
            <Plus />
            Novo modelo
          </Button>
        )
      }
      schema={templateSchema}
      defaultValues={{
        name: template?.name ?? "",
        channel: template?.channel ?? "whatsapp",
        body: template?.body ?? "",
      }}
      fields={[
        { name: "name", label: "Nome", half: true },
        {
          name: "channel",
          label: "Canal",
          type: "select",
          half: true,
          options: TEMPLATE_CHANNELS.map((c) => ({ value: c, label: TEMPLATE_CHANNEL_LABELS[c] })),
        },
        { name: "body", label: "Mensagem", type: "textarea" },
      ]}
      action={(values) => saveTemplate(template?.id ?? null, values)}
      submitLabel={template ? "Salvar" : "Criar modelo"}
    />
  );
}
