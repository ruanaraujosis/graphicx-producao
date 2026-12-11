"use client";

import { BellRing } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { askNotification, systemNotify, useCanAskNotification } from "@/lib/browser-notify";
import { createClient } from "@/lib/supabase/client";

type Row = { order_id: string; uploaded_by?: string | null; decision?: string };

/**
 * Tempo real das artes e propostas para a equipe: quando o cliente envia um arquivo,
 * responde a uma prova ou a uma proposta, avisa quem está logado (em qualquer tela) e atualiza o pedido ou a
 * fila de artes abertos, sem recarregar.
 */
export function ArtWatcher({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const path = useRef(pathname);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    path.current = pathname;
  }, [pathname]);

  useEffect(() => {
    const supabase = createClient();
    const refreshIfOpen = (orderId: string) => {
      const p = path.current;
      if (p === `/pedidos/${orderId}` || p.startsWith("/artes")) {
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => router.refresh(), 400);
      }
    };
    const announce = async (orderId: string, text: string) => {
      const { data } = await supabase
        .from("orders")
        .select("number, customer_name")
        .eq("id", orderId)
        .maybeSingle();
      const title = data ? `Pedido #${data.number} · ${data.customer_name}` : "Pedido";
      const url = `/pedidos/${orderId}`;
      toast.info(title, {
        description: text,
        duration: 15_000,
        action: { label: "Abrir", onClick: () => router.push(url) },
      });
      void systemNotify(title, text, url);
    };
    const filter = `organization_id=eq.${organizationId}`;
    const channel = supabase
      .channel(`artes-${organizationId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "art_files", filter },
        (e) => {
          const row = e.new as Row;
          refreshIfOpen(row.order_id);
          if (!row.uploaded_by)
            void announce(row.order_id, "O cliente enviou um arquivo pelo link.");
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "art_reviews", filter },
        (e) => {
          const row = e.new as Row;
          refreshIfOpen(row.order_id);
          void announce(
            row.order_id,
            row.decision === "aprovada"
              ? "O cliente aprovou a arte."
              : "O cliente pediu alteração na arte.",
          );
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "quote_responses", filter },
        (e) => {
          const row = e.new as Row;
          refreshIfOpen(row.order_id);
          void announce(
            row.order_id,
            row.decision === "aceita"
              ? "O cliente aceitou a proposta. O orçamento virou pedido."
              : "O cliente pediu ajuste na proposta.",
          );
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "art_versions", filter },
        (e) => {
          const row = (e.new ?? e.old) as Partial<Row>;
          if (row.order_id) refreshIfOpen(row.order_id);
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "orders", filter },
        (e) => {
          const row = e.new as { id?: string };
          if (row.id) refreshIfOpen(row.id);
        },
      )
      .subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [organizationId, router]);

  return null;
}

/** Botão para a equipe receber os avisos do computador (com o GraphicX aberto). */
export function EnableArtNotifications() {
  const show = useCanAskNotification();
  if (!show) return null;
  return (
    <Button
      variant="outline"
      className="min-h-11 md:min-h-9"
      onClick={async () => {
        const ok = await askNotification();
        if (ok) toast.success("Avisos ativados neste aparelho.");
      }}
    >
      <BellRing />
      Avisar quando o cliente responder
    </Button>
  );
}
