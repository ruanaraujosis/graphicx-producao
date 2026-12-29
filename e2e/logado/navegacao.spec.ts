import { expect, test, type Page } from "@playwright/test";
import { loggedInEnabled, storageStatePath } from "../support/personas";

/**
 * Base dos E2E logados (onda 1 do plano de uso real): cada pessoa entra, vê o menu do seu
 * perfil e as telas centrais abrem sem erro. Os fluxos completos vêm nos testes de cada módulo.
 */
test.skip(!loggedInEnabled(), "Precisa do Supabase local do CI (veja e2e/global-setup.ts).");

const ERROR_TITLE = "Não foi possível carregar esta tela";

async function expectScreenOk(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status(), `${path} respondeu com erro`).toBeLessThan(400);
  await expect(page).not.toHaveURL(/\/login|\/sem-acesso/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(ERROR_TITLE)).toHaveCount(0);
}

test.describe("gerente", () => {
  test.use({ storageState: storageStatePath("gerente") });

  test("entra direto na gráfica e é cumprimentado pelo nome", async ({ page }) => {
    await page.goto("/inicio");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Gil");
  });

  for (const path of [
    "/pedidos",
    "/vendas",
    "/artes",
    "/pcp",
    "/estoque",
    "/estoque/movimentacoes",
    "/expedicao",
    "/cadastros/clientes",
    "/cadastros/produtos",
    "/financeiro",
    "/relatorios",
    "/arquivos",
  ]) {
    test(`a tela ${path} abre sem erro`, async ({ page }) => {
      await expectScreenOk(page, path);
    });
  }
});

test.describe("atendimento", () => {
  test.use({ storageState: storageStatePath("atendimento") });

  test("vê pedidos e não vê o financeiro", async ({ page }) => {
    await expectScreenOk(page, "/pedidos");
    // Sem permissão, a tela manda de volta ao Início.
    await page.goto("/financeiro");
    await expect(page).toHaveURL(/\/inicio/);
  });
});

test.describe("produção", () => {
  test.use({ storageState: storageStatePath("producao") });

  test("vê o quadro da produção e não vê o financeiro", async ({ page }) => {
    await expectScreenOk(page, "/pcp");
    // Vendas abre com pedidos.ver (venda também é pedido); o financeiro, não.
    await page.goto("/financeiro");
    await expect(page).toHaveURL(/\/inicio/);
  });
});
