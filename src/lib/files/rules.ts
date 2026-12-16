/** Regras dos arquivos da gráfica (valem no navegador e no servidor). */
import { safeFileName } from "@/lib/art/files";

export const FILES_BUCKET = "arquivos";

/** Limite por arquivo (igual ao bucket e às artes): 50 MB. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;

/** Formatos aceitos, agrupados para o filtro de tipo. */
export const FILE_TYPES = {
  pdf: { label: "PDF", extensions: ["pdf"] },
  vetor: { label: "Vetor", extensions: ["ai", "cdr", "svg", "eps"] },
  imagem: { label: "Imagem", extensions: ["png", "jpg", "jpeg", "tif", "tiff", "psd", "webp"] },
  compactado: { label: "Compactado", extensions: ["zip"] },
} as const;

export type FileType = keyof typeof FILE_TYPES;
export const FILE_TYPE_KEYS = Object.keys(FILE_TYPES) as FileType[];

export const ALLOWED_EXTENSIONS: readonly string[] = FILE_TYPE_KEYS.flatMap((k) => [
  ...FILE_TYPES[k].extensions,
]);

/** Texto do atributo `accept` do campo de arquivo. */
export const FILE_ACCEPT = ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(",");

export function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function fileTypeOf(name: string): FileType | null {
  const ext = extensionOf(name);
  return (
    FILE_TYPE_KEYS.find((k) => (FILE_TYPES[k].extensions as readonly string[]).includes(ext)) ??
    null
  );
}

/** Confere formato e tamanho; devolve a mensagem de erro ou null. */
export function fileProblem(name: string, size: number): string | null {
  if (!fileTypeOf(name))
    return "Formato não aceito. Use PDF, AI, CDR, SVG, EPS, PSD, PNG, JPG, TIFF, WEBP ou ZIP.";
  if (!(size > 0)) return "Arquivo vazio.";
  if (size > MAX_FILE_BYTES)
    return "Arquivo grande demais (máximo 50 MB). Envie compactado em ZIP.";
  return null;
}

/** Nome exibido: sem pastas, sem caracteres de controle, até 200 letras. */
export function displayFileName(fullName: string) {
  const name = (fullName.split(/[\\/]/).pop() ?? "")
    .replace(/[\u0000-\u001f\u007f<>"|?*]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  return name || "arquivo";
}

/** Caminho {gráfica}/{aleatório}-{nome seguro}. */
export function filePath(org: string, fileName: string) {
  return `${org}/${crypto.randomUUID()}-${safeFileName(fileName)}`;
}

/** O caminho pertence à gráfica (sem subpastas nem "..")? */
export function isFilePathOf(path: string, org: string) {
  const prefix = `${org}/`;
  return (
    path.startsWith(prefix) && !path.slice(prefix.length).includes("/") && !path.includes("..")
  );
}

/** Etiquetas digitadas separadas por vírgula: minúsculas, sem repetir, até 10 de 30 letras. */
export function parseTags(input: string | readonly string[]) {
  const list = typeof input === "string" ? input.split(",") : input;
  const out: string[] = [];
  for (const raw of list) {
    const tag = raw.trim().replace(/\s+/g, " ").toLowerCase().slice(0, 30);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length === 10) break;
  }
  return out;
}

/** Tamanho legível: 1,5 MB, 320 KB. */
export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  const digits = value < 10 ? 1 : 0;
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: digits })} ${units[unit]}`;
}
