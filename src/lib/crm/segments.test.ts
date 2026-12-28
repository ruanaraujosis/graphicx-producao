import { describe, expect, it } from "vitest";
import {
  filtersFromParams,
  filtersToQuery,
  segmentFiltersSchema,
  type SegmentFilters,
} from "./segments";

describe("filtros de segmento", () => {
  it("lê a URL e ignora campos vazios", () => {
    const r = filtersFromParams({
      dias: "90",
      etiquetas: "VIP, atacado,vip",
      min: "1.500,50",
      cidade: "  ",
      canal: "whatsapp",
      consent: "aceita",
      inativos: "1",
    });
    expect(r).toEqual({
      ok: true,
      filters: {
        inactive_days_min: 90,
        tags: ["vip", "atacado"],
        total_min: 1500.5,
        consent_channel: "whatsapp",
        consent_status: "aceita",
        include_inactive: true,
      },
    });
  });

  it("recusa valor inválido em vez de ignorar", () => {
    expect(filtersFromParams({ dias: "abc" }).ok).toBe(false);
    expect(filtersFromParams({ de: "2026-02-30" }).ok).toBe(false);
    expect(filtersFromParams({ resp: "fulano" }).ok).toBe(false);
    expect(filtersFromParams({ canal: "whatsapp" }).ok).toBe(false);
    expect(filtersFromParams({ min: "500", max: "100" }).ok).toBe(false);
    expect(filtersFromParams({ de: "2026-05-01", ate: "2026-04-01" }).ok).toBe(false);
  });

  it("volta para a URL sem perder nada", () => {
    const filters: SegmentFilters = {
      first_purchase_from: "2026-01-01",
      owner: "nenhum",
      tags: ["vip"],
      include_inactive: true,
    };
    const q = filtersToQuery(filters);
    expect(filtersFromParams(Object.fromEntries(new URLSearchParams(q)))).toEqual({
      ok: true,
      filters,
    });
  });

  it("lê o rótulo RFV e recusa um desconhecido", () => {
    expect(filtersFromParams({ rfv: "em_risco" })).toEqual({
      ok: true,
      filters: { rfv_label: "em_risco" },
    });
    expect(filtersFromParams({ rfv: "sem_compras" }).ok).toBe(true);
    expect(filtersFromParams({ rfv: "vip" }).ok).toBe(false);
  });

  it("não aceita chave que o banco não conhece", () => {
    expect(segmentFiltersSchema.safeParse({ senha: "x" }).success).toBe(false);
  });
});
