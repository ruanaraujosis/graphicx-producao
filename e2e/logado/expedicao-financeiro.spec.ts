import { expect, test, type Browser, type Page } from "@playwright/test";
import { loggedInEnabled, storageStatePath, type PersonaKey } from "../support/personas";

/**
 * Expedição e financeiro de ponta a ponta (onda 1, PR 1.6): o pedido sai da produção, a
 * expedição imprime a etiqueta, envia e entrega, e o financeiro (que entra com MFA) dá baixa
 * no recebimento. Também lança e recebe uma conta avulsa.
 */
test.skip(!loggedInEnabled(), "Precisa do Supabase local do CI (veja e2e/global-setup.ts).");

async function as(browser: Browser, persona: PersonaKey) {
  const context = await browser.newContext({ storageState: storageStatePath(persona) });
  return { context, page: await context.newPage() };
}

async function advance(page: Page, to: string) {
  await page.getByRole("button", { name: `Avançar: ${to}` }).click();
  await expect(page.getByText(`Pedido em ${to}.`).first()).toBeVisible();
}

/** Linha (tabela ou cartão, a que estiver na tela) de uma conta a receber. */
function receivable(page: Page, description: string) {
  return page
    .locator("tr, li, article")
    .filter({ hasText: description })
    .filter({ visible: true })
    .last();
}

async function settle(page: Page, description: string) {
  await page
    .getByRole("button", { name: `Ações de ${description}`, exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Registrar recebimento" }).click();
  const dialog = page.getByRole("dialog", { name: "Registrar recebimento" });
  await dialog.getByRole("button", { name: "Registrar" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Recebimento registrado.").first()).toBeVisible();
}

test("pedido vai da produção à entrega e o financeiro recebe", async ({ browser }) => {
  test.setTimeout(120_000);
  const customer = `Entrega E2E ${Math.random().toString(36).slice(2, 7)}`;

  // Gerente: pedido sem arte, da produção até a expedição.
  const manager = await as(browser, "gerente");
  await manager.page.goto("/pedidos/novo");
  await manager.page.getByLabel("Nome do cliente").fill(customer);
  await manager.page.getByRole("combobox", { name: "Adicionar produto" }).fill("DEMO-CHAV-5X5");
  await manager.page.getByRole("option").first().click();
  const art = manager.page.getByRole("switch", { name: /Precisa de arte/ });
  if (await art.isChecked()) await art.click();
  await manager.page.getByRole("button", { name: "Criar pedido" }).click();
  await expect(manager.page).toHaveURL(/\/pedidos\/[0-9a-f-]{36}$/);
  const orderUrl = manager.page.url();
  const heading = await manager.page.getByRole("heading", { level: 1 }).innerText();
  const number = heading.match(/#(\d+)/)?.[1];
  expect(number).toBeTruthy();
  for (const to of ["Em Impressão", "Acabamento", "Expedição"]) await advance(manager.page, to);
  await manager.context.close();

  // Expedição: vê o pedido na fila, imprime a etiqueta, envia e entrega.
  const shipping = await as(browser, "expedicao");
  await shipping.page.goto("/expedicao");
  await expect(shipping.page.getByText(customer).first()).toBeVisible();
  await shipping.page.getByLabel(`Selecionar pedido #${number}`).check();
  const label = shipping.page.getByRole("link", { name: /Etiquetas de envio \(1\)/ });
  const href = await label.getAttribute("href");
  expect(href).toContain("/imprimir/envio?ids=");
  const print = await shipping.page.goto(href!);
  expect(print?.status() ?? 0).toBeLessThan(400);
  await expect(shipping.page.getByText(customer).first()).toBeVisible();

  await shipping.page.goto(orderUrl);
  await advance(shipping.page, "Enviado");
  await advance(shipping.page, "Entregue");
  await shipping.context.close();

  // Financeiro (com MFA): a conta do pedido está em aberto e recebe a baixa.
  const finance = await as(browser, "financeiro");
  // Busca pelo cliente (único): a lista tem as contas de todos os testes.
  const search = encodeURIComponent(customer);
  await finance.page.goto(`/financeiro/receber?q=${search}`);
  await expect(finance.page).toHaveURL(/\/financeiro\/receber/);
  await expect(receivable(finance.page, customer)).toContainText("Em aberto");
  await settle(finance.page, `Pedido #${number}`);
  await finance.page.goto(`/financeiro/receber?ver=recebidas&q=${search}`);
  await expect(receivable(finance.page, customer)).toContainText("Recebido");
  await finance.context.close();
});

test("financeiro lança uma conta avulsa e registra o recebimento", async ({ browser }) => {
  const description = `Serviço E2E ${Math.random().toString(36).slice(2, 7)}`;
  const finance = await as(browser, "financeiro");
  const page = finance.page;
  await page.goto("/financeiro/receber");
  await page.getByRole("button", { name: "Nova conta" }).click();
  const dialog = page.getByRole("dialog", { name: "Nova conta a receber" });
  await dialog.getByLabel("Descrição").fill(description);
  await dialog.getByLabel("Valor (R$)").fill("150,00");
  await dialog.getByRole("button", { name: "Lançar" }).click();
  await expect(dialog).toBeHidden();
  await page.goto(`/financeiro/receber?q=${encodeURIComponent(description)}`);
  await expect(receivable(page, description)).toContainText("Em aberto");
  await settle(page, description);
  // A lista padrão mostra só as abertas: a recebida aparece no filtro "recebidas".
  await page.goto(`/financeiro/receber?ver=recebidas&q=${encodeURIComponent(description)}`);
  await expect(receivable(page, description)).toContainText("Recebido");
  await finance.context.close();
});

test("expedição não lança no financeiro", async ({ browser }) => {
  const shipping = await as(browser, "expedicao");
  await shipping.page.goto("/financeiro/receber");
  await expect(shipping.page).toHaveURL(/\/inicio/);
  await shipping.context.close();
});
