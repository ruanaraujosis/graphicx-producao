import { type CallLog, type ShopCredentials, ShopeeError, shopeeRequest } from "./client";
import type { ShopeeConfig } from "./config";

type Opts = { onLog?: (l: CallLog) => void; fetchImpl?: typeof fetch; now?: () => number };

/** `file_type` da Shopee: 4 = XML (o formato que a Shopee Brasil confere com a SEFAZ). */
const FILE_TYPE_XML = 4;

/**
 * Envia a NF-e autorizada (XML) para o pedido. Sem a nota, a Shopee Brasil não libera
 * a etiqueta (`logistics.lack_of_invoice_data`).
 */
export async function uploadInvoiceXml(
  config: ShopeeConfig,
  shop: ShopCredentials,
  orderSn: string,
  xml: Uint8Array,
  fileName: string,
  opts: Opts = {},
) {
  const form = new FormData();
  form.append("order_sn", orderSn);
  form.append("file_type", String(FILE_TYPE_XML));
  form.append("file", new Blob([xml as BlobPart], { type: "application/xml" }), fileName);
  await shopeeRequest({
    config,
    path: "/api/v2/order/upload_invoice_doc",
    method: "POST",
    shop,
    form,
    ...opts,
  });
}

/** A Shopee recusou organizar o envio porque falta a nota (ou a SEFAZ a recusou). */
export function isMissingInvoice(e: unknown) {
  return e instanceof ShopeeError && /lack_of_invoice_data/i.test(e.code);
}
