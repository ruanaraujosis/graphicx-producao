import { expect, test, type Page } from "@playwright/test";
import { loggedInEnabled, passwordOf, storageStatePath } from "../support/personas";

/**
 * Vendas e orçamentos de ponta a ponta (onda 1, PR 1.2): venda no balcão com baixa de estoque e
 * cancelamento; orçamento com proposta enviada e aceita pelo cliente no link público.
 */
test.skip(!loggedInEnabled(), "Precisa do Supabase local do CI (veja e2e/global-setup.ts).");
test.use({ storageState: storageStatePath("gerente") });

const unique = () => Math.random().toString(36).slice(2, 7);

/** Escolhe a primeira forma de pagamento se a gráfica tiver alguma (pode ser obrigatória). */
async function pickPayment(page: Page) {
  const select = page.getByLabel(/^Pagamento/);
  if ((await select.locator("option").count()) > 1) await select.selectOption({ index: 1 });
}

test("venda no balcão: lança, baixa o estoque e pode ser cancelada", async ({ page }) => {
  await page.goto("/vendas/nova");
  const search = page.getByRole("combobox", { name: "Buscar produto" });
  // Leitor de código: SKU exato + Enter adiciona o produto.
  await search.fill("DEMO-CAN-BR-325");
  await search.press("Enter");
  await expect(page.getByText("Caneca personalizada", { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: "Mais um" }).click();
  await expect(page.getByRole("textbox", { name: "Quantidade" })).toHaveValue("2");

  await pickPayment(page);
  await page.getByRole("button", { name: "Finalizar venda" }).click();
  await expect(page.getByText(/Venda #\d+ lançada/).first()).toBeVisible();
  await expect(page.getByText(/R\$\s?79,80/).first()).toBeVisible();
  await expect(page.getByText(/estoque baixado/).first()).toBeVisible();

  await page.getByRole("link", { name: "Ver venda" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Pedido");
  await expect(page.getByText("Caneca", { exact: false }).first()).toBeVisible();

  // Cancelar pede motivo e a senha de quem cancela.
  await page.getByRole("button", { name: "Cancelar venda" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancelar venda" });
  await dialog.getByLabel("Motivo").fill("Teste automático de cancelamento");
  await dialog.getByLabel("Sua senha (confirmação)").fill(passwordOf("gerente"));
  await dialog.getByRole("button", { name: "Cancelar venda" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/^Cancelado:/).first()).toBeVisible();
});

test("orçamento: proposta enviada e aceita pelo cliente vira pedido", async ({ page, browser }) => {
  const customer = `Cliente E2E ${unique()}`;
  await page.goto("/pedidos/novo");
  await page.getByLabel("Nome do cliente").fill(customer);
  const product = page.getByRole("combobox", { name: "Adicionar produto" });
  await product.fill("DEMO-CV-100");
  await page.getByRole("option").first().click();
  await expect(page.getByText(/Item 1 · DEMO-CV-100-4X0/)).toBeVisible();

  await page.getByRole("switch", { name: "Salvar como orçamento" }).click();
  await page.getByRole("button", { name: "Criar orçamento" }).click();
  await expect(page).toHaveURL(/\/pedidos\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(customer);
  await expect(page.getByText("Orçamento", { exact: true }).first()).toBeVisible();

  // Validade de uma semana, se ainda não houver; depois envia a proposta.
  const validity = page.getByLabel("Validade");
  if (!(await validity.inputValue())) {
    const week = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    await validity.fill(week);
  }
  const save = page.getByRole("button", { name: "Salvar validade e condições" });
  if (await save.isVisible()) {
    await save.click();
    await expect(save).toBeHidden();
  }
  await page.getByRole("button", { name: "Enviar proposta" }).click();
  const linkText = page.locator("p.font-mono").filter({ hasText: "/p/" });
  await expect(linkText).toBeVisible();
  const url = (await linkText.innerText()).trim();
  expect(url).toMatch(/\/p\/[A-Za-z0-9_-]+$/);

  // O cliente abre o link sem login e aceita.
  const client = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const clientPage = await client.newPage();
  await clientPage.goto(url);
  await expect(
    clientPage.getByText(customer.split(" ")[0], { exact: false }).first(),
  ).toBeVisible();
  await clientPage.getByRole("button", { name: "Aceitar proposta" }).click();
  const confirm = clientPage.getByRole("dialog", { name: "Aceitar a proposta?" });
  await confirm.getByLabel("Seu nome").fill("Cliente do Teste");
  await confirm.getByRole("button", { name: "Confirmar aceite" }).click();
  await expect(clientPage.getByText("Proposta aceita").first()).toBeVisible();
  await client.close();

  // A equipe vê o orçamento virar pedido (com arte, vai para Aguardando Arte).
  await page.reload();
  await expect(page.getByText("Aguardando Arte").first()).toBeVisible();
  await expect(page.getByText(/Proposta v1 aceita por Cliente do Teste/).first()).toBeVisible();
});

test("desconto acima do limite pede a liberação do gerente; devolução parcial", async ({
  page,
}) => {
  await page.goto("/vendas/nova");
  const search = page.getByRole("combobox", { name: "Buscar produto" });
  await search.fill("DEMO-CAN-BR-325");
  await search.press("Enter");
  await page.getByRole("button", { name: "Mais um" }).click();

  // R$ 16,00 em R$ 79,80 passa dos 15% do vendedor e fica dentro dos 30% com liberação.
  await page.getByLabel("Desconto (R$)").fill("16,00");
  await page.getByRole("button", { name: "Pedir liberação do gerente" }).click();
  const dialog = page.getByRole("dialog", { name: "Liberação do gerente" });
  await dialog.getByLabel("E-mail ou usuário do gerente").fill("gil.gerente");
  await dialog.getByLabel("Senha do gerente").fill(passwordOf("gerente"));
  await dialog.getByRole("button", { name: "Liberar desconto" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Liberado por Gil Gerente/)).toBeVisible();

  await pickPayment(page);
  await page.getByRole("button", { name: "Finalizar venda" }).click();
  await expect(page.getByText(/Venda #\d+ lançada/).first()).toBeVisible();
  await expect(page.getByText(/R\$\s?63,80/).first()).toBeVisible();

  // Devolve 1 das 2 canecas.
  await page.getByRole("link", { name: "Ver venda" }).click();
  await page.getByRole("button", { name: "Devolver itens" }).click();
  const ret = page.getByRole("dialog", { name: "Devolução" });
  await ret.getByRole("textbox").first().fill("1");
  await ret.getByLabel("Motivo").fill("Teste automático de devolução");
  await ret.getByLabel("Sua senha (confirmação)").fill(passwordOf("gerente"));
  await ret.getByRole("button", { name: "Registrar devolução" }).click();
  await expect(ret).toBeHidden();
  await expect(page.getByText("Devolução registrada", { exact: false }).first()).toBeVisible();
});
