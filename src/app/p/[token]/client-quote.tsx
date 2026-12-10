"use client";

import { CheckCircle2, Loader2, PenLine, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { respondQuote } from "./actions";

/** Aceitar ou pedir ajuste. O nome fica registrado como comprovante. */
export function QuoteResponse({
  token,
  defaultName,
  total,
}: {
  token: string;
  defaultName: string;
  total: string;
}) {
  const router = useRouter();
  const ids = useId();
  const [name, setName] = useState(defaultName);
  const [comment, setComment] = useState("");
  const [mode, setMode] = useState<"view" | "ajuste">("view");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, start] = useTransition();

  function send(decision: "aceita" | "ajuste") {
    start(async () => {
      const r = await respondQuote(token, {
        decision,
        name,
        comment: comment.trim() || undefined,
      });
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      setConfirmOpen(false);
      setMode("view");
      setComment("");
      toast.success(r.message);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {mode === "ajuste" ? (
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-sm">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-c`}>O que precisa ajustar?</Label>
            <Textarea
              id={`${ids}-c`}
              rows={4}
              maxLength={2000}
              autoFocus
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Ex.: quantidade de 500 em vez de 1.000; prazo para sexta."
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-n2`}>Seu nome</Label>
            <Input
              id={`${ids}-n2`}
              value={name}
              maxLength={120}
              autoComplete="name"
              onChange={(e) => setName(e.target.value)}
              className="min-h-11"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" className="min-h-11" onClick={() => setMode("view")}>
              Voltar
            </Button>
            <Button
              className="min-h-11"
              disabled={pending || comment.trim().length < 3 || name.trim().length < 2}
              onClick={() => send("ajuste")}
            >
              {pending ? <Loader2 className="animate-spin" /> : <Send />}
              Enviar pedido de ajuste
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button className="min-h-12 text-base" onClick={() => setConfirmOpen(true)}>
            <CheckCircle2 />
            Aceitar proposta
          </Button>
          <Button
            variant="outline"
            className="min-h-12 text-base"
            onClick={() => setMode("ajuste")}
          >
            <PenLine />
            Pedir ajuste
          </Button>
        </div>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Aceitar a proposta?</DialogTitle>
            <DialogDescription>
              Total de {total}. Ao aceitar, a gráfica recebe o aviso e o orçamento vira pedido.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${ids}-n`}>Seu nome</Label>
            <Input
              id={`${ids}-n`}
              value={name}
              maxLength={120}
              autoComplete="name"
              onChange={(e) => setName(e.target.value)}
              className="min-h-11"
            />
            <p className="text-xs text-muted-foreground">
              Registramos seu nome, a data, a hora e a versão aceita como comprovante.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              Voltar
            </Button>
            <Button disabled={pending || name.trim().length < 2} onClick={() => send("aceita")}>
              {pending ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
              Confirmar aceite
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
