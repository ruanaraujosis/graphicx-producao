import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { isIP, type LookupFunction } from "node:net";

/**
 * Proteção contra SSRF nas entregas de webhook: o endereço cadastrado pode apontar
 * (por DNS) para a rede interna. Só IPs públicos de unicast são aceitos.
 */

function ipv4ToInt(ip: string) {
  return ip.split(".").reduce((acc, part) => acc * 256 + Number(part), 0);
}

const IPV4_BLOCKED: [string, number][] = [
  ["0.0.0.0", 8], // "esta rede"
  ["10.0.0.0", 8], // privada
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8], // loopback
  ["169.254.0.0", 16], // link-local (metadados de nuvem)
  ["172.16.0.0", 12], // privada
  ["192.0.0.0", 24], // IETF
  ["192.0.2.0", 24], // documentação
  ["192.88.99.0", 24], // 6to4 relay
  ["192.168.0.0", 16], // privada
  ["198.18.0.0", 15], // testes
  ["198.51.100.0", 24], // documentação
  ["203.0.113.0", 24], // documentação
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reservada e broadcast
];

function isPublicIpv4(ip: string) {
  const value = ipv4ToInt(ip);
  return !IPV4_BLOCKED.some(([base, bits]) => {
    const size = 2 ** (32 - bits);
    const start = ipv4ToInt(base);
    return value >= start && value < start + size;
  });
}

/** IPv6 em 8 grupos de 16 bits (aceita "::" e IPv4 no final). */
function ipv6Groups(ip: string): number[] {
  let text = ip.toLowerCase().split("%")[0];
  const v4 = text.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const n = ipv4ToInt(v4[1]);
    text = text.slice(0, -v4[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail !== undefined && tail !== "" ? tail.split(":") : [];
  const fill = tail === undefined ? [] : Array(8 - left.length - right.length).fill("0");
  return [...left, ...fill, ...right].map((g) => parseInt(g, 16));
}

function isPublicIpv6(ip: string) {
  const g = ipv6Groups(ip);
  if (g.length !== 8 || g.some((n) => Number.isNaN(n))) return false;
  const embeddedV4 = `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`;
  const zeroPrefix = (count: number) => g.slice(0, count).every((n) => n === 0);

  if (g.every((n) => n === 0)) return false; // ::
  if (zeroPrefix(7) && g[7] === 1) return false; // ::1
  if (zeroPrefix(5) && g[5] === 0xffff) return isPublicIpv4(embeddedV4); // ::ffff:a.b.c.d
  if (zeroPrefix(6)) return false; // ::a.b.c.d (obsoleto)
  if (g[0] === 0x64 && g[1] === 0xff9b) return false; // NAT64
  if (g[0] === 0x100 && zeroPrefix(4)) return false; // descarte
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentação
  if (g[0] === 0x2001 && g[1] < 0x200) return false; // Teredo e IETF
  if (g[0] === 0x2002) return false; // 6to4 (carrega IPv4 qualquer)
  if ((g[0] & 0xfe00) === 0xfc00) return false; // única local
  if ((g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return false; // link/site-local
  if ((g[0] & 0xff00) === 0xff00) return false; // multicast
  return true;
}

/** O IP é público (pode receber webhook)? Texto que não é IP conta como não público. */
export function isPublicIp(ip: string) {
  const version = isIP(ip.split("%")[0]);
  if (version === 4) return isPublicIpv4(ip);
  if (version === 6) return isPublicIpv6(ip);
  return false;
}

export class BlockedAddressError extends Error {
  constructor() {
    super("O endereço do destino resolve para uma rede não permitida.");
    this.name = "BlockedAddressError";
  }
}

export type Resolver = (
  hostname: string,
  callback: (err: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void,
) => void;

const systemResolver: Resolver = (hostname, callback) =>
  dnsLookup(hostname, { all: true, verbatim: true }, callback);

/**
 * Lookup usado na própria conexão: resolve o nome e recusa se QUALQUER endereço não
 * for público. Como a conferência acontece na hora de conectar, não há janela para
 * o DNS mudar entre a checagem e a conexão (DNS rebinding).
 */
export function safeLookup(resolve: Resolver = systemResolver): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname, (err, addresses) => {
      if (err) return callback(err, "", 4);
      if (addresses.length === 0 || addresses.some((a) => !isPublicIp(a.address))) {
        return callback(new BlockedAddressError() as NodeJS.ErrnoException, "", 4);
      }
      const wanted = options.family === 4 || options.family === 6 ? options.family : 0;
      const usable = wanted ? addresses.filter((a) => a.family === wanted) : addresses;
      if (usable.length === 0) return callback(new BlockedAddressError(), "", 4);
      if (options.all) {
        return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, usable);
      }
      callback(null, usable[0].address, usable[0].family);
    });
  };
}
