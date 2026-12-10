// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ShopeeError } from "./client";
import type { ShopeeConfig } from "./config";
import { isMissingInvoice, uploadInvoiceXml } from "./invoices";

const config: ShopeeConfig = {
  partnerId: 1000001,
  partnerKey: "chave-de-teste-nao-real",
  host: "https://shopee.test",
  sandbox: true,
};
const shop = { shopId: 555, accessToken: "tok" };

describe("nota fiscal na Shopee", () => {
  it("envia o XML como arquivo do pedido", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ error: "", message: "", request_id: "r1" }),
    ) as unknown as typeof fetch;
    const xml = new TextEncoder().encode("<nfeProc/>");
    await uploadInvoiceXml(config, shop, "SN1", xml, "nota.xml", { fetchImpl });

    const [url, init] = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(String(url)).toContain("/api/v2/order/upload_invoice_doc?");
    expect(String(url)).toContain("shop_id=555");
    expect(init.method).toBe("POST");
    const form = init.body as FormData;
    expect(form.get("order_sn")).toBe("SN1");
    expect(form.get("file_type")).toBe("4");
    const file = form.get("file") as File;
    expect(file.name).toBe("nota.xml");
    expect(await file.text()).toBe("<nfeProc/>");
  });

  it("repassa o erro da Shopee", async () => {
    const fetchImpl = vi.fn(async () =>
      Response.json({ error: "order.upload_invoice_error", message: "File error." }),
    ) as unknown as typeof fetch;
    await expect(
      uploadInvoiceXml(config, shop, "SN1", new Uint8Array(), "n.xml", { fetchImpl }),
    ).rejects.toThrow("File error.");
  });

  it("reconhece o bloqueio por falta de nota", () => {
    expect(
      isMissingInvoice(
        new ShopeeError("Pending invoice data", "logistics.lack_of_invoice_data", 200, null),
      ),
    ).toBe(true);
    expect(isMissingInvoice(new ShopeeError("x", "logistics.error_param", 200, null))).toBe(false);
    expect(isMissingInvoice(new Error("lack_of_invoice_data"))).toBe(false);
  });
});
