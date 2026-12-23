import { FolderOpen, Users } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { BackLink, ListSkeleton } from "@/components/kit/back-link";
import { ChannelBadge } from "@/components/kit/channel-badge";
import { DataList, Pagination, Pill } from "@/components/kit/data-list";
import { ListSearch } from "@/components/kit/list-search";
import { PageHeader } from "@/components/kit/page-header";
import { Button } from "@/components/ui/button";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { formatDocument, formatPhone } from "@/lib/documents";
import { ilikeTerm, parseListParams } from "@/lib/list-params";
import { createClient } from "@/lib/supabase/server";
import { CustomerFormDialog, type CustomerRow } from "./customer-form";
import { CustomerPrivacyActions } from "./customer-privacy";
import { loadTeamOptions } from "./team";

export const metadata = { title: "Clientes" };

type Params = PageProps<"/cadastros/clientes">["searchParams"];

export default function ClientesPage({ searchParams }: PageProps<"/cadastros/clientes">) {
  return (
    <div className="flex flex-col gap-6">
      <BackLink href="/cadastros" label="Cadastros" />
      <Suspense fallback={<ListSkeleton />}>
        <Clientes searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Clientes({ searchParams }: { searchParams: Params }) {
  const { membership } = await requireOrg(["cadastros.ver", "pedidos.ver", "crm.ver"]);
  const canManage = can(membership.permissions, [
    "cadastros.gerenciar",
    "pedidos.gerenciar",
    "crm.gerenciar",
  ]);
  // Pedidos do titular (LGPD): permissão própria, por ser irreversível.
  const canPrivacy = can(membership.permissions, "lgpd.gerenciar");
  const canFiles = can(membership.permissions, "arquivos.ver");
  const canSegments = can(membership.permissions, "crm.ver");
  const { q, page, from, to } = parseListParams(await searchParams);

  const supabase = await createClient();
  let query = supabase
    .from("customers")
    .select(
      "id, person_type, name, legal_name, document, email, phone, whatsapp, origin, cep, street, number, complement, district, city, state, notes, active, anonymized_at, tags, owner_id, default_payment_terms_days, default_discount_pct",
      { count: "exact" },
    )
    .eq("organization_id", membership.organizationId)
    .order("active", { ascending: false })
    .order("name")
    .range(from, to);
  if (q) {
    const term = ilikeTerm(q);
    const docDigits = q.replace(/\D/g, "");
    const filters = [`name.ilike.${term}`, `legal_name.ilike.${term}`, `email.ilike.${term}`];
    if (docDigits.length >= 3) {
      filters.push(`document.ilike.%${docDigits}%`, `whatsapp.ilike.%${docDigits}%`);
    }
    query = query.or(filters.join(","));
  }
  const [{ data, count }, owners] = await Promise.all([
    query,
    // Etiquetas e responsável só para quem gerencia o CRM ou o cadastro.
    can(membership.permissions, ["crm.gerenciar", "cadastros.gerenciar"])
      ? loadTeamOptions(membership.organizationId)
      : Promise.resolve(undefined),
  ]);
  const rows = (data ?? []) as CustomerRow[];

  return (
    <>
      <PageHeader
        title="Clientes"
        description="Pessoas e empresas que compram da gráfica, de todos os canais."
        actions={
          canManage || canSegments ? (
            <>
              {canSegments && (
                <Button variant="outline" asChild className="min-h-11 md:min-h-9">
                  <Link href="/cadastros/clientes/segmentos">
                    <Users />
                    Segmentos
                  </Link>
                </Button>
              )}
              {canManage && <CustomerFormDialog owners={owners} />}
            </>
          ) : undefined
        }
      />
      <ListSearch placeholder="Buscar por nome, CPF/CNPJ, e-mail ou WhatsApp" />
      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        muted={(r) => !r.active}
        empty={q ? `Nenhum cliente encontrado para "${q}".` : "Nenhum cliente cadastrado ainda."}
        card={{
          title: (r) => <CustomerLink customer={r} />,
          subtitle: (r) =>
            [formatDocument(r.document), formatPhone(r.whatsapp ?? r.phone)]
              .filter(Boolean)
              .join(" · ") || r.email,
          extra: (r) => (
            <>
              <ChannelBadge channel={r.origin} />
              <Pill>{r.person_type === "pj" ? "PJ" : "PF"}</Pill>
              {r.tags?.map((t) => (
                <Pill key={t}>{t}</Pill>
              ))}
              {r.city && <Pill>{`${r.city}/${r.state ?? ""}`}</Pill>}
              {r.anonymized_at ? (
                <Pill>Anonimizado</Pill>
              ) : (
                !r.active && <Pill tone="warning">Inativo</Pill>
              )}
            </>
          ),
        }}
        columns={[
          {
            header: "Cliente",
            cell: (r) => (
              <div className="min-w-0">
                <p className="truncate font-medium">
                  <CustomerLink customer={r} />
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {[r.email ?? r.legal_name, r.tags?.join(", ")].filter(Boolean).join(" · ")}
                </p>
              </div>
            ),
          },
          { header: "CPF/CNPJ", cell: (r) => formatDocument(r.document) || "—" },
          { header: "WhatsApp", cell: (r) => formatPhone(r.whatsapp ?? r.phone) || "—" },
          { header: "Cidade", cell: (r) => (r.city ? `${r.city}/${r.state ?? ""}` : "—") },
          { header: "Origem", cell: (r) => <ChannelBadge channel={r.origin} /> },
          {
            header: "Status",
            cell: (r) =>
              r.anonymized_at ? (
                <Pill>Anonimizado</Pill>
              ) : r.active ? (
                <Pill tone="success">Ativo</Pill>
              ) : (
                <Pill tone="warning">Inativo</Pill>
              ),
          },
        ]}
        actions={
          canManage || canPrivacy || canFiles
            ? (r) =>
                r.anonymized_at ? null : (
                  <div className="flex justify-end gap-1">
                    {canFiles && (
                      <Link
                        href={`/arquivos?cliente=${r.id}`}
                        aria-label={`Arquivos de ${r.name}`}
                        className="inline-flex size-11 items-center justify-center rounded-lg outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 md:size-9"
                      >
                        <FolderOpen className="size-4" aria-hidden />
                      </Link>
                    )}
                    {canManage && <CustomerFormDialog customer={r} owners={owners} />}
                    {canPrivacy && <CustomerPrivacyActions customer={r} />}
                  </div>
                )
            : undefined
        }
      />
      <Pagination basePath="/cadastros/clientes" page={page} total={count ?? 0} q={q} />
    </>
  );
}

function CustomerLink({ customer }: { customer: CustomerRow }) {
  if (customer.anonymized_at) return <>{customer.name}</>;
  return (
    <Link
      href={`/cadastros/clientes/${customer.id}`}
      className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {customer.name}
    </Link>
  );
}
