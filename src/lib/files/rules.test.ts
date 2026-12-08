import { describe, expect, it } from "vitest";
import { fileProblem, filePath, fileTypeOf, formatBytes, isFilePathOf, parseTags } from "./rules";

const ORG = "10000000-0000-0000-0000-000000000001";

describe("arquivos da gráfica", () => {
  it("aceita os formatos de arte e recusa os outros", () => {
    expect(fileTypeOf("Logo Final.CDR")).toBe("vetor");
    expect(fileTypeOf("foto.jpeg")).toBe("imagem");
    expect(fileTypeOf("pacote.zip")).toBe("compactado");
    expect(fileProblem("script.exe", 10)).toMatch(/Formato/);
    expect(fileProblem("arte.pdf", 51 * 1024 * 1024)).toMatch(/50 MB/);
    expect(fileProblem("arte.pdf", 1000)).toBeNull();
  });

  it("monta o caminho na pasta da gráfica e confere de quem é", () => {
    const path = filePath(ORG, "Cartão de Visita.pdf");
    expect(path).toMatch(new RegExp(`^${ORG}/[0-9a-f-]{36}-cartao-de-visita\\.pdf$`));
    expect(isFilePathOf(path, ORG)).toBe(true);
    expect(isFilePathOf(`${ORG}/../outra/x.pdf`, ORG)).toBe(false);
    expect(isFilePathOf("outra/x.pdf", ORG)).toBe(false);
  });

  it("normaliza as etiquetas", () => {
    expect(parseTags(" Logo,  cliente VIP , logo,,")).toEqual(["logo", "cliente vip"]);
    expect(parseTags(Array.from({ length: 12 }, (_, i) => `t${i}`))).toHaveLength(10);
  });

  it("mostra o tamanho legível", () => {
    expect(formatBytes(500)).toBe("500 B");
    expect(formatBytes(1536).replace(/\s/g, " ")).toBe("1,5 KB");
    expect(formatBytes(50 * 1024 * 1024).replace(/\s/g, " ")).toBe("50 MB");
  });
});
