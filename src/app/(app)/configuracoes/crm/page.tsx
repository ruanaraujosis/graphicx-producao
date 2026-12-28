import { Suspense } from "react";
import { BackLink, ListSkeleton } from "@/components/kit/back-link";
import { LoadError } from "@/components/kit/load-error";
import { PageHeader } from "@/components/kit/page-header";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { CrmRulesForm, TemplatesPanel } from "./crm-settings-form";
import { CRM_DEFAULTS } from "./schema";

export const metadata = { title: "CRM" };

export default function CrmConfigPage() {
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/configuracoes" label="Configurações" />
      <PageHeader
        title="CRM"
        description="Regras que sugerem follow-ups todo dia e os modelos de mensagem do WhatsApp."
      />
      <Suspense fallback={<ListSkeleton />}>
        <Content />
      </Suspense>
    </div>
  );
}

async function Content() {
  const { membership } = await requireOrg("crm.ver");
  const org = membership.organizationId;
  const canManage = can(membership.permissions, "crm.gerenciar");
  const supabase = await createClient();
  const [settingsRes, templatesRes] = await Promise.all([
    supabase.from("crm_settings").select("*").eq("organization_id", org).maybeSingle(),
    supabase
      .from("message_templates")
      .select("id, name, channel, body")
      .eq("organization_id", org)
      .order("name"),
  ]);
  if (settingsRes.error || templatesRes.error) return <LoadError what="as configurações do CRM" />;
  const s = settingsRes.data;

  return (
    <>
      <section className="rounded-2xl border bg-card p-4 shadow-sm md:p-5">
        <h2 className="font-semibold">Follow-ups automáticos</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Toda manhã o sistema sugere follow-ups para o responsável pela carteira do cliente; sem
          ele, para o vendedor do pedido; sem ninguém, para a fila da equipe.
        </p>
        <CrmRulesForm
          canManage={canManage}
          initial={{
            quote_expiring_enabled:
              s?.quote_expiring_enabled ?? CRM_DEFAULTS.quote_expiring_enabled,
            quote_expiring_days: s?.quote_expiring_days ?? CRM_DEFAULTS.quote_expiring_days,
            post_delivery_enabled: s?.post_delivery_enabled ?? CRM_DEFAULTS.post_delivery_enabled,
            post_delivery_days: s?.post_delivery_days ?? CRM_DEFAULTS.post_delivery_days,
            inactive_enabled: s?.inactive_enabled ?? CRM_DEFAULTS.inactive_enabled,
            inactive_days: s?.inactive_days ?? CRM_DEFAULTS.inactive_days,
            repurchase_enabled: s?.repurchase_enabled ?? CRM_DEFAULTS.repurchase_enabled,
            repurchase_days: s?.repurchase_days ?? CRM_DEFAULTS.repurchase_days,
          }}
        />
      </section>
      <section className="rounded-2xl border bg-card p-4 shadow-sm md:p-5">
        <h2 className="font-semibold">Modelos de mensagem</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Aparecem no botão do WhatsApp dos follow-ups. O sistema só abre o WhatsApp com o texto
          pronto; quem envia é você.
        </p>
        <TemplatesPanel templates={templatesRes.data ?? []} canManage={canManage} />
      </section>
    </>
  );
}
