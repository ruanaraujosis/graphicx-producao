"use client";

import { Copy, KeyRound, Loader2, Pause, Play, Plus, RotateCw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ConfirmButton } from "@/components/kit/confirm-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  API_SCOPES,
  type ApiScope,
  EVENT_LABELS,
  SCOPE_LABELS,
  WEBHOOK_EVENTS,
  type WebhookEvent,
} from "@/lib/api/rules";
import {
  createApiKey,
  createWebhook,
  deleteWebhook,
  retryDelivery,
  revokeApiKey,
  setWebhookActive,
} from "./actions";

function CopyBox({ value, label }: { value: string; label: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Label>{label}</Label>
      <div className="flex gap-2">
        <Input
          readOnly
          value={value}
          className="font-mono text-xs"
          onFocus={(e) => e.target.select()}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11 shrink-0"
          aria-label="Copiar"
          onClick={() =>
            navigator.clipboard.writeText(value).then(
              () => toast.success("Copiado."),
              () => toast.error("Não foi possível copiar. Selecione e copie."),
            )
          }
        >
          <Copy />
        </Button>
      </div>
      <p className="text-sm font-medium text-muted-foreground">
        Guarde em local seguro. Por segurança, ela não aparece de novo.
      </p>
    </div>
  );
}

function CheckList<T extends string>({
  options,
  labels,
  selected,
  onChange,
}: {
  options: readonly T[];
  labels: Record<T, string>;
  selected: T[];
  onChange: (next: T[]) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      {options.map((option) => (
        <label
          key={option}
          className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-muted"
        >
          <Checkbox
            checked={selected.includes(option)}
            onCheckedChange={(checked) =>
              onChange(checked ? [...selected, option] : selected.filter((s) => s !== option))
            }
          />
          <span className="text-sm">
            {labels[option]} <code className="ml-1 text-xs text-muted-foreground">{option}</code>
          </span>
        </label>
      ))}
    </div>
  );
}

export function NewApiKeyButton() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiScope[]>(["pedidos.ler", "pedidos.criar"]);
  const [created, setCreated] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const close = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setCreated(null);
      setName("");
    }
  };

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <KeyRound />
        Nova chave
      </Button>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{created ? "Chave criada" : "Nova chave de API"}</DialogTitle>
            <DialogDescription>
              {created
                ? "Use no cabeçalho Authorization: Bearer <chave>."
                : "Escolha um nome que lembre onde ela será usada e o que pode acessar."}
            </DialogDescription>
          </DialogHeader>
          {created ? (
            <CopyBox value={created} label="Chave" />
          ) : (
            <form
              id="nova-chave"
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await createApiKey({ name, scopes });
                  if (r.ok) {
                    toast.success(r.message);
                    setCreated(r.data.key);
                  } else toast.error(r.error);
                });
              }}
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="chave-nome">Nome</Label>
                <Input
                  id="chave-nome"
                  value={name}
                  maxLength={60}
                  placeholder="Ex.: Loja virtual"
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>O que a chave pode fazer</Label>
                <CheckList
                  options={API_SCOPES}
                  labels={SCOPE_LABELS}
                  selected={scopes}
                  onChange={setScopes}
                />
              </div>
            </form>
          )}
          <DialogFooter>
            {created ? (
              <Button onClick={() => close(false)}>Já copiei</Button>
            ) : (
              <Button type="submit" form="nova-chave" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                Criar chave
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function RevokeKeyButton({ id, name }: { id: string; name: string }) {
  return (
    <ConfirmButton
      trigger={
        <Button variant="outline" size="sm" className="min-h-11">
          Revogar
        </Button>
      }
      title={`Revogar a chave "${name}"?`}
      description="Quem usa esta chave deixa de acessar a API na hora. Não dá para desfazer: para voltar, crie outra chave."
      confirmLabel="Revogar"
      action={() => revokeApiKey(id)}
    />
  );
}

export function NewWebhookButton() {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [events, setEvents] = useState<WebhookEvent[]>(["pedido.criado", "pedido.etapa"]);
  const [secret, setSecret] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const close = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setSecret(null);
      setUrl("");
      setDescription("");
    }
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Plus />
        Novo webhook
      </Button>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{secret ? "Webhook salvo" : "Novo webhook"}</DialogTitle>
            <DialogDescription>
              {secret
                ? "Use o segredo para conferir o cabeçalho X-GraphicX-Signature de cada aviso."
                : "O graphicX envia um POST em JSON para este endereço a cada evento escolhido."}
            </DialogDescription>
          </DialogHeader>
          {secret ? (
            <CopyBox value={secret} label="Segredo de assinatura" />
          ) : (
            <form
              id="novo-webhook"
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await createWebhook({ url, description, events });
                  if (r.ok) {
                    toast.success(r.message);
                    setSecret(r.data.secret);
                  } else toast.error(r.error);
                });
              }}
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="webhook-url">Endereço (https)</Label>
                <Input
                  id="webhook-url"
                  type="url"
                  inputMode="url"
                  value={url}
                  maxLength={500}
                  placeholder="https://minhaloja.com.br/webhooks/graphicx"
                  onChange={(e) => setUrl(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="webhook-desc">Descrição (opcional)</Label>
                <Input
                  id="webhook-desc"
                  value={description}
                  maxLength={120}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>Eventos</Label>
                <CheckList
                  options={WEBHOOK_EVENTS}
                  labels={EVENT_LABELS}
                  selected={events}
                  onChange={setEvents}
                />
              </div>
            </form>
          )}
          <DialogFooter>
            {secret ? (
              <Button onClick={() => close(false)}>Já copiei</Button>
            ) : (
              <Button type="submit" form="novo-webhook" disabled={pending}>
                {pending && <Loader2 className="animate-spin" />}
                Salvar webhook
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function WebhookActions({ id, active }: { id: string; active: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className="flex gap-2">
      <Button
        variant="outline"
        size="sm"
        className="min-h-11"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setWebhookActive(id, !active);
            if (r.ok) toast.success(r.message);
            else toast.error(r.error);
          })
        }
      >
        {active ? <Pause /> : <Play />}
        {active ? "Pausar" : "Ligar"}
      </Button>
      <ConfirmButton
        trigger={
          <Button variant="outline" size="sm" className="min-h-11" aria-label="Apagar webhook">
            <Trash2 />
          </Button>
        }
        title="Apagar este webhook?"
        description="Os avisos pendentes e o histórico de entregas dele também são apagados."
        confirmLabel="Apagar"
        action={() => deleteWebhook(id)}
      />
    </div>
  );
}

export function RetryDeliveryButton({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      className="min-h-11"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await retryDelivery(id);
          if (r.ok) toast.success(r.message);
          else toast.error(r.error);
        })
      }
    >
      <RotateCw />
      Reenviar
    </Button>
  );
}
