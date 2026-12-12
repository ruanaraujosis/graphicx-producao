import { describe, expect, it } from "vitest";
import { fetchAll } from "./fetch-all";

const source = Array.from({ length: 2500 }, (_, i) => i);
const page = (from: number, to: number) =>
  Promise.resolve({ data: source.slice(from, to + 1), error: null });

describe("fetchAll", () => {
  it("junta as páginas além de 1000 linhas", async () => {
    const r = await fetchAll(page);
    expect(r.data).toHaveLength(2500);
    expect(r.data.at(-1)).toBe(2499);
  });

  it("respeita o máximo", async () => {
    expect((await fetchAll(page, 1500)).data).toHaveLength(1500);
  });

  it("devolve o erro em vez de um arquivo incompleto calado", async () => {
    const r = await fetchAll(() => Promise.resolve({ data: null, error: { message: "x" } }));
    expect(r.error?.message).toBe("x");
  });
});
