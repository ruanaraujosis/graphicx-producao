import { Suspense } from "react";
import { BackLink, ListSkeleton } from "@/components/kit/back-link";
import { PageHeader } from "@/components/kit/page-header";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { slaConfigFrom } from "@/lib/orders/sla";
import { createClient } from "@/lib/supabase/server";
import { SlaSettingsForm } from "./settings-form";

export const metadata = { title: "SLA da OS" };

export default function SlaConfigPage() {
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/configuracoes" label="Configurações" />
      <PageHeader
        title="SLA da OS"
        description="Como o prazo das ordens de serviço é contado: horas corridas ou só no expediente, feriados e quando o selo muda de cor."
      />
      <Suspense fallback={<ListSkeleton />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  const { membership } = await requireOrg("configuracoes.ver");
  const supabase = await createClient();
  const [settings, holidays] = await Promise.all([
    supabase
      .from("sla_settings")
      .select("hours_mode, schedule, warning_pct, critical_pct")
      .eq("organization_id", membership.organizationId)
      .maybeSingle(),
    supabase
      .from("sla_holidays")
      .select("id, day, name")
      .eq("organization_id", membership.organizationId)
      .order("day"),
  ]);
  const list = holidays.data ?? [];
  const config = slaConfigFrom(
    settings.data,
    list.map((h) => h.day),
  );

  return (
    <SlaSettingsForm
      canManage={can(membership.permissions, "configuracoes.gerenciar")}
      initial={{
        hours_mode: config.mode,
        schedule: config.schedule,
        warning_pct: config.warningPct,
        critical_pct: config.criticalPct,
      }}
      holidays={list}
    />
  );
}
