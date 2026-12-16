import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  contentTypeFor,
  extensionOf,
  normalizeContentType,
  svgHasActiveContent,
} from "./content-types";

type BucketApi = ReturnType<SupabaseClient["storage"]["from"]>;

export type StoredObject = { size: number; contentType: string };

/**
 * Confere o objeto já enviado ao Storage: tamanho real (não o informado pelo
 * navegador), tipo gravado igual ao do formato e, no SVG, conteúdo só de
 * desenho. Devolve o objeto ou a mensagem para a tela.
 */
export async function checkStoredObject(
  bucket: BucketApi,
  path: string,
  fileName: string,
  options: { maxBytes: number; allowedExtensions: readonly string[] },
): Promise<
  | { ok: true; object: StoredObject }
  /** rejected: o arquivo foi recusado (pode ser tirado do Storage); false: falha ao conferir. */
  | { ok: false; error: string; rejected: boolean }
> {
  const expected = contentTypeFor(fileName);
  const ext = extensionOf(fileName);
  if (!expected || !options.allowedExtensions.includes(ext))
    return { ok: false, error: "Formato não aceito.", rejected: true };

  const { data, error } = await bucket.info(path);
  if (error || !data) {
    // Pode ser só uma falha passageira do Storage: não apaga nada.
    console.error("Falha ao conferir o arquivo no Storage", error?.message);
    return {
      ok: false,
      error: "Não foi possível conferir o arquivo. Tente de novo.",
      rejected: false,
    };
  }

  const meta = (data.metadata ?? {}) as { size?: number; mimetype?: string };
  const size = Number(data.size ?? meta.size ?? 0);
  const contentType = normalizeContentType(data.contentType ?? meta.mimetype);
  if (!(size > 0)) return { ok: false, error: "Arquivo vazio.", rejected: true };
  if (size > options.maxBytes)
    return { ok: false, error: "Arquivo grande demais (máximo 50 MB).", rejected: true };
  if (contentType !== expected) return { ok: false, error: "Formato não aceito.", rejected: true };

  if (ext === "svg") {
    const { data: blob, error: downloadError } = await bucket.download(path);
    if (downloadError || !blob) {
      console.error("Falha ao ler o SVG para conferir", downloadError?.message);
      return {
        ok: false,
        error: "Não foi possível conferir o arquivo. Tente de novo.",
        rejected: false,
      };
    }
    if (svgHasActiveContent(await blob.text()))
      return {
        ok: false,
        error: "SVG com conteúdo não permitido. Exporte só o desenho.",
        rejected: true,
      };
  }
  return { ok: true, object: { size, contentType } };
}

/** Tira do Storage um envio recusado; a falha aqui não muda a resposta ao usuário. */
export async function discardStoredObject(bucket: BucketApi, path: string) {
  const { error } = await bucket.remove([path]);
  if (error) console.error("Falha ao remover envio recusado do Storage", error.message);
}
