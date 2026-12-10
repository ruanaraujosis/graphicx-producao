import { HardDrive, X } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { cn } from "cn";
import { ListSkeleton } from "@/components/kit/back-link";
import { DataList, Pagination, Pill } from "@/components/kit/data-list";
import { ListSearch } from "@/components/kit/list-search";
import { PageHeader } from "@/components/kit/page-header";
import {
  DeleteFileButton,
  DeleteFolderButton,
  DownloadFileButton,
  EditFileDialog,
  FolderDialog,
  UploadFilesDialog,
  type FileLinks,
} from "@/components/files/file-client";
import { requireOrg } from "@/lib/auth/dal";
import { can } from "@/lib/auth/permissions";
import { formatDate } from "@/lib/format";
import { FILE_TYPES, FILE_TYPE_KEYS, formatBytes, type FileType } from "@/lib/files/rules";
import { ilikeTerm, parseListParams } from "@/lib/list-params";
import { orderNumber } from "@/lib/orders/status";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Arquivos" };

type Params = PageProps<"/arquivos">["searchParams"];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ArquivosPage({ searchParams }: PageProps<"/arquivos">) {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<ListSkeleton />}>
        <Arquivos searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function str(raw: Record<string, string | string[] | undefined>, key: string) {
  const v = raw[key];
  return typeof v === "string" ? v.trim() : "";
}

async function Arquivos({ searchParams }: { searchParams: Params }) {
  const { membership } = await requireOrg("arquivos.ver");
  const canManage = can(membership.permissions, "arquivos.gerenciar");
  const org = membership.organizationId;
  const raw = await searchParams;
  const { q, page, from, to } = parseListParams(raw);
  const pasta = str(raw, "pasta");
  const folder = pasta === "sem" || UUID.test(pasta) ? pasta : "";
  const tag = str(raw, "etiqueta").toLowerCase().slice(0, 30);
  const tipo = str(raw, "tipo");
  const type = (FILE_TYPE_KEYS as string[]).includes(tipo) ? (tipo as FileType) : null;
  const customerId = UUID.test(str(raw, "cliente")) ? str(raw, "cliente") : null;
  const orderId = UUID.test(str(raw, "pedido")) ? str(raw, "pedido") : null;
  const productId = UUID.test(str(raw, "produto")) ? str(raw, "produto") : null;

  const supabase = await createClient();
  let query = supabase
    .from("file_assets")
    .select(
      "id, name, size_bytes, tags, folder_id, customer_id, order_id, product_id, uploaded_by, created_at",
      { count: "exact" },
    )
    .eq("organization_id", org)
    .order("created_at", { ascending: false })
    .range(from, to);
  if (folder === "sem") query = query.is("folder_id", null);
  else if (folder) query = query.eq("folder_id", folder);
  if (tag) query = query.contains("tags", [tag]);
  if (type) query = query.or(FILE_TYPES[type].extensions.map((e) => `name.ilike.%.${e}`).join(","));
  if (customerId) query = query.eq("customer_id", customerId);
  if (orderId) query = query.eq("order_id", orderId);
  if (productId) query = query.eq("product_id", productId);
  if (q) query = query.ilike("name", ilikeTerm(q));

  const [{ data, count }, { data: folders }, { data: usage }] = await Promise.all([
    query,
    supabase.from("file_folders").select("id, name").eq("organization_id", org).order("name"),
    supabase.rpc("file_storage_usage", { p_org: org }),
  ]);
  const rows = data ?? [];
  const folderList = folders ?? [];
  const folderName = new Map(folderList.map((f) => [f.id, f.name]));
  const used = usage?.[0];

  // Nomes de quem enviou e dos vínculos (sem embutir: as tabelas não têm relação tipada).
  const ids = (
    key: "uploaded_by" | "customer_id" | "order_id" | "product_id",
    extra?: string | null,
  ) => [...new Set([...rows.map((r) => r[key]), extra].filter((v): v is string => Boolean(v)))];
  const [people, customers, orders, products] = await Promise.all([
    ids("uploaded_by").length
      ? supabase.from("profiles").select("id, full_name").in("id", ids("uploaded_by"))
      : { data: [] },
    ids("customer_id", customerId).length
      ? supabase.from("customers").select("id, name").in("id", ids("customer_id", customerId))
      : { data: [] },
    ids("order_id", orderId).length
      ? supabase.from("orders").select("id, number").in("id", ids("order_id", orderId))
      : { data: [] },
    ids("product_id", productId).length
      ? supabase.from("products").select("id, name").in("id", ids("product_id", productId))
      : { data: [] },
  ]);
  const personName = new Map((people.data ?? []).map((p) => [p.id, p.full_name]));
  const customerName = new Map((customers.data ?? []).map((c) => [c.id, c.name]));
  const orderLabel = new Map((orders.data ?? []).map((o) => [o.id, orderNumber(o.number)]));
  const productName = new Map((products.data ?? []).map((p) => [p.id, p.name]));

  const links: FileLinks = {
    ...(customerId ? { customerId } : {}),
    ...(orderId ? { orderId } : {}),
    ...(productId ? { productId } : {}),
  };
  const linkTitle = customerId
    ? `do cliente ${customerName.get(customerId) ?? ""}`
    : orderId
      ? `do pedido ${orderLabel.get(orderId) ?? ""}`
      : productId
        ? `do produto ${productName.get(productId) ?? ""}`
        : null;

  const params = {
    pasta: folder || undefined,
    etiqueta: tag || undefined,
    tipo: type ?? undefined,
    cliente: customerId ?? undefined,
    pedido: orderId ?? undefined,
    produto: productId ?? undefined,
  };
  const hrefWith = (change: Partial<typeof params>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...change })) if (v) p.set(k, v);
    if (q) p.set("q", q);
    const s = p.toString();
    return s ? `/arquivos?${s}` : "/arquivos";
  };
  const selectedFolder = UUID.test(folder) ? folderList.find((f) => f.id === folder) : undefined;
  const chip = (active: boolean) =>
    cn(
      "inline-flex min-h-11 items-center rounded-full border px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:min-h-8",
      active ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted",
    );

  const linkOf = (r: (typeof rows)[number]) =>
    r.customer_id
      ? {
          label: customerName.get(r.customer_id) ?? "Cliente",
          href: hrefWith({ cliente: r.customer_id }),
        }
      : r.order_id
        ? { label: orderLabel.get(r.order_id) ?? "Pedido", href: `/pedidos/${r.order_id}` }
        : r.product_id
          ? {
              label: productName.get(r.product_id) ?? "Produto",
              href: `/cadastros/produtos/${r.product_id}`,
            }
          : null;

  return (
    <>
      <PageHeader
        title={linkTitle ? `Arquivos ${linkTitle}` : "Arquivos"}
        description="Logos, modelos, fontes e artes da gráfica, com pastas e etiquetas."
        actions={
          canManage ? (
            <>
              <FolderDialog />
              <UploadFilesDialog
                folders={folderList}
                links={links}
                defaultFolderId={UUID.test(folder) ? folder : null}
              />
            </>
          ) : undefined
        }
      />

      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <HardDrive className="size-4" aria-hidden />
        {formatBytes(used?.total_bytes ?? 0)} em {used?.file_count ?? 0}{" "}
        {used?.file_count === 1 ? "arquivo" : "arquivos"}
      </p>

      {linkTitle && (
        <Link href="/arquivos" className={cn(chip(false), "gap-1 self-start")}>
          <X className="size-4" aria-hidden />
          Ver todos os arquivos
        </Link>
      )}

      <nav aria-label="Pastas" className="flex flex-wrap items-center gap-2">
        <Link href={hrefWith({ pasta: undefined })} className={chip(!folder)}>
          Todas
        </Link>
        <Link href={hrefWith({ pasta: "sem" })} className={chip(folder === "sem")}>
          Sem pasta
        </Link>
        {folderList.map((f) => (
          <Link key={f.id} href={hrefWith({ pasta: f.id })} className={chip(folder === f.id)}>
            {f.name}
          </Link>
        ))}
        {selectedFolder && canManage && (
          <span className="flex">
            <FolderDialog folder={selectedFolder} />
            <DeleteFolderButton folder={selectedFolder} />
          </span>
        )}
      </nav>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <ListSearch placeholder="Buscar pelo nome do arquivo" />
        <nav aria-label="Tipo de arquivo" className="flex flex-wrap gap-2">
          <Link href={hrefWith({ tipo: undefined })} className={chip(!type)}>
            Todos os tipos
          </Link>
          {FILE_TYPE_KEYS.map((k) => (
            <Link key={k} href={hrefWith({ tipo: k })} className={chip(type === k)}>
              {FILE_TYPES[k].label}
            </Link>
          ))}
        </nav>
        {tag && (
          <Link href={hrefWith({ etiqueta: undefined })} className={cn(chip(true), "gap-1")}>
            <X className="size-4" aria-hidden />
            Etiqueta: {tag}
          </Link>
        )}
      </div>

      <DataList
        rows={rows}
        rowKey={(r) => r.id}
        empty={
          q || tag || type || folder
            ? "Nenhum arquivo encontrado com esses filtros."
            : "Nenhum arquivo ainda. Envie logos, modelos e artes para ter tudo num lugar só."
        }
        card={{
          title: (r) => r.name,
          subtitle: (r) =>
            [
              formatBytes(r.size_bytes),
              formatDate(r.created_at),
              r.folder_id && folderName.get(r.folder_id),
            ]
              .filter(Boolean)
              .join(" · "),
          extra: (r) => <Tags tags={r.tags} hrefFor={(t) => hrefWith({ etiqueta: t })} />,
        }}
        columns={[
          {
            header: "Arquivo",
            cell: (r) => (
              <div className="min-w-0">
                <p className="truncate font-medium">{r.name}</p>
                <Tags tags={r.tags} hrefFor={(t) => hrefWith({ etiqueta: t })} />
              </div>
            ),
          },
          {
            header: "Pasta",
            cell: (r) => (r.folder_id ? (folderName.get(r.folder_id) ?? "—") : "—"),
          },
          {
            header: "Vínculo",
            cell: (r) => {
              const l = linkOf(r);
              return l ? (
                <Link href={l.href} className="text-primary underline-offset-4 hover:underline">
                  {l.label}
                </Link>
              ) : (
                "—"
              );
            },
          },
          { header: "Tamanho", cell: (r) => formatBytes(r.size_bytes) },
          {
            header: "Enviado",
            cell: (r) => (
              <div className="text-sm">
                <p>{formatDate(r.created_at)}</p>
                <p className="text-xs text-muted-foreground">
                  {(r.uploaded_by && personName.get(r.uploaded_by)) || "—"}
                </p>
              </div>
            ),
          },
        ]}
        actions={(r) => (
          <div className="flex">
            <DownloadFileButton id={r.id} name={r.name} />
            {canManage && (
              <>
                <EditFileDialog
                  file={{ id: r.id, name: r.name, folderId: r.folder_id, tags: r.tags }}
                  folders={folderList}
                />
                <DeleteFileButton id={r.id} name={r.name} />
              </>
            )}
          </div>
        )}
      />
      <Pagination basePath="/arquivos" page={page} total={count ?? 0} q={q} params={params} />
    </>
  );
}

function Tags({ tags, hrefFor }: { tags: string[]; hrefFor: (tag: string) => string }) {
  if (tags.length === 0) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {tags.map((t) => (
        <Link
          key={t}
          href={hrefFor(t)}
          className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Pill tone="secondary">{t}</Pill>
        </Link>
      ))}
    </span>
  );
}
