import { expect, test, type Page } from "@playwright/test";
import { loggedInEnabled, storageStatePath } from "../support/personas";

/**
 * Movimentação de estoque de ponta a ponta (onda 1, PR 1.5): entrada com custo, perda,
 * inventário e baixa pela ficha técnica, conferindo o saldo exato a cada passo.
 */
test.skip(!loggedInEnabled(), "Precisa do Supabase local do CI (veja e2e/global-setup.ts).");
test.use({ storageState: storageStatePath("gerente") });

/** Computador e celular rodam juntos: cada um mexe num insumo que nenhum outro teste usa. */
const CASES = {
  desktop: { material: "Lona 440 g", variant: "DEMO-BAN-60X90", perUnit: 0.54 },
  celular: { material: "Vinil adesivo branco", variant: "DEMO-ADES-5CM-10", perUnit: 0.03 },
} as const;

const fmt = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
const round3 = (n: number) => Math.round(n * 1000) / 1000;

async function pickOption(page: Page, label: string, text: string) {
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(label, { exact: true }).fill(text);
  await page.getByRole("option").filter({ hasText: text }).first().click();
}

/** Lê o saldo pelo Inventário (a prévia mostra o saldo atual) e fecha sem ajustar. */
async function balance(page: Page, material: string) {
  await page.getByRole("button", { name: "Inventário" }).click();
  await pickOption(page, "Item", material);
  const text = await page.getByText(/^Saldo atual:/).innerText();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  return Number(text.replace(/[^\d,]/g, "").replace(",", "."));
}

async function move(
  page: Page,
  material: string,
  type: string,
  qty: string,
  extra?: () => Promise<void>,
) {
  await page.getByRole("button", { name: "Lançar movimentação" }).click();
  const dialog = page.getByRole("dialog", { name: "Lançar movimentação" });
  await pickOption(page, "Item", material);
  await dialog.getByLabel("Tipo").click();
  await page.getByRole("option", { name: type, exact: true }).click();
  await dialog.getByLabel("Quantidade", { exact: true }).fill(qty);
  await extra?.();
  await dialog.getByLabel("Motivo / observação").fill(`E2E ${type}`);
  await dialog.getByRole("button", { name: "Lançar" }).click();
  await expect(dialog).toBeHidden();
}

test("estoque: entrada, perda, inventário e baixa pela ficha técnica", async ({ page }, info) => {
  test.setTimeout(90_000);
  const c = CASES[info.project.name as keyof typeof CASES] ?? CASES.desktop;
  await page.goto("/estoque");
  const start = await balance(page, c.material);

  // Entrada de 10 com custo: soma ao saldo.
  await move(page, c.material, "Entrada (compra)", "10", async () => {
    await page.getByRole("dialog").getByLabel("Custo unitário (R$)").fill("20");
  });
  expect(await balance(page, c.material)).toBe(round3(start + 10));

  // Perda de 2: tira do saldo.
  await move(page, c.material, "Perda", "2");
  const afterLoss = round3(start + 8);
  expect(await balance(page, c.material)).toBe(afterLoss);

  // Inventário: a contagem passa a ser o saldo e a diferença fica registrada.
  const counted = round3(afterLoss - 1);
  await page.getByRole("button", { name: "Inventário" }).click();
  const inv = page.getByRole("dialog", { name: "Inventário" });
  await pickOption(page, "Item", c.material);
  await inv.getByLabel("Quantidade contada").fill(fmt(counted));
  await expect(inv.getByText(/saldo final/)).toContainText("(-1)");
  await inv.getByRole("button", { name: "Ajustar saldo" }).click();
  await expect(
    page.getByText(`Saldo ajustado de ${fmt(afterLoss)} para ${fmt(counted)}.`).first(),
  ).toBeVisible();
  await expect(inv).toBeHidden();

  // Baixa pela ficha técnica de 10 unidades do produto que usa esse insumo.
  await page.getByRole("button", { name: "Baixa por ficha técnica" }).click();
  const bom = page.getByRole("dialog", { name: "Baixa pela ficha técnica" });
  await pickOption(page, "Produto / variação", c.variant);
  await bom.getByLabel("Unidades").fill("10");
  await bom.getByLabel("Referência").fill("E2E baixa");
  await bom.getByRole("button", { name: "Dar baixa" }).click();
  await expect(bom).toBeHidden();
  expect(await balance(page, c.material)).toBe(round3(counted - 10 * c.perUnit));

  // Tudo no histórico, com o motivo.
  await page.goto("/estoque/movimentacoes");
  for (const note of ["E2E Entrada (compra)", "E2E Perda"]) {
    // A lista tem versão em tabela e em cartão (uma fica escondida conforme a tela).
    await expect(page.getByText(note).filter({ visible: true }).first()).toBeVisible();
  }
});
