import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BackLink, ListSkeleton } from "@/components/kit/back-link";
import { ChannelBadge } from "@/components/kit/channel-badge";
import { Pill } from "@/components/kit/data-list";
import { PageHeader } from "@/components/kit/page-header";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { formatDocument, formatPhone } from "@/lib/documents";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { CustomerFormDialog, type CustomerRow } from "../customer-form";
import {
  CONSENT_CHANNEL_LABELS,
  CONSENT_CHANNELS,
  CONSENT_SOURCE_LABELS,
  type ConsentChannel,
} from "../crm-schema";
import { loadTeamOptions } from "../team";
import {
  ConsentDialog,
  ContactDialog,
  DeleteContactButton,
  ReferralEditor,
  type ContactRow,
} from "./crm-panels";

export const metadata = { title: "Cliente" };

export default function ClientePage({ params }: PageProps<"/cadastros/clientes/[id]">) {
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/cadastros/clientes" label="Clientes" />
      <Suspense fallback={<ListSkeleton />}>
        <Cliente params={params} />
      </Suspense>
    </div>
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function Cliente({ params }: { params: PageProps<"/cadastros/clientes/[id]">["params"] }) {
  const { membership } = await requireOrg(["cadastros.ver", "pedidos.ver", "crm.ver"]);
  const { id } = await params;
  if (!UUID_RE.test(id)) notFound();
  const org = membership.organizationId;
  const canManage = can(membership.permissions, [
    "cadastros.gerenciar",
    "pedidos.gerenciar",
    "crm.gerenciar",
  ]);

  const supabase = await createClient();
  const { data: customer, error } = await supabase
    .from("customers")
    .select(
      "id, person_type, name, legal_name, document, email, phone, whatsapp, origin, cep, street, number, complement, district, city, state, notes, active, anonymized_at, tags, owner_id, referred_by_customer_id",
    )
    .eq("id", id)
    .eq("organization_id", org)
    .maybeSingle();
  if (error) throw new Error(`Falha ao ler o cliente: ${error.message}`);
  if (!customer) notFound();

  const [team, contactsRes, statusRes, historyRes, referrerRes, referredRes] = await Promise.all([
    loadTeamOptions(org),
    supabase
      .from("customer_contacts")
      .select("id, name, role, email, phone, whatsapp, is_primary, notes")
      .eq("customer_id", id)
      .eq("organization_id", org)
      .order("is_primary", { ascending: false })
      .order("name"),
    supabase
      .from("customer_consent_status")
      .select("channel, granted, source, recorded_at")
      .eq("customer_id", id)
      .eq("organization_id", org),
    supabase
      .from("customer_consents")
      .select("id, channel, granted, source, contact_id, recorded_by, recorded_at")
      .eq("customer_id", id)
      .eq("organization_id", org)
      .order("recorded_at", { ascending: false })
      .limit(20),
    customer.referred_by_customer_id
      ? supabase
          .from("customers")
          .select("id, name")
          .eq("id", customer.referred_by_customer_id)
          .eq("organization_id", org)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("customers")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", org)
      .eq("referred_by_customer_id", id),
  ]);
  for (const res of [contactsRes, statusRes, historyRes, referrerRes, referredRes]) {
    if (res.error) throw new Error(`Falha ao carregar o cliente: ${res.error.message}`);
  }

  const contacts = (contactsRes.data ?? []) as ContactRow[];
  const people = new Map(team.map((t) => [t.value, t.label]));
  const contactNames = new Map(contacts.map((c) => [c.id, c.name]));
  const status = new Map((statusRes.data ?? []).map((s) => [s.channel as ConsentChannel, s]));
  const anonymized = Boolean(customer.anonymized_at);
  const editable = canManage && !anonymized;
  const ownerName = customer.owner_id
    ? (people.get(customer.owner_id) ?? "Pessoa fora da equipe")
    : null;
  const referrer = referrerRes.data;

  return (
    <>
      <PageHeader
        title={customer.name}
        description={
          [
            customer.person_type === "pj" ? "Pessoa jurídica" : "Pessoa física",
            formatDocument(customer.document),
            customer.city ? `${customer.city}/${customer.state ?? ""}` : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined
        }
        actions={
          editable ? (
            <CustomerFormDialog
              customer={customer as CustomerRow}
              owners={
                can(membership.permissions, ["crm.gerenciar", "cadastros.gerenciar"])
                  ? team
                  : undefined
              }
            />
          ) : undefined
        }
      />

      <div className="flex flex-wrap gap-2">
        <ChannelBadge channel={customer.origin} />
        {anonymized ? (
          <Pill>Anonimizado</Pill>
        ) : (
          !customer.active && <Pill tone="warning">Inativo</Pill>
        )}
        {customer.tags.map((t) => (
          <Pill key={t}>{t}</Pill>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Relacionamento">
          <dl className="grid gap-3 text-sm">
            <Item label="Responsável pela carteira">{ownerName ?? "Sem responsável"}</Item>
            <Item label="WhatsApp e telefone">
              {[formatPhone(customer.whatsapp), formatPhone(customer.phone)]
                .filter(Boolean)
                .join(" · ") || "—"}
            </Item>
            <Item label="E-mail">{customer.email ?? "—"}</Item>
            <Item
              label="Indicado por"
              action={
                editable ? <ReferralEditor customerId={id} current={referrer ?? null} /> : undefined
              }
            >
              {referrer ? (
                <Link
                  href={`/cadastros/clientes/${referrer.id}`}
                  className="underline-offset-4 hover:underline"
                >
                  {referrer.name}
                </Link>
              ) : (
                "—"
              )}
            </Item>
            <Item label="Clientes que indicou">{String(referredRes.count ?? 0)}</Item>
          </dl>
        </Section>

        <Section
          title="Comunicação (ofertas)"
          description="O que o cliente aceitou receber. Avisos do próprio pedido, como arte pronta ou entrega, não dependem disso."
        >
          <ul className="divide-y rounded-xl border">
            {CONSENT_CHANNELS.map((channel) => {
              const s = status.get(channel);
              return (
                <li key={channel} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="font-medium">{CONSENT_CHANNEL_LABELS[channel]}</p>
                    <p className="text-xs text-muted-foreground">
                      {s?.recorded_at
                        ? `${CONSENT_SOURCE_LABELS[s.source as keyof typeof CONSENT_SOURCE_LABELS] ?? ""} · ${formatDateTime(s.recorded_at)}`
                        : "Sem registro"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {s ? (
                      s.granted ? (
                        <Pill tone="success">Aceita</Pill>
                      ) : (
                        <Pill tone="warning">Não aceita</Pill>
                      )
                    ) : (
                      <Pill>Não perguntado</Pill>
                    )}
                    {editable && (
                      <ConsentDialog customerId={id} channel={channel} contacts={contacts} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {(historyRes.data ?? []).length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer py-2 text-muted-foreground">
                Histórico de registros
              </summary>
              <ul className="mt-2 flex flex-col gap-2">
                {(historyRes.data ?? []).map((h) => (
                  <li key={h.id} className="text-xs text-muted-foreground">
                    {formatDateTime(h.recorded_at)} ·{" "}
                    {CONSENT_CHANNEL_LABELS[h.channel as ConsentChannel]}:{" "}
                    {h.granted ? "aceitou" : "recusou"} (
                    {CONSENT_SOURCE_LABELS[h.source as keyof typeof CONSENT_SOURCE_LABELS]})
                    {h.contact_id && contactNames.get(h.contact_id)
                      ? ` · por ${contactNames.get(h.contact_id)}`
                      : ""}
                    {h.recorded_by && people.get(h.recorded_by)
                      ? ` · gravado por ${people.get(h.recorded_by)}`
                      : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Section>
      </div>

      <Section
        title="Contatos"
        description="Pessoas que falam pelo cliente: compras, financeiro, marketing."
        actions={editable ? <ContactDialog customerId={id} /> : undefined}
      >
        {contacts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum contato além do cadastro.</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {contacts.map((c) => (
              <li key={c.id} className="flex items-start justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {c.name}
                    {c.is_primary && <Pill tone="success">Principal</Pill>}
                    {c.role && <Pill>{c.role}</Pill>}
                  </p>
                  <p className="truncate text-sm text-muted-foreground">
                    {[formatPhone(c.whatsapp), formatPhone(c.phone), c.email]
                      .filter(Boolean)
                      .join(" · ") || "Sem telefone nem e-mail"}
                  </p>
                  {c.notes && <p className="mt-1 text-xs text-muted-foreground">{c.notes}</p>}
                </div>
                {editable && (
                  <div className="flex shrink-0 gap-1">
                    <ContactDialog customerId={id} contact={c} />
                    <DeleteContactButton customerId={id} contact={c} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}

function Section({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border bg-card p-4 shadow-sm md:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function Item({
  label,
  action,
  children,
}: {
  label: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="break-words">{children}</dd>
      </div>
      {action}
    </div>
  );
}
