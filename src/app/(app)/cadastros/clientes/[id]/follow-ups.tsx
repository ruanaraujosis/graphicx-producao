"use client";

import {
  AlertTriangle,
  Check,
  Loader2,
  MessageCircle,
  Pencil,
  Plus,
  RotateCcw,
  UserRoundCheck,
  X,
} from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Pill } from "@/components/kit/data-list";
import { EntityFormDialog, type FieldConfig } from "@/components/kit/entity-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  fillTemplate,
  TASK_KIND_LABELS,
  TASK_KINDS,
  TASK_SOURCE_LABELS,
  whatsappUrl,
  type TaskKind,
} from "@/lib/crm/follow-ups";
import { formatDateTime } from "@/lib/format";
import { ASSIGN_ME, ASSIGN_QUEUE, taskSchema } from "../crm-schema";
import { saveTask, setTaskStatus, takeTask } from "../follow-up-actions";

export type TaskRow = {
  id: string;
  kind: string;
  title: string;
  notes: string | null;
  assigned_to: string | null;
  due_at: string;
  status: string;
  source: string;
  contact_id: string | null;
  order_number: number | null;
  quote_valid_until: string | null;
  completed_at: string | null;
};

export type TemplateRow = { id: string; name: string; body: string };

type Contact = { id: string; name: string; whatsapp: string | null };

type Props = {
  customerId: string;
  customerName: string;
  customerWhatsapp: string | null;
  organizationName: string;
  tasks: TaskRow[];
  contacts: Contact[];
  templates: TemplateRow[];
  team: readonly { value: string; label: string }[];
  /** Pode criar e mexer nos follow-ups visíveis. */
  canWrite: boolean;
  /** Pode passar follow-up para outra pessoa (crm.gerenciar). */
  canAssignOthers: boolean;
  currentUserId: string;
  /** O cliente disse que não quer ofertas por WhatsApp. */
  whatsappRefused: boolean;
  today: string;
};

/** "2026-12-20T12:00:00Z" → "2026-12-20" em São Paulo. */
function dateInSaoPaulo(value: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(value),
  );
}

export function FollowUpsPanel(props: Props) {
  const { tasks, canWrite, today } = props;
  const open = tasks.filter((t) => t.status === "aberta");
  const done = tasks.filter((t) => t.status !== "aberta");
  return (
    <div className="flex flex-col gap-4">
      {canWrite && (
        <div>
          <TaskDialog {...props} />
        </div>
      )}
      {open.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum follow-up em aberto.</p>
      ) : (
        <ul className="divide-y rounded-xl border">
          {open.map((t) => (
            <TaskItem key={t.id} task={t} late={dateInSaoPaulo(t.due_at) < today} {...props} />
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer py-2 text-muted-foreground">
            Concluídos e cancelados recentes
          </summary>
          <ul className="mt-2 divide-y rounded-xl border">
            {done.map((t) => (
              <TaskItem key={t.id} task={t} late={false} {...props} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function TaskItem({ task, late, ...props }: Props & { task: TaskRow; late: boolean }) {
  const { canWrite, team, currentUserId } = props;
  const [pending, startTransition] = useTransition();
  const people = new Map(team.map((t) => [t.value, t.label]));
  const isOpen = task.status === "aberta";
  const who = task.assigned_to
    ? task.assigned_to === currentUserId
      ? "Você"
      : (people.get(task.assigned_to) ?? "Pessoa fora da equipe")
    : "Fila da equipe";

  function run(
    action: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>,
  ) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  }

  return (
    <li className="flex flex-col gap-2 p-3 md:flex-row md:items-start md:justify-between">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          {task.title}
          <Pill>{TASK_KIND_LABELS[task.kind as TaskKind] ?? task.kind}</Pill>
          {late && <Pill tone="danger">Atrasado</Pill>}
          {task.status === "feita" && <Pill tone="success">Feito</Pill>}
          {task.status === "cancelada" && <Pill tone="muted">Cancelado</Pill>}
        </p>
        <p className="text-sm text-muted-foreground">
          {isOpen
            ? `Para ${formatDateTime(task.due_at)}`
            : task.completed_at
              ? formatDateTime(task.completed_at)
              : ""}{" "}
          · {who}
          {task.source !== "manual" ? ` · ${TASK_SOURCE_LABELS[task.source] ?? ""}` : ""}
        </p>
        {task.notes && (
          <p className="mt-1 text-sm break-words whitespace-pre-wrap text-muted-foreground">
            {task.notes}
          </p>
        )}
      </div>
      {canWrite && (
        <div className="flex shrink-0 flex-wrap gap-1">
          {isOpen ? (
            <>
              <WhatsAppButton task={task} {...props} />
              {!task.assigned_to && (
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-11 md:min-h-8"
                  disabled={pending}
                  onClick={() => run(() => takeTask(task.id))}
                >
                  <UserRoundCheck />
                  Assumir
                </Button>
              )}
              <Button
                size="sm"
                className="min-h-11 md:min-h-8"
                disabled={pending}
                onClick={() => run(() => setTaskStatus(task.id, "feita"))}
              >
                {pending ? <Loader2 className="animate-spin" /> : <Check />}
                Concluir
              </Button>
              <TaskDialog {...props} task={task} />
              <Button
                variant="ghost"
                size="icon"
                className="size-11 md:size-8"
                aria-label={`Cancelar o follow-up ${task.title}`}
                disabled={pending}
                onClick={() => run(() => setTaskStatus(task.id, "cancelada"))}
              >
                <X />
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 md:min-h-8"
              disabled={pending}
              onClick={() => run(() => setTaskStatus(task.id, "aberta"))}
            >
              <RotateCcw />
              Reabrir
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function TaskDialog({
  customerId,
  contacts,
  team,
  canAssignOthers,
  currentUserId,
  today,
  task,
}: Props & { task?: TaskRow }) {
  const assignOptions = [
    { value: ASSIGN_ME, label: "Eu" },
    { value: ASSIGN_QUEUE, label: "Fila da equipe" },
    ...(canAssignOthers ? team.filter((t) => t.value !== currentUserId) : []),
  ];
  const fields: FieldConfig[] = [
    { name: "title", label: "O que fazer", placeholder: "Ex.: ligar para fechar o banner" },
    {
      name: "kind",
      label: "Como",
      type: "select",
      half: true,
      options: TASK_KINDS.map((k) => ({ value: k, label: TASK_KIND_LABELS[k] })),
    },
    { name: "due_date", label: "Quando", type: "date", half: true },
    { name: "assigned", label: "Quem faz", type: "select", half: true, options: assignOptions },
    ...(contacts.length > 0
      ? [
          {
            name: "contact_id",
            label: "Com quem falar",
            type: "select" as const,
            half: true,
            options: [
              { value: "__none", label: "O próprio cliente" },
              ...contacts.map((c) => ({ value: c.id, label: c.name })),
            ],
          },
        ]
      : []),
    { name: "notes", label: "Observações", type: "textarea" },
  ];
  const assigned = !task
    ? ASSIGN_ME
    : !task.assigned_to
      ? ASSIGN_QUEUE
      : task.assigned_to === currentUserId
        ? ASSIGN_ME
        : task.assigned_to;
  return (
    <EntityFormDialog
      wide
      title={task ? "Editar follow-up" : "Novo follow-up"}
      trigger={
        task ? (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 md:size-8"
            aria-label={`Editar o follow-up ${task.title}`}
          >
            <Pencil />
          </Button>
        ) : (
          <Button variant="outline">
            <Plus />
            Novo follow-up
          </Button>
        )
      }
      schema={taskSchema}
      defaultValues={{
        title: task?.title ?? "",
        kind: task?.kind ?? "ligar",
        due_date: task ? dateInSaoPaulo(task.due_at) : today,
        assigned,
        contact_id: task?.contact_id ?? "__none",
        notes: task?.notes ?? "",
      }}
      fields={fields}
      action={(values) => saveTask(customerId, task?.id ?? null, values)}
      submitLabel={task ? "Salvar" : "Criar follow-up"}
    />
  );
}

function WhatsAppButton({
  task,
  customerName,
  customerWhatsapp,
  organizationName,
  contacts,
  templates,
  whatsappRefused,
}: Props & { task: TaskRow }) {
  const contact = task.contact_id ? contacts.find((c) => c.id === task.contact_id) : undefined;
  const phone = contact?.whatsapp ?? customerWhatsapp;
  const [open, setOpen] = useState(false);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "");
  const [text, setText] = useState("");
  const [service, setService] = useState(false);
  if (!phone) return null;

  const vars = {
    cliente: customerName,
    contato: contact?.name ?? customerName.split(" ")[0],
    pedido: task.order_number ? `#${task.order_number}` : "",
    validade: task.quote_valid_until
      ? task.quote_valid_until.slice(0, 10).split("-").reverse().join("/")
      : "",
    grafica: organizationName,
  };
  const fill = (id: string) => {
    const t = templates.find((x) => x.id === id);
    return t ? fillTemplate(t.body, vars) : "";
  };
  const url = whatsappUrl(phone, text);
  // Cliente sem comprar é oferta por natureza: a recusa não tem exceção.
  const offerOnly = task.source === "cliente_inativo";
  const blocked = whatsappRefused && (offerOnly || !service);
  const toMainNumber = Boolean(contact && !contact.whatsapp);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setText(fill(templateId));
          setService(false);
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="min-h-11 md:min-h-8">
          <MessageCircle />
          WhatsApp
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mensagem pelo WhatsApp</DialogTitle>
          <DialogDescription>
            {toMainNumber
              ? `${contact?.name} não tem WhatsApp no cadastro: a mensagem vai para o número principal de ${customerName}.`
              : `Abre o WhatsApp com o texto pronto para ${contact?.name ?? customerName}.`}{" "}
            Nada é enviado sem você apertar enviar lá.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          {templates.length > 0 && (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`wa-template-${task.id}`}>Modelo</Label>
              <Select
                value={templateId}
                onValueChange={(id) => {
                  setTemplateId(id);
                  setText(fill(id));
                }}
              >
                <SelectTrigger id={`wa-template-${task.id}`} className="min-h-11 md:min-h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-1">
            <Label htmlFor={`wa-text-${task.id}`}>Mensagem</Label>
            <Textarea
              id={`wa-text-${task.id}`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={5}
              maxLength={1000}
            />
          </div>
          {whatsappRefused && (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
              <div className="flex flex-col gap-2">
                <p>
                  O cliente disse que <strong>não quer ofertas</strong> pelo WhatsApp.{" "}
                  {offerOnly
                    ? "Para um cliente sem comprar, procure por telefone ou e-mail."
                    : "Avisos do próprio pedido (pronto, entrega, cobrança) continuam permitidos."}
                </p>
                {!offerOnly && (
                  <label className="flex min-h-11 items-center gap-2 md:min-h-0">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={service}
                      onChange={(e) => setService(e.target.checked)}
                    />
                    É um aviso do pedido, não uma oferta
                  </label>
                )}
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          {url && !blocked && text.trim() ? (
            <Button asChild onClick={() => setOpen(false)}>
              <a href={url} target="_blank" rel="noopener noreferrer">
                <MessageCircle />
                Abrir o WhatsApp
              </a>
            </Button>
          ) : (
            <Button disabled>
              <MessageCircle />
              Abrir o WhatsApp
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
