"use client";

import {
  ListChecks,
  Loader2,
  MessageSquareText,
  Package,
  Pencil,
  ShieldCheck,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmButton } from "@/components/kit/confirm-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import { STATUS_LABELS } from "@/lib/orders/status";
import { deleteNote, loadTimeline, saveNote, type TimelineItem } from "../crm-actions";
import { CONSENT_CHANNEL_LABELS } from "../crm-schema";

const NO_CONTACT = "__none";
const MAX_NOTE = 2000;

type Props = {
  customerId: string;
  initial: { items: TimelineItem[]; hasMore: boolean };
  /** Nomes da equipe por id (autor da anotação, quem mudou o pedido). */
  people: Record<string, string>;
  contacts: readonly { id: string; name: string }[];
  /** Pode anotar (e editar as próprias anotações). */
  canWrite: boolean;
  /** Pode apagar anotações (crm.gerenciar). */
  canDelete: boolean;
  currentUserId: string;
};

export function CustomerTimeline({
  customerId,
  initial,
  people,
  contacts,
  canWrite,
  canDelete,
  currentUserId,
}: Props) {
  const [items, setItems] = useState(initial.items);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [loading, startLoading] = useTransition();
  const contactNames = new Map(contacts.map((c) => [c.id, c.name]));

  /** Volta para a primeira página (depois de gravar, editar ou apagar). */
  async function reload() {
    try {
      const page = await loadTimeline(customerId, null);
      setItems(page.items);
      setHasMore(page.hasMore);
    } catch {
      toast.error("Gravado, mas não foi possível atualizar a lista. Recarregue a página.");
    }
  }

  function loadMore() {
    const last = items.at(-1);
    if (!last) return;
    startLoading(async () => {
      try {
        const page = await loadTimeline(customerId, { at: last.at, key: last.key });
        setItems((prev) => [...prev, ...page.items]);
        setHasMore(page.hasMore);
      } catch {
        toast.error("Não foi possível carregar mais. Tente de novo.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {canWrite && <NoteForm customerId={customerId} contacts={contacts} onSaved={reload} />}

      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nada registrado ainda.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {items.map((item) => (
            <TimelineEntry
              key={item.key}
              item={item}
              customerId={customerId}
              people={people}
              contacts={contacts}
              contactNames={contactNames}
              canEdit={canWrite && item.kind === "anotacao" && item.actor_id === currentUserId}
              canDelete={canDelete && item.kind === "anotacao"}
              onChanged={reload}
            />
          ))}
        </ol>
      )}

      {hasMore && (
        <Button
          variant="outline"
          className="min-h-11 self-center md:min-h-9"
          disabled={loading}
          onClick={loadMore}
        >
          {loading && <Loader2 className="animate-spin" />}
          Carregar mais
        </Button>
      )}
    </div>
  );
}

function NoteForm({
  customerId,
  contacts,
  note,
  onSaved,
  onCancel,
}: {
  customerId: string;
  contacts: readonly { id: string; name: string }[];
  note?: { id: string; body: string; contactId: string | null };
  onSaved: () => Promise<void>;
  onCancel?: () => void;
}) {
  const id = useId();
  const [body, setBody] = useState(note?.body ?? "");
  const [contactId, setContactId] = useState(note?.contactId ?? NO_CONTACT);
  const [pending, startTransition] = useTransition();
  const blank = body.trim().length === 0;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (blank) return;
    startTransition(async () => {
      const result = await saveNote(customerId, note?.id ?? null, {
        body,
        contact_id: contactId,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      if (!note) {
        setBody("");
        setContactId(NO_CONTACT);
      }
      await onSaved();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-xl border p-3">
      <Label htmlFor={`${id}-body`}>{note ? "Editar anotação" : "Nova anotação"}</Label>
      <Textarea
        id={`${id}-body`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={MAX_NOTE}
        rows={3}
        placeholder="Ex.: prefere retirar no balcão; ligar depois das 14h."
      />
      <div className="flex flex-wrap items-end justify-between gap-2">
        {contacts.length > 0 ? (
          <div className="flex min-w-48 flex-col gap-1">
            <Label htmlFor={`${id}-contact`} className="text-xs text-muted-foreground">
              Sobre a conversa com
            </Label>
            <Select value={contactId} onValueChange={setContactId}>
              <SelectTrigger id={`${id}-contact`} className="min-h-11 md:min-h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_CONTACT}>O próprio cliente</SelectItem>
                {contacts.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">
            {body.length}/{MAX_NOTE}
          </span>
        )}
        <div className="flex gap-2">
          {onCancel && (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 md:min-h-9"
              onClick={onCancel}
              disabled={pending}
            >
              Cancelar
            </Button>
          )}
          <Button type="submit" className="min-h-11 md:min-h-9" disabled={pending || blank}>
            {pending && <Loader2 className="animate-spin" />}
            {note ? "Salvar" : "Anotar"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function TimelineEntry({
  item,
  customerId,
  people,
  contacts,
  contactNames,
  canEdit,
  canDelete,
  onChanged,
}: {
  item: TimelineItem;
  customerId: string;
  people: Record<string, string>;
  contacts: readonly { id: string; name: string }[];
  contactNames: Map<string, string>;
  canEdit: boolean;
  canDelete: boolean;
  onChanged: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const Icon = KIND_ICONS[item.kind] ?? Package;
  const actor =
    (item.actor_id && people[item.actor_id]) ||
    item.actor_label ||
    (item.actor_id ? "Pessoa fora da equipe" : null);
  const contact = item.contact_id ? contactNames.get(item.contact_id) : undefined;

  if (editing && item.note_id) {
    return (
      <li>
        <NoteForm
          customerId={customerId}
          contacts={contacts}
          note={{ id: item.note_id, body: item.message ?? "", contactId: item.contact_id }}
          onSaved={async () => {
            setEditing(false);
            await onChanged();
          }}
          onCancel={() => setEditing(false)}
        />
      </li>
    );
  }

  return (
    <li className="flex gap-3">
      <span
        className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
        aria-hidden
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
          <p className="text-sm">
            <EntryTitle item={item} actor={actor} contact={contact} />
          </p>
          {(canEdit || canDelete) && (
            <div className="-my-1 flex shrink-0 gap-1">
              {canEdit && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11 md:size-8"
                  aria-label="Editar anotação"
                  onClick={() => setEditing(true)}
                >
                  <Pencil />
                </Button>
              )}
              {canDelete && item.note_id && (
                <ConfirmButton
                  trigger={
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-11 md:size-8"
                      aria-label="Apagar anotação"
                    >
                      <Trash2 />
                    </Button>
                  }
                  title="Apagar a anotação?"
                  description="A anotação sai da ficha do cliente. Não dá para desfazer."
                  confirmLabel="Apagar"
                  action={async () => {
                    const result = await deleteNote(customerId, item.note_id as string);
                    if (result.ok) await onChanged();
                    return result;
                  }}
                />
              )}
            </div>
          )}
        </div>
        {item.message && showMessage(item) && (
          <p className="mt-1 text-sm break-words whitespace-pre-wrap text-muted-foreground">
            {item.message}
          </p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">
          {formatDateTime(item.at)}
          {item.edited ? " · editada" : ""}
        </p>
      </div>
    </li>
  );
}

const KIND_ICONS: Record<string, LucideIcon> = {
  pedido: Package,
  anotacao: MessageSquareText,
  consentimento: ShieldCheck,
  followup: ListChecks,
};

/** Anotações mostram o texto; dos pedidos, só o que o cliente ou a equipe escreveu. */
function showMessage(item: TimelineItem) {
  if (item.kind === "anotacao") return true;
  return (
    item.kind === "pedido" &&
    ["alteracao_pedida", "proposta_ajuste", "devolucao"].includes(item.event_type ?? "")
  );
}

function EntryTitle({
  item,
  actor,
  contact,
}: {
  item: TimelineItem;
  actor: string | null;
  contact: string | undefined;
}) {
  const who = actor ?? "O sistema";
  if (item.kind === "anotacao") {
    return (
      <>
        <strong className="font-medium">{actor ?? "Alguém"}</strong> anotou
        {contact ? ` sobre a conversa com ${contact}` : ""}
      </>
    );
  }
  if (item.kind === "followup") {
    return (
      <>
        <strong className="font-medium">{actor ?? "Alguém"}</strong> concluiu o follow-up
        {contact ? ` com ${contact}` : ""}: {item.message}
      </>
    );
  }
  if (item.kind === "consentimento") {
    const channel = item.consent_channel ? CONSENT_CHANNEL_LABELS[item.consent_channel] : "";
    return (
      <>
        {contact ?? "O cliente"} {item.consent_granted ? "aceitou" : "recusou"} ofertas por{" "}
        {channel}
        {actor ? <span className="text-muted-foreground"> · gravado por {actor}</span> : null}
      </>
    );
  }
  const ref = `${item.order_status === "orcamento" ? "orçamento" : "pedido"} #${item.order_number}`;
  const [before, after] = orderEventText(item).split("{ref}");
  return (
    <>
      <strong className="font-medium">{who}</strong> {before}
      {item.order_id ? (
        <Link href={`/pedidos/${item.order_id}`} className="underline-offset-4 hover:underline">
          {ref}
        </Link>
      ) : (
        ref
      )}
      {after}
    </>
  );
}

/** Texto do evento; {ref} vira o link para o pedido. */
function orderEventText(item: TimelineItem) {
  switch (item.event_type) {
    case "criado":
      return "criou o {ref}";
    case "status":
      return `moveu o {ref} para ${item.to_status ? STATUS_LABELS[item.to_status] : "?"}`;
    case "arte_aprovada":
      return "aprovou a arte do {ref}";
    case "alteracao_pedida":
      return "pediu alteração na arte do {ref}";
    case "proposta_enviada":
      return "enviou a proposta do {ref}";
    case "proposta_aceita":
      return "aceitou a proposta do {ref}";
    case "proposta_ajuste":
      return "pediu ajuste na proposta do {ref}";
    case "devolucao":
      return "registrou uma devolução no {ref}";
    default:
      return "mexeu no {ref}";
  }
}
