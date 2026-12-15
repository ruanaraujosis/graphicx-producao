import { describe, expect, it } from "vitest";
import { expandPermissions } from "@/lib/auth/permissions";
import { canSeeCosts } from "./costs-visibility";

describe("canSeeCosts", () => {
  it("libera financeiro.ver e cadastros.gerenciar", () => {
    expect(canSeeCosts(["financeiro.ver"])).toBe(true);
    expect(canSeeCosts(["cadastros.gerenciar"])).toBe(true);
    expect(canSeeCosts(expandPermissions(["financeiro.gerenciar"]))).toBe(true);
  });

  it("nega quem só vê cadastros, estoque, PCP ou expedição", () => {
    expect(canSeeCosts(["cadastros.ver", "estoque.ver", "pcp.ver", "expedicao.ver"])).toBe(false);
    expect(canSeeCosts(["estoque.gerenciar"])).toBe(false);
    expect(canSeeCosts([])).toBe(false);
    expect(canSeeCosts(null)).toBe(false);
    expect(canSeeCosts(undefined)).toBe(false);
  });
});
