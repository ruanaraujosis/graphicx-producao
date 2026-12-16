"use server";

import { discardStoredObject } from "@/lib/files/stored-object";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { requireOrg } from "@/lib/auth/dal";
import { dbErrorMessage, type ActionResult } from "@/lib/crud";
import { NFE_XML_MAX_BYTES, parseNfeXml } from "@/lib/fiscal/nfe-xml";
import { formatCurrency } from "@/lib/format";
import { admin } from "@/lib/marketplaces/store";
import { processJobs } from "@/lib/marketplaces/worker";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;
const BUCKET = "notas-fiscais";

/**
 * Anexa ao pedido da Shopee o XML da NF-e autorizada (emitida fora do GraphicX) e
 * coloca o envio à Shopee na fila. O GraphicX não emite a nota.
 */
export async function attachInvoice(orderId: string, form: FormData): Promise<ActionResult> {
  const { membership } = await requireOrg("nfe.gerenciar");
  if (!UUID.test(orderId)) return { ok: false, error: "Pedido inválido." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, error: "Escolha o arquivo XML da nota." };
  if (!/\.xml$/i.test(file.name))
    return { ok: false, error: "Envie o arquivo XML da nota (não o PDF do DANFE)." };
  if (file.size > NFE_XML_MAX_BYTES)
    return { ok: false, error: "O arquivo passa de 1 MB, o limite da Shopee." };

  const supabase = await createClient();
  const orgId = membership.organizationId;
  const [{ data: order }, { data: org }, { data: current }] = await Promise.all([
    supabase
      .from("orders")
      .select("id, channel, shop_id, external_id, status, total")
      .eq("id", orderId)
      .eq("organization_id", orgId)
      .maybeSingle(),
    supabase.from("organizations").select("document").eq("id", orgId).maybeSingle(),
    supabase
      .from("order_invoices")
      .select("id, status, storage_path")
      .eq("order_id", orderId)
      .maybeSingle(),
  ]);
  if (!order) return { ok: false, error: "Pedido não encontrado." };
  if (order.channel !== "shopee" || !order.shop_id || !order.external_id)
    return { ok: false, error: "Por enquanto a nota só é anexada a pedidos da Shopee." };
  if (order.status === "cancelado") return { ok: false, error: "O pedido está cancelado." };
  if (current?.status === "enviada")
    return { ok: false, error: "A nota deste pedido já foi enviada à Shopee." };

  const companyDocument = (org?.document ?? "").replace(/\D/g, "");
  if (companyDocument.length !== 14)
    return {
      ok: false,
      error: "Cadastre o CNPJ da gráfica em Configurações › Empresa antes de anexar notas.",
    };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = parseNfeXml(new TextDecoder("utf-8").decode(bytes));
  if (!parsed.ok) return { ok: false, error: parsed.error };
  const nfe = parsed.nfe;
  if (nfe.issuerDocument !== companyDocument)
    return { ok: false, error: "A nota foi emitida por outro CNPJ, não pelo da gráfica." };

  const path = `${orgId}/${order.id}/NFe${nfe.accessKey}.xml`;
  const { error: upErr } = await supabase.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType: "application/xml", upsert: true });
  if (upErr) return { ok: false, error: "Não foi possível guardar o arquivo da nota." };

  const { error } = await supabase.from("order_invoices").upsert(
    {
      organization_id: orgId,
      order_id: order.id,
      access_key: nfe.accessKey,
      number: nfe.number,
      series: nfe.series,
      issued_at: nfe.issuedAt,
      total: nfe.total,
      issuer_document: nfe.issuerDocument,
      storage_path: path,
      status: "enviando",
      sent_at: null,
      error: null,
    },
    { onConflict: "order_id" },
  );
  if (error) {
    await discardStoredObject(supabase.storage.from(BUCKET), path);
    return {
      ok: false,
      error:
        error.code === "23505"
          ? "Esta nota já está anexada a outro pedido."
          : dbErrorMessage(error, { fallback: "Não foi possível anexar a nota." }),
    };
  }
  if (current?.storage_path && current.storage_path !== path)
    await discardStoredObject(supabase.storage.from(BUCKET), current.storage_path);

  // Fila da integração (mesmo caminho do organizar envio): repete se a Shopee falhar.
  const { error: queueErr } = await admin().rpc("marketplace_enqueue", {
    p_shop: order.shop_id,
    p_kind: "invoice.upload",
    p_payload: { order_id: order.id },
    p_dedupe: `invoice:${order.id}`,
  });
  if (queueErr) {
    // Sem tarefa na fila, "enviando" travaria a nota: marca erro para anexar de novo.
    const message = "Não foi possível enfileirar o envio da nota à Shopee. Anexe de novo.";
    const { error: undoErr } = await supabase
      .from("order_invoices")
      .update({ status: "erro", error: message })
      .eq("order_id", order.id);
    if (undoErr)
      console.error("[nota] não foi possível desfazer enviando", {
        orderId: order.id,
        error: undoErr.message,
      });
    revalidatePath(`/pedidos/${order.id}`);
    return { ok: false, error: message };
  }
  after(() => processJobs(10).catch(() => undefined));
  revalidatePath(`/pedidos/${order.id}`);

  const diff = Math.abs(nfe.total - Number(order.total));
  return {
    ok: true,
    message:
      `Nota ${nfe.number} anexada. Enviando à Shopee; atualize em instantes.` +
      (diff > 0.01
        ? ` Atenção: o valor da nota (${formatCurrency(nfe.total)}) é diferente do pedido (${formatCurrency(Number(order.total))}).`
        : ""),
  };
}
