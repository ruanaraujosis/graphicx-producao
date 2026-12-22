import { FileText } from "lucide-react";
import Link from "next/link";
import { can, type Permission } from "@/lib/auth/permissions";
import { formatDate } from "@/lib/format";
import { formatBytes } from "@/lib/files/rules";
import { createClient } from "@/lib/supabase/server";
import {
  DeleteFileButton,
  DownloadFileButton,
  EditFileDialog,
  UploadFilesDialog,
  type FileLinks,
} from "./file-client";

/** Bloco "Arquivos" dentro do cliente, do pedido ou do produto: os arquivos vinculados e o envio ali mesmo. */
export async function FilesPanel({
  organizationId,
  permissions,
  links,
}: {
  organizationId: string;
  permissions: readonly Permission[];
  links: { customerId: string } | { orderId: string } | { productId: string };
}) {
  if (!can(permissions, "arquivos.ver")) return null;
  const canManage = can(permissions, "arquivos.gerenciar");
  const supabase = await createClient();
  let query = supabase
    .from("file_assets")
    .select("id, name, size_bytes, tags, folder_id, created_at")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(50);
  query =
    "customerId" in links
      ? query.eq("customer_id", links.customerId)
      : "orderId" in links
        ? query.eq("order_id", links.orderId)
        : query.eq("product_id", links.productId);
  const [{ data: files }, { data: folders }] = await Promise.all([
    query,
    canManage
      ? supabase
          .from("file_folders")
          .select("id, name")
          .eq("organization_id", organizationId)
          .order("name")
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);
  const list = files ?? [];
  const folderList = folders ?? [];
  const filter =
    "customerId" in links
      ? `cliente=${links.customerId}`
      : "orderId" in links
        ? `pedido=${links.orderId}`
        : `produto=${links.productId}`;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-base font-semibold">Arquivos</h2>
          <p className="text-sm text-muted-foreground">
            Logos, modelos e outros arquivos ligados a{" "}
            {"customerId" in links
              ? "este cliente"
              : "orderId" in links
                ? "este pedido"
                : "este produto"}
            .
          </p>
        </div>
        {canManage && (
          <UploadFilesDialog
            folders={folderList}
            links={links as FileLinks}
            triggerLabel="Enviar"
          />
        )}
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhum arquivo ainda.</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {list.map((f) => (
            <li key={f.id} className="flex items-center gap-3 py-2">
              <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{f.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {formatBytes(f.size_bytes)} · {formatDate(f.created_at)}
                  {f.tags.length > 0 && ` · ${f.tags.join(", ")}`}
                </p>
              </div>
              <DownloadFileButton id={f.id} name={f.name} />
              {canManage && (
                <>
                  <EditFileDialog
                    file={{ id: f.id, name: f.name, folderId: f.folder_id, tags: f.tags }}
                    folders={folderList}
                  />
                  <DeleteFileButton id={f.id} name={f.name} />
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <Link
        href={`/arquivos?${filter}`}
        className="self-start text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        Ver em Arquivos
      </Link>
    </section>
  );
}
