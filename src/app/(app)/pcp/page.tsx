import { MonitorPlay } from "lucide-react";
import { slaInputOf } from "@/lib/orders/sla";
import { loadSlaConfig } from "@/lib/orders/sla-config";
import { SlaConfigProvider } from "@/components/kit/sla-badge";
import Link from "next/link";
import { Suspense } from "react";
import { Button } from "@/components/ui/button";
import { ListSkeleton } from "@/components/kit/back-link";
import { LimitNotice, LoadError } from "@/components/kit/load-error";
import { PageHeader } from "@/components/kit/page-header";
import { requireOrg } from "@/lib/auth/dal";
import { addDays, todayIso } from "@/lib/orders/deadline";
import { BOARD_STATUSES } from "@/lib/orders/status";
import { createClient } from "@/lib/supabase/server";
import { Board, type BoardOrder } from "./board";

const BOARD_LIMIT = 500;

export const metadata = { title: "Produção" };

export default function PcpPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Produção"
        description="Quadro em tempo real, ordenado pela data limite de postagem."
        actions={
          <Button asChild variant="outline">
            <Link href="/painel/producao">
              <MonitorPlay />
              Painel touch (TV)
            </Link>
          </Button>
        }
      />
      <Suspense fallback={<ListSkeleton />}>
        <Quadro />
      </Suspense>
    </div>
  );
}

async function Quadro() {
  const { membership } = await requireOrg("pcp.ver");
  const supabase = await createClient();
  // Enviados/entregues só da última semana, para o quadro não crescer sem fim.
  const weekAgo = `${addDays(todayIso(), -7)}T00:00:00-03:00`;
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, number, status, channel, customer_name, due_date, ship_by_at, confirmed_at, finished_at, created_at, sla_due_at, sla_paused_seconds, sla_paused_since, assignee_id, needs_art, status_changed_at, order_items(description, quantity)",
    )
    .eq("organization_id", membership.organizationId)
    .eq("kind", "producao")
    .in("status", BOARD_STATUSES)
    .or(`status.not.in.(enviado,entregue),status_changed_at.gte.${weekAgo}`)
    .order("due_date", { ascending: true, nullsFirst: false })
    .order("number")
    .limit(BOARD_LIMIT);
  if (error) {
    console.error("[pcp] quadro indisponível", error.message);
    return <LoadError what="o quadro de produção" />;
  }

  const { data: members, error: membersError } = await supabase
    .from("organization_members")
    .select("user_id, profiles(full_name)")
    .eq("organization_id", membership.organizationId);
  if (membersError) console.error("[pcp] responsáveis indisponíveis", membersError.message);
  const names = new Map(
    (members ?? []).map((m) => [m.user_id, m.profiles?.full_name?.split(" ")[0] ?? "Alguém"]),
  );

  const orders: BoardOrder[] = (data ?? []).map((o) => ({
    id: o.id,
    number: o.number,
    status: o.status,
    channel: o.channel,
    customerName: o.customer_name,
    dueDate: o.due_date,
    needsArt: o.needs_art,
    sla: slaInputOf(o),
    assignee: o.assignee_id ? (names.get(o.assignee_id) ?? "Alguém") : null,
    items: o.order_items.map((i) => `${i.quantity.toLocaleString("pt-BR")}× ${i.description}`),
  }));

  const slaConfig = await loadSlaConfig(supabase, membership.organizationId);
  return (
    <SlaConfigProvider config={slaConfig}>
      {orders.length >= BOARD_LIMIT && <LimitNotice limit={BOARD_LIMIT} />}
      <Board
        organizationId={membership.organizationId}
        initialOrders={orders}
        permissions={membership.permissions}
        today={todayIso()}
      />{" "}
    </SlaConfigProvider>
  );
}
