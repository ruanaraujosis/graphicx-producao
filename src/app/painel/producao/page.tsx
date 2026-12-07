import { Suspense } from "react";
import { slaInputOf } from "@/lib/orders/sla";
import { loadSlaConfig } from "@/lib/orders/sla-config";
import { SlaConfigProvider } from "@/components/kit/sla-badge";
import { ART_BUCKET } from "@/lib/art/files";
import { requireOrg } from "@/lib/auth/dal";
import { addDays, todayIso } from "@/lib/orders/deadline";
import { formatMeasure } from "@/lib/orders/service-order";
import { createClient } from "@/lib/supabase/server";
import {
  PANEL_STATUSES,
  type PanelDone,
  type PanelOrder,
  type PanelStatus,
} from "@/lib/orders/production-panel";
import { ProductionPanel } from "./panel";

export const metadata = { title: "Painel de produção" };

/**
 * Painel touch da produção (TV ou tablet na fábrica): filas por etapa e botão
 * para concluir cada uma. Fica fora da moldura do sistema para ocupar a tela.
 */
export default function PainelProducaoPage() {
  return (
    <Suspense
      fallback={<p className="p-8 text-lg text-muted-foreground">Carregando a produção…</p>}
    >
      <Painel />
    </Suspense>
  );
}

async function Painel() {
  const { membership } = await requireOrg("pcp.ver");
  const org = membership.organizationId;
  const today = todayIso();
  const supabase = await createClient();

  const [ordersRes, eventsRes, membersRes] = await Promise.all([
    supabase
      .from("orders")
      .select(
        "id, number, status, channel, customer_name, due_date, ship_by_at, confirmed_at, finished_at, created_at, sla_due_at, sla_paused_seconds, sla_paused_since, needs_art, notes, status_changed_at, order_items(description, quantity, width_cm, height_cm, finishing, position)",
      )
      .eq("organization_id", org)
      .eq("kind", "producao")
      .in("status", [...PANEL_STATUSES, "novo"])
      .order("due_date", { ascending: true, nullsFirst: false })
      .order("number")
      .limit(300),
    supabase
      .from("order_events")
      .select(
        "order_id, from_status, to_status, actor_id, created_at, orders(number, customer_name)",
      )
      .eq("organization_id", org)
      .eq("type", "status")
      .in("to_status", ["acabamento", "expedicao"])
      .gte("created_at", `${today}T00:00:00-03:00`)
      .lt("created_at", `${addDays(today, 1)}T00:00:00-03:00`)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("organization_members")
      .select("user_id, profiles(full_name)")
      .eq("organization_id", org),
  ]);

  // "Novo" sem arte vai direto para a fila de impressão; com arte, ainda está no designer.
  const rows = (ordersRes.data ?? []).filter((o) => o.status !== "novo" || !o.needs_art);

  // Miniatura da arte aprovada de cada pedido.
  const ids = rows.map((o) => o.id);
  const thumbs = new Map<string, string>();
  if (ids.length) {
    const { data: versions } = await supabase
      .from("art_versions")
      .select("order_id, version, proof_path, proof_mime")
      .eq("organization_id", org)
      .eq("status", "aprovada")
      .in("order_id", ids)
      .order("version", { ascending: false });
    const latest = new Map<string, string>();
    for (const v of versions ?? [])
      if (v.proof_mime !== "application/pdf" && !latest.has(v.order_id))
        latest.set(v.order_id, v.proof_path);
    if (latest.size) {
      const { data: signed } = await supabase.storage
        .from(ART_BUCKET)
        .createSignedUrls([...latest.values()], 60 * 60 * 4);
      const byPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
      for (const [orderId, path] of latest) {
        const url = byPath.get(path);
        if (url) thumbs.set(orderId, url);
      }
    }
  }

  const names = new Map(
    (membersRes.data ?? []).map((m) => [
      m.user_id,
      m.profiles?.full_name?.split(" ")[0] ?? "Alguém",
    ]),
  );

  const orders: PanelOrder[] = rows.map((o) => ({
    id: o.id,
    number: o.number,
    status: (o.status === "novo" ? "aprovado" : o.status) as PanelStatus,
    realStatus: o.status,
    channel: o.channel,
    customerName: o.customer_name,
    dueDate: (o.ship_by_at ?? o.due_date)?.slice(0, 10) ?? null,
    notes: o.notes,
    since: o.status_changed_at,
    thumb: thumbs.get(o.id) ?? null,
    sla: slaInputOf(o),
    items: [...o.order_items]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({
        description: i.description,
        quantity: i.quantity,
        measure: formatMeasure(i.width_cm, i.height_cm),
        finishing: i.finishing,
      })),
  }));

  const done: PanelDone[] = (eventsRes.data ?? []).map((e) => ({
    orderId: e.order_id,
    number: e.orders?.number ?? 0,
    customerName: e.orders?.customer_name ?? "",
    step: e.to_status === "acabamento" ? "Impressão" : "Acabamento",
    by: e.actor_id ? (names.get(e.actor_id) ?? "Alguém") : "Sistema",
    at: e.created_at,
  }));

  const slaConfig = await loadSlaConfig(supabase, org);
  return (
    <SlaConfigProvider config={slaConfig}>
      <ProductionPanel
        organizationId={org}
        orders={orders}
        done={done}
        permissions={membership.permissions}
        today={today}
        organizationName={membership.name}
      />{" "}
    </SlaConfigProvider>
  );
}
