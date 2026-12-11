import type { LookupAddress } from "node:dns";
import { describe, expect, it } from "vitest";
import { BlockedAddressError, isPublicIp, safeLookup, type Resolver } from "./ssrf";

describe("isPublicIp", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.0.10",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:10.0.0.1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1",
    "ff02::1",
    "64:ff9b::7f00:1",
    "2002:7f00:1::",
    "2001:db8::1",
    "nao-e-ip",
  ])("recusa %s", (ip) => {
    expect(isPublicIp(ip)).toBe(false);
  });

  it.each(["8.8.8.8", "172.32.0.1", "200.147.67.142", "2606:4700:4700::1111", "::ffff:8.8.8.8"])(
    "aceita %s",
    (ip) => {
      expect(isPublicIp(ip)).toBe(true);
    },
  );
});

describe("safeLookup", () => {
  const fixed =
    (addresses: LookupAddress[]): Resolver =>
    (_host, callback) =>
      callback(null, addresses);

  function run(resolver: Resolver, options: { all?: boolean; family?: number } = {}) {
    return new Promise<{ err: unknown; address: unknown }>((resolve) => {
      safeLookup(resolver)(
        "exemplo.com",
        options as never,
        ((err: unknown, address: unknown) => resolve({ err, address })) as never,
      );
    });
  }

  it("recusa se algum endereço é interno (mesmo com outro público)", async () => {
    const r = await run(
      fixed([
        { address: "8.8.8.8", family: 4 },
        { address: "10.0.0.1", family: 4 },
      ]),
    );
    expect(r.err).toBeInstanceOf(BlockedAddressError);
  });

  it("devolve o endereço público", async () => {
    const r = await run(fixed([{ address: "8.8.8.8", family: 4 }]));
    expect(r.err).toBeNull();
    expect(r.address).toBe("8.8.8.8");
  });

  it("com all: devolve a lista", async () => {
    const list = [{ address: "2606:4700:4700::1111", family: 6 }];
    const r = await run(fixed(list), { all: true });
    expect(r.address).toEqual(list);
  });

  it("recusa resposta vazia", async () => {
    const r = await run(fixed([]));
    expect(r.err).toBeInstanceOf(BlockedAddressError);
  });
});
