import { Filter, X } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink, ListSkeleton } from "@/components/kit/back-link";
import { DataList, Pill } from "@/components/kit/data-list";
import { LoadError } from "@/components/kit/load-error";
import { PageHeader } from "@/components/kit/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { CHANNEL_LABELS, type SalesChannel } from "@/lib/catalog/pricing";
import {
  CONSENT_CHANNEL_LABELS,
  CONSENT_CHANNELS,
  CONSENT_STATUS_LABELS,
  CONSENT_STATUSES,
  filtersFromParams,
  filtersToQuery,
  ORIGINS,
  segmentFiltersSchema,
  type SegmentFilters,
} from "@/lib/crm/segments";
import { RFV_FILTERS, rfvFilterName } from "@/lib/crm/rfv";
import { formatCurrency, formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { loadTeamOptions, type TeamOption } from "../team";
import { DeleteSegmentButton, ExportForm, SaveSegmentButton } from "./segment-tools";

export const metadata = { title: "Segmentos de clientes" };

const PREVIEW = 50;
const SELECT = "min-h-11 w-full rounded-lg border bg-background px-3 text-sm md:min-h-9";

type Params = PageProps<"/cadastros/clientes/segmentos">["searchParams"];

export default function SegmentosPage({
  searchParams,
}: PageProps<"/cadastros/clientes/segmentos">) {
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/cadastros/clientes" label="Clientes" />
      <PageHeader
        title="Segmentos de clientes"
        description="Filtre a carteira para campanhas e follow-ups. A lista se atualiza sozinha com as compras."
      />
      <Suspense fallback={<ListSkeleton />}>
        <Segmentos searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Segmentos({ searchParams }: { searchParams: Params }) {
  const { membership } = await requireOrg("crm.ver");
  const org = membership.organizationId;
  const canManage = can(membership.permissions, "crm.gerenciar");
  const canMoney = can(membership.permissions, "financeiro.ver");
  const params = await searchParams;
  const parsed = filtersFromParams(params);
  const filters = parsed.ok ? parsed.filters : {};
  const query = filtersToQuery(filters);
  const segmentParam = typeof params.segmento === "string" ? params.segmento : undefined;

  const supabase = await createClient();
  const [segmentsRes, team] = await Promise.all([
    supabase
      .from("customer_segments")
      .select("id, name, filters")
      .eq("organization_id", org)
      .order("name"),
    loadTeamOptions(org),
  ]);
  const segments = (segmentsRes.data ?? []).flatMap((s) => {
    const f = segmentFiltersSchema.safeParse(s.filters);
    return f.success ? [{ id: s.id, name: s.name, query: filtersToQuery(f.data) }] : [];
  });
  const current = segments.find((s) => s.id === segmentParam);

  return (
    <>
      {segmentsRes.error ? (
        <LoadError what="os segmentos salvos" />
      ) : (
        segments.length > 0 && (
          <section aria-label="Segmentos salvos" className="flex flex-wrap items-center gap-2">
            {segments.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-1">
                <Link
                  href={`/cadastros/clientes/segmentos?${s.query}${s.query ? "&" : ""}segmento=${s.id}`}
                  aria-current={s.id === current?.id ? "page" : undefined}
                  className="inline-flex min-h-11 items-center rounded-full border px-3 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:border-primary aria-[current=page]:bg-primary/10 md:min-h-8"
                >
                  {s.name}
                </Link>
                {canManage && <DeleteSegmentButton id={s.id} name={s.name} />}
              </span>
            ))}
          </section>
        )
      )}

      <FiltersForm filters={filters} team={team} canMoney={canMoney} segmentId={current?.id} />
      {!parsed.ok && (
        <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
          {parsed.error}
        </p>
      )}

      {parsed.ok && (
        <Preview
          org={org}
          filters={filters}
          team={team}
          canMoney={canMoney}
          actions={
            canManage ? (
              <SaveSegmentButton
                key={current?.id ?? "novo"}
                query={query}
                current={current && { id: current.id, name: current.name }}
              />
            ) : undefined
          }
          exportForm={
            canManage ? (
              <ExportForm
                query={query}
                segmentId={current?.query === query ? current.id : undefined}
              />
            ) : undefined
          }
        />
      )}
    </>
  );
}

function FiltersForm({
  filters,
  team,
  canMoney,
  segmentId,
}: {
  filters: SegmentFilters;
  team: TeamOption[];
  canMoney: boolean;
  segmentId?: string;
}) {
  return (
    <form method="get" className="flex flex-col gap-4 rounded-xl border bg-card p-4">
      {segmentId && <input type="hidden" name="segmento" value={segmentId} />}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="f-dias" label="Sem comprar há pelo menos (dias)">
          <Input
            id="f-dias"
            name="dias"
            inputMode="numeric"
            defaultValue={filters.inactive_days_min ?? ""}
            className="min-h-11 md:min-h-9"
          />
        </Field>
        <Field id="f-de" label="1ª compra a partir de">
          <Input
            id="f-de"
            name="de"
            type="date"
            defaultValue={filters.first_purchase_from ?? ""}
            className="min-h-11 md:min-h-9"
          />
        </Field>
        <Field id="f-ate" label="1ª compra até">
          <Input
            id="f-ate"
            name="ate"
            type="date"
            defaultValue={filters.first_purchase_to ?? ""}
            className="min-h-11 md:min-h-9"
          />
        </Field>
        <Field id="f-etiquetas" label="Etiquetas (qualquer uma)">
          <Input
            id="f-etiquetas"
            name="etiquetas"
            placeholder="vip, atacado"
            defaultValue={filters.tags?.join(", ") ?? ""}
            className="min-h-11 md:min-h-9"
          />
        </Field>
        {canMoney && (
          <>
            <Field id="f-min" label="Total comprado a partir de (R$)">
              <Input
                id="f-min"
                name="min"
                inputMode="decimal"
                defaultValue={
                  filters.total_min?.toLocaleString("pt-BR", { useGrouping: false }) ?? ""
                }
                className="min-h-11 md:min-h-9"
              />
            </Field>
            <Field id="f-max" label="Total comprado até (R$)">
              <Input
                id="f-max"
                name="max"
                inputMode="decimal"
                defaultValue={
                  filters.total_max?.toLocaleString("pt-BR", { useGrouping: false }) ?? ""
                }
                className="min-h-11 md:min-h-9"
              />
            </Field>
          </>
        )}
        <Field id="f-resp" label="Responsável pela carteira">
          <select id="f-resp" name="resp" defaultValue={filters.owner ?? ""} className={SELECT}>
            <option value="">Qualquer</option>
            <option value="nenhum">Sem responsável</option>
            {team.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <Field id="f-cidade" label="Cidade">
          <Input
            id="f-cidade"
            name="cidade"
            defaultValue={filters.city ?? ""}
            className="min-h-11 md:min-h-9"
          />
        </Field>
        <Field id="f-origem" label="Origem">
          <select
            id="f-origem"
            name="origem"
            defaultValue={filters.origin ?? ""}
            className={SELECT}
          >
            <option value="">Qualquer</option>
            {ORIGINS.map((o) => (
              <option key={o} value={o}>
                {originLabel(o)}
              </option>
            ))}
          </select>
        </Field>
        <Field id="f-canal" label="Consentimento: canal">
          <select
            id="f-canal"
            name="canal"
            defaultValue={filters.consent_channel ?? ""}
            className={SELECT}
          >
            <option value="">Qualquer</option>
            {CONSENT_CHANNELS.map((c) => (
              <option key={c} value={c}>
                {CONSENT_CHANNEL_LABELS[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="f-consent" label="Consentimento: situação">
          <select
            id="f-consent"
            name="consent"
            defaultValue={filters.consent_status ?? ""}
            className={SELECT}
          >
            <option value="">Qualquer</option>
            {CONSENT_STATUSES.map((c) => (
              <option key={c} value={c}>
                {CONSENT_STATUS_LABELS[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="f-rfv" label="Classificação RFV">
          <select id="f-rfv" name="rfv" defaultValue={filters.rfv_label ?? ""} className={SELECT}>
            <option value="">Qualquer</option>
            {RFV_FILTERS.map((r) => (
              <option key={r} value={r}>
                {rfvFilterName(r)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="inativos"
          value="1"
          defaultChecked={filters.include_inactive ?? false}
          className="size-4 accent-primary"
        />
        Incluir clientes com cadastro inativo
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11 md:min-h-9">
          <Filter />
          Filtrar
        </Button>
        <Button variant="ghost" asChild className="min-h-11 md:min-h-9">
          <Link href="/cadastros/clientes/segmentos">
            <X />
            Limpar
          </Link>
        </Button>
      </div>
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

async function Preview({
  org,
  filters,
  team,
  canMoney,
  actions,
  exportForm,
}: {
  org: string;
  filters: SegmentFilters;
  team: TeamOption[];
  canMoney: boolean;
  actions?: React.ReactNode;
  exportForm?: React.ReactNode;
}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("segment_preview", {
    p_org: org,
    p_filters: filters,
    p_limit: PREVIEW,
  });
  if (error) return <LoadError what="os clientes do segmento" />;
  const rows = data ?? [];
  const total = rows[0]?.total_count ?? 0;
  const names = new Map(team.map((t) => [t.value, t.label]));

  return (
    <section aria-label="Clientes do segmento" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          <strong className="font-heading text-lg">{total.toLocaleString("pt-BR")}</strong>{" "}
          {total === 1 ? "cliente" : "clientes"}
          {total > rows.length && (
            <span className="text-muted-foreground"> · mostrando os {rows.length} primeiros</span>
          )}
        </p>
        {actions}
      </div>
      <DataList
        rows={rows}
        rowKey={(r) => r.customer_id}
        empty="Nenhum cliente com esses filtros."
        card={{
          title: (r) => <CustomerLink id={r.customer_id} name={r.name} />,
          subtitle: (r) => purchaseText(r.orders_count, r.last_purchase_at),
          extra: (r) => (
            <>
              {r.city && <Pill>{`${r.city}/${r.state ?? ""}`}</Pill>}
              {r.tags.map((t) => (
                <Pill key={t}>{t}</Pill>
              ))}
              {canMoney && r.total_bought !== null && (
                <Pill tone="info">{formatCurrency(r.total_bought)}</Pill>
              )}
              <ConsentPills row={r} />
            </>
          ),
        }}
        columns={[
          {
            header: "Cliente",
            cell: (r) => (
              <div className="min-w-0">
                <p className="truncate font-medium">
                  <CustomerLink id={r.customer_id} name={r.name} />
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[r.tags.join(", "), r.owner_id ? names.get(r.owner_id) : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            ),
          },
          { header: "Cidade", cell: (r) => (r.city ? `${r.city}/${r.state ?? ""}` : "—") },
          { header: "Compras", cell: (r) => purchaseText(r.orders_count, r.last_purchase_at) },
          ...(canMoney
            ? [
                {
                  header: "Total comprado",
                  cell: (r: (typeof rows)[number]) =>
                    r.total_bought === null ? "—" : formatCurrency(r.total_bought),
                },
              ]
            : []),
          { header: "Ofertas", cell: (r) => <ConsentPills row={r} /> },
        ]}
      />
      {exportForm}
    </section>
  );
}

function purchaseText(count: number, last: string | null) {
  if (!count || !last) return "Sem compras";
  return `${count} ${count === 1 ? "compra" : "compras"} · última em ${formatDate(last)}`;
}

function ConsentPills({
  row,
}: {
  row: {
    consent_whatsapp: boolean | null;
    consent_email: boolean | null;
    consent_sms: boolean | null;
  };
}) {
  const items = [
    ["WhatsApp", row.consent_whatsapp],
    ["E-mail", row.consent_email],
    ["SMS", row.consent_sms],
  ] as const;
  const known = items.filter(([, v]) => v !== null);
  if (!known.length) return <span className="text-xs text-muted-foreground">Sem registro</span>;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {known.map(([label, v]) => (
        <Pill key={label} tone={v ? "success" : "warning"}>
          {`${label}: ${v ? "aceita" : "recusa"}`}
        </Pill>
      ))}
    </span>
  );
}

function CustomerLink({ id, name }: { id: string; name: string }) {
  return (
    <Link
      href={`/cadastros/clientes/${id}`}
      className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {name}
    </Link>
  );
}

function originLabel(origin: string) {
  return CHANNEL_LABELS[origin as SalesChannel] ?? origin;
}
