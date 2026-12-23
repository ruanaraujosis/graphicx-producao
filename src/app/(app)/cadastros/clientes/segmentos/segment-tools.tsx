"use client";

import { Download, Loader2, Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CONSENT_CHANNEL_LABELS, CONSENT_CHANNELS, EXPORT_LIMIT } from "@/lib/crm/segments";
import { deleteSegment, saveSegment } from "./actions";

const SELECT = "min-h-11 w-full rounded-lg border bg-background px-3 text-sm md:min-h-9";

/** Salva os filtros da tela como um segmento novo ou atualiza o segmento aberto. */
export function SaveSegmentButton({
  query,
  current,
}: {
  query: string;
  current?: { id: string; name: string };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(current?.name ?? "");
  const [pending, startTransition] = useTransition();

  const submit = (id: string | null) =>
    startTransition(async () => {
      const result = await saveSegment(id, name, query);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message);
      setOpen(false);
      const qs = new URLSearchParams(query);
      if (result.id) qs.set("segmento", result.id);
      router.replace(`/cadastros/clientes/segmentos?${qs}`);
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="min-h-11 md:min-h-9">
          <Save />
          Salvar segmento
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit(null);
          }}
        >
          <DialogHeader>
            <DialogTitle>Salvar segmento</DialogTitle>
            <DialogDescription>
              Guarda os filtros atuais para abrir a lista de novo depois. Os clientes mudam sozinhos
              conforme as compras.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor="segment-name">Nome</Label>
            <Input
              id="segment-name"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: VIPs sem comprar há 90 dias"
              className="min-h-11"
            />
          </div>
          <DialogFooter className="gap-2">
            {current && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={pending}
                onClick={() => submit(current.id)}
              >
                Atualizar “{current.name}”
              </Button>
            )}
            <Button type="submit" className="min-h-11" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <Save />}
              {current ? "Salvar como novo" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteSegmentButton({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  return (
    <ConfirmButton
      trigger={
        <Button
          variant="ghost"
          size="icon"
          className="size-11 md:size-8"
          aria-label={`Apagar o segmento ${name}`}
        >
          <Trash2 />
        </Button>
      }
      title={`Apagar o segmento ${name}?`}
      description="Só os filtros salvos são apagados. Os clientes não mudam."
      confirmLabel="Apagar"
      action={async () => {
        const result = await deleteSegment(id);
        if (result.ok) router.replace("/cadastros/clientes/segmentos");
        return result;
      }}
    />
  );
}

/**
 * Exportação: formulário POST para a rota (o navegador baixa o arquivo e a página fica).
 * Por padrão só quem aceitou ofertas no canal escolhido.
 */
export function ExportForm({ query, segmentId }: { query: string; segmentId?: string }) {
  const [onlyConsented, setOnlyConsented] = useState(true);
  return (
    <form
      method="post"
      action="/cadastros/clientes/segmentos/exportar"
      className="flex flex-col gap-3 rounded-xl border p-4"
    >
      <input type="hidden" name="filtros" value={query} />
      {segmentId && <input type="hidden" name="segmento" value={segmentId} />}
      <div>
        <h2 className="font-heading font-semibold">Exportar lista</h2>
        <p className="text-sm text-muted-foreground">
          Até {EXPORT_LIMIT.toLocaleString("pt-BR")} clientes, só com o contato do canal escolhido e
          sem quem não tem esse contato. Cada exportação fica registrada na auditoria.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="export-channel">Canal da campanha</Label>
          <select id="export-channel" name="canal" defaultValue="whatsapp" className={SELECT}>
            {CONSENT_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CONSENT_CHANNEL_LABELS[c]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="export-format">Formato</Label>
          <select id="export-format" name="formato" defaultValue="csv" className={SELECT}>
            <option value="csv">CSV</option>
            <option value="xlsx">Excel</option>
          </select>
        </div>
      </div>
      <label className="flex min-h-11 items-start gap-2 text-sm">
        <Checkbox
          checked={onlyConsented}
          onCheckedChange={(v) => setOnlyConsented(v === true)}
          className="mt-0.5"
        />
        <span>
          Só quem aceitou ofertas nesse canal
          {!onlyConsented && (
            <span className="mt-1 block rounded-lg bg-warning-soft p-2 text-xs text-warning">
              Entra também quem nunca respondeu. Use só para avisos de pedidos ou contato que o
              cliente pediu, não para ofertas. Quem recusou nunca sai na lista.
            </span>
          )}
        </span>
      </label>
      {onlyConsented && <input type="hidden" name="so_aceitou" value="1" />}
      <Button type="submit" className="min-h-11 self-start md:min-h-9">
        <Download />
        Exportar
      </Button>
    </form>
  );
}
