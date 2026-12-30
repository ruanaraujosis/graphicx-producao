import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";
import { loggedInEnabled, storageStatePath } from "../support/personas";

/**
 * Aprovação de arte de ponta a ponta (onda 1, PR 1.3): o cliente envia o arquivo pelo link,
 * a equipe manda a prova, o cliente pede alteração, a equipe manda a v2 e o cliente aprova.
 */
test.skip(!loggedInEnabled(), "Precisa do Supabase local do CI (veja e2e/global-setup.ts).");
test.use({ storageState: storageStatePath("gerente") });

/** PNG válido (cor sólida), gerado na hora: nenhum arquivo de arte vai para o repositório. */
function png(width: number, height: number, rgb: [number, number, number]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 8 bits por canal
  header[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array(width).fill(rgb).flat())]);
  const raw = Buffer.concat(Array(height).fill(row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function sendProof(page: Page, name: string, color: [number, number, number]) {
  // O botão "Enviar prova" abre o seletor de arquivo escondido ao lado dele.
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Enviar prova" }).click();
  await (await chooser).setFiles({ name, mimeType: "image/png", buffer: png(400, 300, color) });
  await expect(page.getByText("Aguardando Aprovação").first()).toBeVisible({ timeout: 30_000 });
}

test("arte: cliente envia arquivo, pede alteração e aprova a v2", async ({ page, browser }) => {
  // Fluxo longo: dois envios de prova com marca d'água e três telas do cliente.
  test.setTimeout(120_000);
  const customer = `Arte E2E ${Math.random().toString(36).slice(2, 7)}`;
  await page.goto("/pedidos/novo");
  await page.getByLabel("Nome do cliente").fill(customer);
  const product = page.getByRole("combobox", { name: "Adicionar produto" });
  await product.fill("DEMO-CV-100");
  await page.getByRole("option").first().click();
  await expect(page.getByRole("switch", { name: /Precisa de arte/ })).toBeChecked();
  await page.getByRole("button", { name: "Criar pedido" }).click();
  await expect(page).toHaveURL(/\/pedidos\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Aguardando Arte").first()).toBeVisible();

  await page.getByRole("button", { name: "Gerar link do cliente" }).click();
  const linkText = page.locator("p.font-mono").filter({ hasText: "/a/" });
  await expect(linkText).toBeVisible();
  const url = (await linkText.innerText()).trim();
  expect(url).toMatch(/\/a\/[A-Za-z0-9_-]+$/);

  // Cliente, sem login: envia o arquivo da arte.
  const client = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const clientPage = await client.newPage();
  await clientPage.goto(url);
  await expect(clientPage.getByRole("heading", { level: 1 })).toBeVisible();
  await clientPage.locator('input[type="file"]').setInputFiles({
    name: "logo-cliente.png",
    mimeType: "image/png",
    buffer: png(64, 64, [0, 90, 200]),
  });
  await clientPage.getByRole("button", { name: "Enviar 1 arquivo(s)" }).click();
  await expect(clientPage.getByText("Arquivo enviado!").first()).toBeVisible({ timeout: 30_000 });

  // Equipe vê o arquivo e manda a prova v1.
  await page.reload();
  await expect(page.getByText("logo-cliente.png").first()).toBeVisible();
  await sendProof(page, "prova-v1.png", [220, 40, 40]);

  // Cliente pede alteração na v1.
  await clientPage.reload();
  await clientPage.getByRole("button", { name: "Pedir alteração" }).click();
  await clientPage.getByLabel("O que precisa mudar?").fill("Aumentar o logo, por favor");
  await clientPage.getByRole("button", { name: "Enviar pedido de alteração" }).click();
  await expect(clientPage.getByRole("button", { name: "Aprovar arte" })).toBeHidden();

  // Equipe vê o pedido de alteração e manda a v2.
  await page.reload();
  await expect(page.getByText("Aumentar o logo, por favor").first()).toBeVisible();
  await sendProof(page, "prova-v2.png", [40, 160, 60]);

  // Cliente aprova a v2.
  await clientPage.reload();
  await clientPage.getByRole("button", { name: "Aprovar arte" }).click();
  const confirm = clientPage.getByRole("dialog", { name: "Aprovar a arte?" });
  await confirm.getByLabel("Seu nome").fill("Cliente do Teste");
  await confirm.getByRole("button", { name: "Confirmar aprovação" }).click();
  await expect(clientPage.getByText("Arte aprovada").first()).toBeVisible();
  await client.close();

  // Equipe vê o pedido aprovado, pronto para a produção.
  await page.reload();
  await expect(page.getByText("Aprovado", { exact: true }).first()).toBeVisible();
});

test("link de arte inválido mostra o aviso, sem erro", async ({ browser }) => {
  const client = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const clientPage = await client.newPage();
  const res = await clientPage.goto("/a/token-que-nao-existe-1234567890abcdef");
  expect(res?.status() ?? 0).toBeLessThan(500);
  await expect(clientPage.getByText("Link inválido ou expirado")).toBeVisible();
  await client.close();
});
