"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/auth/dal";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { FILES_BUCKET, fileProblem, filePath, isFilePathOf, parseTags } from "@/lib/files/rules";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid();
const optionalUuid = uuid.nullable().optional();

function revalidateFiles(links?: { orderId?: string | null; productId?: string | null }) {
  revalidatePath("/arquivos");
  if (links?.orderId) revalidatePath(`/pedidos/${links.orderId}`);
  if (links?.productId) revalidatePath(`/cadastros/produtos/${links.productId}`);
}

/** Primeiro passo do envio: confere formato e tamanho e devolve o caminho no Storage. */
export async function prepareFileUpload(input: {
  fileName: string;
  size: number;
}): Promise<ActionResult<{ path: string }>> {
  const { membership } = await requireOrg("arquivos.gerenciar");
  const problem = fileProblem(String(input.fileName ?? ""), Number(input.size));
  if (problem) return { ok: false, error: problem };
  return {
    ok: true,
    message: "",
    data: { path: filePath(membership.organizationId, input.fileName) },
  };
}

const registerSchema = z.object({
  path: z.string().min(1).max(300),
  name: z.string().trim().min(1).max(200),
  size: z.number().int().positive(),
  mimeType: z.string().max(120).nullable().optional(),
  folderId: optionalUuid,
  tags: z.array(z.string()).max(20).optional(),
  customerId: optionalUuid,
  orderId: optionalUuid,
  productId: optionalUuid,
});

/** Segundo passo: o arquivo já está no Storage; grava os metadados. */
export async function registerFile(input: z.input<typeof registerSchema>): Promise<ActionResult> {
  const { membership } = await requireOrg("arquivos.gerenciar");
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados do arquivo inválidos." };
  const d = parsed.data;
  const org = membership.organizationId;
  const problem = fileProblem(d.name, d.size);
  if (problem) return { ok: false, error: problem };
  if (!isFilePathOf(d.path, org)) return { ok: false, error: "Arquivo inválido." };

  const supabase = await createClient();
  const { error } = await supabase.from("file_assets").insert({
    organization_id: org,
    name: d.name,
    storage_path: d.path,
    mime_type: d.mimeType || null,
    size_bytes: d.size,
    folder_id: d.folderId ?? null,
    tags: parseTags(d.tags ?? []),
    customer_id: d.customerId ?? null,
    order_id: d.orderId ?? null,
    product_id: d.productId ?? null,
  });
  if (error) {
    // Sem o registro, o arquivo enviado não aparece em lugar nenhum: tira do Storage.
    await supabase.storage.from(FILES_BUCKET).remove([d.path]);
    return {
      ok: false,
      error: dbErrorMessage(error, { fallback: "Não foi possível salvar o arquivo." }),
    };
  }
  revalidateFiles(d);
  return { ok: true, message: "Arquivo enviado." };
}

const updateSchema = z.object({
  id: uuid,
  name: z.string().trim().min(1).max(200),
  folderId: optionalUuid,
  tags: z.string().max(400),
});

/** Renomear, mudar de pasta e trocar as etiquetas. */
export async function updateFile(input: z.input<typeof updateSchema>): Promise<ActionResult> {
  const { membership } = await requireOrg("arquivos.gerenciar");
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Dados inválidos." };
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("file_assets")
    .update({ name: d.name, folder_id: d.folderId ?? null, tags: parseTags(d.tags) })
    .eq("id", d.id)
    .eq("organization_id", membership.organizationId)
    .select("order_id, product_id")
    .maybeSingle();
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível salvar." }) };
  if (!data) return { ok: false, error: "Arquivo não encontrado." };
  revalidateFiles({ orderId: data.order_id, productId: data.product_id });
  return { ok: true, message: "Arquivo atualizado." };
}

/** Apaga o arquivo do Storage e os metadados. */
export async function deleteFile(id: string): Promise<ActionResult> {
  const { membership } = await requireOrg("arquivos.gerenciar");
  if (!uuid.safeParse(id).success) return { ok: false, error: "Arquivo inválido." };
  const supabase = await createClient();
  const { data: file } = await supabase
    .from("file_assets")
    .select("storage_path, order_id, product_id")
    .eq("id", id)
    .eq("organization_id", membership.organizationId)
    .maybeSingle();
  if (!file) return { ok: false, error: "Arquivo não encontrado." };
  const { error: storageError } = await supabase.storage
    .from(FILES_BUCKET)
    .remove([file.storage_path]);
  if (storageError)
    return { ok: false, error: "Não foi possível apagar o arquivo. Tente de novo." };
  const { error } = await supabase.from("file_assets").delete().eq("id", id);
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível apagar." }) };
  revalidateFiles({ orderId: file.order_id, productId: file.product_id });
  return { ok: true, message: "Arquivo apagado." };
}

/** Link temporário (10 min) para baixar. */
export async function fileDownloadUrl(id: string): Promise<ActionResult<{ url: string }>> {
  const { membership } = await requireOrg("arquivos.ver");
  if (!uuid.safeParse(id).success) return { ok: false, error: "Arquivo inválido." };
  const supabase = await createClient();
  const { data: file } = await supabase
    .from("file_assets")
    .select("storage_path, name")
    .eq("id", id)
    .eq("organization_id", membership.organizationId)
    .maybeSingle();
  if (!file) return { ok: false, error: "Arquivo não encontrado." };
  const { data, error } = await supabase.storage
    .from(FILES_BUCKET)
    .createSignedUrl(file.storage_path, 600, { download: file.name });
  if (error || !data) return { ok: false, error: "Arquivo indisponível." };
  return { ok: true, message: "", data: { url: data.signedUrl } };
}

const folderName = z.string().trim().min(1, "Dê um nome à pasta.").max(60, "Nome longo demais.");

export async function createFolder(name: string): Promise<ActionResult> {
  const { membership } = await requireOrg("arquivos.gerenciar");
  const parsed = folderName.safeParse(name);
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Nome inválido." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("file_folders")
    .insert({ organization_id: membership.organizationId, name: parsed.data });
  if (error)
    return {
      ok: false,
      error: dbErrorMessage(error, {
        unique: "Já existe uma pasta com esse nome.",
        fallback: "Não foi possível criar a pasta.",
      }),
    };
  revalidateFiles();
  return { ok: true, message: "Pasta criada." };
}

export async function renameFolder(id: string, name: string): Promise<ActionResult> {
  const { membership } = await requireOrg("arquivos.gerenciar");
  const parsed = folderName.safeParse(name);
  if (!uuid.safeParse(id).success || !parsed.success)
    return { ok: false, error: parsed.error?.issues[0]?.message ?? "Nome inválido." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("file_folders")
    .update({ name: parsed.data })
    .eq("id", id)
    .eq("organization_id", membership.organizationId);
  if (error)
    return {
      ok: false,
      error: dbErrorMessage(error, {
        unique: "Já existe uma pasta com esse nome.",
        fallback: "Não foi possível renomear.",
      }),
    };
  revalidateFiles();
  return { ok: true, message: "Pasta renomeada." };
}

/** Apaga a pasta; os arquivos dela ficam "Sem pasta". */
export async function deleteFolder(id: string): Promise<ActionResult> {
  const { membership } = await requireOrg("arquivos.gerenciar");
  if (!uuid.safeParse(id).success) return { ok: false, error: "Pasta inválida." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("file_folders")
    .delete()
    .eq("id", id)
    .eq("organization_id", membership.organizationId);
  if (error)
    return { ok: false, error: dbErrorMessage(error, { fallback: "Não foi possível apagar." }) };
  revalidateFiles();
  return { ok: true, message: "Pasta apagada. Os arquivos dela ficaram sem pasta." };
}
