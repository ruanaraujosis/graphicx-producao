import { createHmac } from "node:crypto";

/**
 * Código de 6 dígitos de um app autenticador (TOTP, RFC 6238: SHA-1, 30 s), só para a pessoa
 * de teste com MFA. O segredo vem do cadastro do fator no Supabase local e fica só na memória.
 */
function base32(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.replace(/=+$/, "").toUpperCase()) {
    const value = alphabet.indexOf(char);
    if (value < 0) throw new Error("Segredo TOTP inválido.");
    bits += value.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}

export function totpWindow(now = Date.now()) {
  return Math.floor(now / 1000 / 30);
}

export function totp(secret: string, window = totpWindow()) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(window));
  const hash = createHmac("sha1", base32(secret)).update(counter).digest();
  const offset = hash[hash.length - 1] & 0x0f;
  const code = (hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, "0");
}

/** Espera a próxima janela de 30 s: um código já usado pode ser recusado. */
export async function freshTotp(secret: string, usedWindow: number | null) {
  while (usedWindow !== null && totpWindow() <= usedWindow) {
    await new Promise((r) => setTimeout(r, 1000));
  }
  const window = totpWindow();
  return { code: totp(secret, window), window };
}
