// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { CLIENT_ART_EXTENSIONS, clientArtProblem } from "@/lib/art/files";
import {
  CONTENT_TYPE_BY_EXTENSION,
  contentTypeFor,
  normalizeContentType,
  svgHasActiveContent,
} from "./content-types";
import { ALLOWED_EXTENSIONS, displayFileName } from "./rules";

vi.mock("server-only", () => ({}));
const { checkStoredObject } = await import("./stored-object");

describe("tipos de conteúdo", () => {
  it("dá o tipo pelo formato e ignora o resto", () => {
    expect(contentTypeFor("Arte Final.PDF")).toBe("application/pdf");
    expect(contentTypeFor("logo.cdr")).toBe("application/vnd.corel-draw");
    expect(contentTypeFor("pagina.html")).toBeNull();
    expect(contentTypeFor("programa.exe")).toBeNull();
    expect(normalizeContentType("Image/PNG; charset=binary")).toBe("image/png");
  });

  it("todo formato aceito tem tipo, e o bucket aceita exatamente esses tipos", () => {
    for (const ext of [...ALLOWED_EXTENSIONS, ...CLIENT_ART_EXTENSIONS])
      expect(CONTENT_TYPE_BY_EXTENSION[ext], ext).toBeTruthy();
    const dir = join(process.cwd(), "supabase", "migrations");
    const file = readdirSync(dir).find((f) => f.endsWith("_arquivos_tipos_permitidos.sql"));
    const sql = readFileSync(join(dir, file!), "utf8");
    const inBucket = [...sql.matchAll(/'([a-z]+\/[a-z0-9.+-]+)'/g)].map((m) => m[1]).sort();
    const expected = [...new Set(ALLOWED_EXTENSIONS.map((e) => CONTENT_TYPE_BY_EXTENSION[e]))];
    expect(inBucket).toEqual(expected.sort());
  });

  it("recusa SVG com script ou eventos", () => {
    expect(svgHasActiveContent('<svg><path d="M0 0"/></svg>')).toBe(false);
    expect(svgHasActiveContent("<svg><script>x()</script></svg>")).toBe(true);
    expect(svgHasActiveContent('<svg onload="x()"></svg>')).toBe(true);
    expect(svgHasActiveContent('<svg><a href="javascript:x()"/></svg>')).toBe(true);
  });
});

describe("envio do cliente pelo link", () => {
  it("aceita arte, imagem, PDF e ZIP; recusa páginas, SVG e executáveis", () => {
    expect(clientArtProblem("logo.ai", 100)).toBeNull();
    expect(clientArtProblem("foto.JPG", 100)).toBeNull();
    expect(clientArtProblem("pagina.html", 100)).toMatch(/Formato/);
    expect(clientArtProblem("logo.svg", 100)).toMatch(/Formato/);
    expect(clientArtProblem("setup.exe", 100)).toMatch(/Formato/);
    expect(clientArtProblem("arte.pdf", 51 * 1024 * 1024)).toMatch(/50 MB/);
    expect(clientArtProblem("arte.pdf", 0)).toMatch(/vazio/);
  });
});

describe("nome exibido", () => {
  it("tira pastas e caracteres de controle", () => {
    expect(displayFileName("C:\\fotos\\Arte\u0000 final.pdf")).toBe("Arte final.pdf");
    expect(displayFileName("  ")).toBe("arquivo");
  });
});

describe("conferência do objeto no Storage", () => {
  const bucket = (info: { size?: number; contentType?: string } | null, text = "") =>
    ({
      info: async () =>
        info ? { data: info, error: null } : { data: null, error: new Error("não existe") },
      download: async () => ({ data: new Blob([text]), error: null }),
    }) as never;
  const opts = { maxBytes: 50 * 1024 * 1024, allowedExtensions: ["pdf", "svg"] };

  it("usa o tamanho e o tipo gravados, não os do navegador", async () => {
    const r = await checkStoredObject(
      bucket({ size: 1234, contentType: "application/pdf" }),
      "p",
      "a.pdf",
      opts,
    );
    expect(r).toEqual({ ok: true, object: { size: 1234, contentType: "application/pdf" } });
  });

  it("recusa objeto ausente, grande demais ou com outro tipo", async () => {
    expect((await checkStoredObject(bucket(null), "p", "a.pdf", opts)).ok).toBe(false);
    expect(
      (
        await checkStoredObject(
          bucket({ size: 60 * 1024 * 1024, contentType: "application/pdf" }),
          "p",
          "a.pdf",
          opts,
        )
      ).ok,
    ).toBe(false);
    expect(
      (await checkStoredObject(bucket({ size: 10, contentType: "text/html" }), "p", "a.pdf", opts))
        .ok,
    ).toBe(false);
    expect(
      (
        await checkStoredObject(
          bucket({ size: 10, contentType: "image/svg+xml" }, "<svg><script/></svg>"),
          "p",
          "a.svg",
          opts,
        )
      ).ok,
    ).toBe(false);
  });
});
