import { expect, test, type Browser, type Page } from "@playwright/test";
import { loggedInEnabled, storageStatePath } from "../support/personas";

/**
 * Produção de ponta a ponta (onda 1, PR 1.4): o atendimento cria o pedido, a produção move no
 * quadro (PCP) até a expedição, a OS imprime e a TV da produção abre sem login.
 */
test.skip(!loggedInEnabled(), "Precisa do Supabase local do CI (veja e2e/global-setup.ts).");

async function newOrderWithoutArt(page: Page, customer: string) {
  await page.goto("/pedidos/novo");
  await page.getByLabel("Nome do cliente").fill(customer);
  const product = page.getByRole("combobox", { name: "Adicionar produto" });
  await product.fill("DEMO-CAN-BR-325");
  await page.getByRole("option").first().click();
  const art = page.getByRole("switch", { name: /Precisa de arte/ });
  if (await art.isChecked()) await art.click();
  await page.getByRole("button", { name: "Criar pedido" }).click();
  await expect(page).toHaveURL(/\/pedidos\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Novo", { exact: true }).first()).toBeVisible();
  return page.url();
}

/** Cartão do pedido no quadro; no celular escolhe antes a etapa (uma coluna por vez). */
async function cardIn(page: Page, stage: string, customer: string) {
  // Abaixo de 768px o quadro mostra uma coluna por vez, com o seletor de etapa.
  if ((page.viewportSize()?.width ?? 1280) < 768) {
    const picker = page.getByRole("combobox", { name: "Etapa" });
    await picker.click();
    await page.getByRole("option", { name: new RegExp(`^${stage} \\(`) }).click();
    // O quadro do computador também está na página, escondido: só o cartão visível conta.
    return page.locator("article").filter({ hasText: customer }).filter({ visible: true });
  }
  return page.getByRole("region", { name: stage }).locator("article").filter({ hasText: customer });
}

async function productionPage(browser: Browser) {
  const context = await browser.newContext({ storageState: storageStatePath("producao") });
  return { context, page: await context.newPage() };
}

test("pedido anda no quadro da produção até a expedição", async ({ browser }) => {
  test.setTimeout(90_000);
  const customer = `Producao E2E ${Math.random().toString(36).slice(2, 7)}`;
  const team = await browser.newContext({ storageState: storageStatePath("atendimento") });
  const orderUrl = await newOrderWithoutArt(await team.newPage(), customer);
  await team.close();

  const { context, page } = await productionPage(browser);
  await page.goto("/pcp");
  for (const [from, to] of [
    ["Novo", "Em Impressão"],
    ["Em Impressão", "Acabamento"],
    ["Acabamento", "Expedição"],
  ]) {
    const card = await cardIn(page, from, customer);
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: to }).click();
    await expect(await cardIn(page, to, customer)).toBeVisible();
  }

  // A produção não entrega: a expedição é de outra equipe.
  const done = await cardIn(page, "Expedição", customer);
  await expect(done.getByRole("button", { name: "Enviado" })).toHaveCount(0);

  // O pedido registra cada etapa e a OS abre para imprimir.
  await page.goto(orderUrl);
  await expect(page.getByText("Expedição", { exact: true }).first()).toBeVisible();
  const id = orderUrl.split("/").pop();
  const os = await page.goto(`/imprimir/os/${id}`);
  expect(os?.status() ?? 0).toBeLessThan(400);
  await expect(page.getByText("Ordem de serviço").first()).toBeVisible();
  await expect(page.getByText(customer).first()).toBeVisible();
  await context.close();
});

test("gerente vê as regras de prazo (SLA) da gráfica", async ({ browser }) => {
  const context = await browser.newContext({ storageState: storageStatePath("gerente") });
  const page = await context.newPage();
  const res = await page.goto("/configuracoes/sla");
  expect(res?.status() ?? 0).toBeLessThan(400);
  await expect(page).toHaveURL(/\/configuracoes\/sla$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await context.close();
});

test("TV da produção abre sem login e link inválido avisa", async ({ browser }) => {
  const token = process.env.E2E_TV_TOKEN;
  test.skip(!token, "TV de teste não preparada.");
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  const res = await page.goto(`/tv/${token}`);
  expect(res?.status() ?? 0).toBeLessThan(400);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("TV desligada ou link inválido")).toHaveCount(0);

  await page.goto(`/tv/${"x".repeat(40)}`);
  await expect(page.getByText("TV desligada ou link inválido")).toBeVisible();
  await context.close();
});
