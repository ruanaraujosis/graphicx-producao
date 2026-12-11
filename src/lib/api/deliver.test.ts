import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { postWebhook } = await import("./deliver");
const { safeLookup } = await import("./ssrf");

describe("postWebhook", () => {
  it.each(["https://127.0.0.1/x", "https://[::1]/x", "https://169.254.169.254/latest"])(
    "recusa IP interno literal sem conectar: %s",
    async (url) => {
      const r = await postWebhook(url, {}, "{}", 1000);
      expect(r.status).toBeUndefined();
      expect(r.problem).toMatch(/rede não permitida/);
    },
  );

  it("recusa http", async () => {
    const r = await postWebhook("http://exemplo.com/", {}, "{}", 1000);
    expect(r.problem).toMatch(/https/);
  });

  it("recusa nome que resolve para rede interna", async () => {
    const lookup = safeLookup((_host, cb) => cb(null, [{ address: "10.0.0.5", family: 4 }]));
    const r = await postWebhook("https://interno.exemplo.com/", {}, "{}", 2000, lookup);
    expect(r.problem).toMatch(/rede não permitida/);
    expect(r.status).toBeUndefined();
  });
});
