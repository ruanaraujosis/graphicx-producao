/**
 * Tipo de conteúdo de cada formato aceito. O navegador envia o arquivo com o
 * tipo desta tabela (não com o que o sistema operacional informa) e o servidor
 * confere o tipo gravado no Storage contra ela.
 */
export const CONTENT_TYPE_BY_EXTENSION: Readonly<Record<string, string>> = {
  pdf: "application/pdf",
  ai: "application/postscript",
  eps: "application/postscript",
  cdr: "application/vnd.corel-draw",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  tif: "image/tiff",
  tiff: "image/tiff",
  psd: "image/vnd.adobe.photoshop",
  webp: "image/webp",
  zip: "application/zip",
};

export function extensionOf(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
}

/** Tipo de conteúdo pelo formato, ou null se o formato não está na tabela. */
export function contentTypeFor(name: string): string | null {
  return CONTENT_TYPE_BY_EXTENSION[extensionOf(name)] ?? null;
}

/** Tipo gravado, sem parâmetros (";charset=...") e em minúsculas. */
export function normalizeContentType(value: string | null | undefined) {
  return (value ?? "").split(";")[0].trim().toLowerCase();
}

/**
 * Primeira barreira contra SVG com script, eventos ou conteúdo embutido. Não é completa
 * (prefixos de namespace, entidades): por isso o arquivo é sempre baixado como anexo,
 * nunca aberto no navegador.
 */
export function svgHasActiveContent(text: string) {
  return /<script|:script|<foreignobject|:foreignobject|<iframe|<embed|<object|&#|\son[a-z]+\s*=|javascript:|<!entity/i.test(
    text,
  );
}
