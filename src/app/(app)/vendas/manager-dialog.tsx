"use client";

import { KeyRound, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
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
import { authorizeDiscount } from "./actions";

/** Liberação de desconto dada por um gerente (uso único, 5 minutos). */
export type DiscountAuthorization = { id: string; percent: number; managerName: string };

/** O gerente digita o próprio usuário e senha no aparelho do vendedor. */
export function ManagerDialog({
  open,
  onOpenChange,
  percent,
  onAuthorized,
  subject = "esta venda",
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  percent: number;
  onAuthorized: (a: DiscountAuthorization) => void;
  /** "esta venda", "este pedido", "este orçamento". */
  subject?: string;
}) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const close = (next: boolean) => {
    // Enquanto confere a senha, não fecha (a liberação chegaria depois, sem ninguém esperar).
    if (!next && pending) return;
    if (!next) {
      setPassword("");
      setCode("");
      setNeedsCode(false);
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    // O diálogo fica num portal, mas o evento do React sobe até o formulário de fora.
    event.stopPropagation();
    start(async () => {
      const r = await authorizeDiscount({ identifier, password, code, percent });
      if (r.ok) {
        setPassword("");
        setCode("");
        setNeedsCode(false);
        setError(null);
        onAuthorized({ id: r.authorizationId, percent, managerName: r.managerName });
      } else {
        setError(r.error);
        if (r.needsCode) setNeedsCode(true);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Liberação do gerente</DialogTitle>
            <DialogDescription>
              Desconto de {percent.toLocaleString("pt-BR")}%. O gerente digita o próprio usuário e
              senha; vale só para {subject}, por 5 minutos. A sessão de quem está lançando não muda.
            </DialogDescription>
          </DialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex flex-col gap-2">
            <Label htmlFor="mgr-identifier">E-mail ou usuário do gerente</Label>
            <Input
              id="mgr-identifier"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="min-h-11"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="mgr-password">Senha do gerente</Label>
            <Input
              id="mgr-password"
              type="password"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-11"
            />
          </div>
          {needsCode && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="mgr-code">Código do app autenticador do gerente</Label>
              <Input
                id="mgr-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="min-h-11 text-center tracking-widest"
              />
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => close(false)}
              disabled={pending}
            >
              Cancelar
            </Button>
            <Button type="submit" className="min-h-11" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" /> : <KeyRound />}
              Liberar desconto
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
