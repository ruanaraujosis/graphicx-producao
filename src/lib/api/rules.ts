import { createHash, createHmac, randomBytes } from "node:crypto";
import { z } from "zod";

/** Escopos de uma chave de API (mesma lista do check em public.api_keys). */
export const API_SCOPES = [
  "pedidos.ler",
  "pedidos.criar",
  "clientes.ler",
  "produtos.ler",
  "estoque.ler",
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const SCOPE_LABELS: Record<ApiScope, string> = {
  "pedidos.ler": "Ler pedidos",
  "pedidos.criar": "Criar pedidos",
  "clientes.ler": "Ler clientes",
  "produtos.ler": "Ler produtos e preços",
  "estoque.ler": "Ler estoque",
};

/** Eventos de webhook (mesma lista do check em public.webhook_endpoints). */
export const WEBHOOK_EVENTS = [
  "pedido.criado",
  "pedido.etapa",
  "arte.respondida",
  "estoque.abaixo_minimo",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const EVENT_LABELS: Record<WebhookEvent, string> = {
  "pedido.criado": "Pedido criado",
  "pedido.etapa": "Pedido mudou de etapa",
  "arte.respondida": "Arte aprovada ou com pedido de alteração",
  "estoque.abaixo_minimo": "Estoque abaixo do mínimo",
};

/** Requisições por minuto por chave. */
export const API_RATE_LIMIT = 60;
/** Limite por origem (várias chaves no mesmo servidor do cliente cabem aqui). */
export const API_IP_RATE_LIMIT = 300;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function randomText(length: number) {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

export function hashApiKey(key: string) {
  return createHash("sha256").update(key).digest("hex");
}

/** Gera a chave (mostrada uma vez), o prefixo visível e o hash guardado. */
export function generateApiKey() {
  const prefix = `gx_${randomText(8)}`;
  const key = `${prefix}_${randomText(32)}`;
  return { key, prefix, hash: hashApiKey(key) };
}

export function generateWebhookSecret() {
  return `whsec_${randomText(40)}`;
}

/** Formato da chave: gx_<8>_<32>. Recusa o resto antes de ir ao banco. */
export function looksLikeApiKey(value: string) {
  return /^gx_[A-Za-z0-9]{8}_[A-Za-z0-9]{32}$/.test(value);
}

/** Lê "Authorization: Bearer <chave>". */
export function bearerToken(header: string | null) {
  const match = /^Bearer\s+(\S+)$/i.exec(header?.trim() ?? "");
  return match ? match[1] : null;
}

/**
 * Assinatura do webhook: HMAC SHA-256 de `${timestamp}.${corpo}` com o segredo.
 * Cabeçalho: `t=<timestamp>,v1=<hex>`.
 */
export function signWebhook(secret: string, timestamp: number, body: string) {
  const v1 = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

// Mesma regra de private.webhook_url_ok (migration 20261219000000): só nomes de domínio
// com terminação alfabética (nenhum IP, em nenhuma notação) e nada de endereços locais
// ou de DNS curinga que apontam para qualquer IP. A resolução do DNS é conferida na entrega.
const WEBHOOK_HOST = /^([a-z0-9-]+\.)+([a-z]{2,63}|xn--[a-z0-9-]+)$/;
const WEBHOOK_BLOCKED =
  /(^|\.)(localhost|local|internal|nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|traefik\.me|1u\.ms)$/;

/**
 * Endereço de webhook aceito: https, domínio público. Devolve o endereço normalizado
 * (o que vai para o banco) ou o motivo da recusa.
 */
export function parseWebhookUrl(raw: string): { url: string } | { error: string } {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { error: "Informe um endereço válido, começando com https://." };
  }
  if (url.protocol !== "https:") return { error: "O endereço precisa começar com https://." };
  if (url.username || url.password) return { error: "Não coloque usuário e senha no endereço." };
  const host = url.hostname.toLowerCase();
  if (!WEBHOOK_HOST.test(host) || WEBHOOK_BLOCKED.test(host)) {
    return { error: "Use um domínio público (endereços IP e locais não são aceitos)." };
  }
  if (url.href.length > 500) return { error: "Endereço muito longo." };
  return { url: url.href };
}

/** Motivo da recusa do endereço de webhook, ou null se aceito. */
export function webhookUrlProblem(raw: string): string | null {
  const r = parseWebhookUrl(raw);
  return "error" in r ? r.error : null;
}

/** Tetos do pedido criado pela API. */
export const API_MAX_ITEM_QUANTITY = 100_000;
export const API_MAX_ORDER_ITEMS = 100;

/** Corpo do POST /api/v1/pedidos. */
export const createOrderSchema = z.object({
  cliente_nome: z.string().trim().min(2, "Informe o nome do cliente.").max(160),
  cliente_telefone: z.string().trim().max(20).optional(),
  canal: z.enum(["balcao", "whatsapp"]).default("balcao"),
  status: z.enum(["orcamento", "novo"]).default("novo"),
  entrega: z.iso.date("Use a data no formato AAAA-MM-DD.").optional(),
  precisa_arte: z.boolean().default(false),
  observacoes: z.string().trim().max(2000).optional(),
  itens: z
    .array(
      z.object({
        sku: z.string().trim().min(2).max(40),
        quantidade: z
          .number()
          .positive()
          .max(API_MAX_ITEM_QUANTITY, "Quantidade máxima por item: 100.000."),
        descricao: z.string().trim().max(300).optional(),
        largura_cm: z.number().positive().max(100_000).optional(),
        altura_cm: z.number().positive().max(100_000).optional(),
        acabamento: z.string().trim().max(200).optional(),
      }),
    )
    .min(1, "Inclua pelo menos um item.")
    .max(API_MAX_ORDER_ITEMS, "Máximo de 100 itens por pedido."),
});
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
