import { expect, test } from "@playwright/test";
import { audit } from "../support/axe";
import { loggedInEnabled, storageStatePath, type PersonaKey } from "../support/personas";

/**
 * Acessibilidade das telas internas (onda 1, PR 1.7): axe-core, WCAG 2.1 A e AA, nos temas
 * claro e escuro, no computador e no celular. Cada tela é aberta por quem tem acesso a ela.
 */
test.skip(!loggedInEnabled(), "Precisa do Supabase local do CI (veja e2e/global-setup.ts).");

const SCREENS: Record<PersonaKey, string[]> = {
  // /pedidos/venda-rapida e /relatorios só redirecionam (para /vendas/nova e /relatorios/vendas).
  gerente: [
    "/inicio",
    "/pedidos",
    "/pedidos/novo",
    "/vendas",
    "/vendas/nova",
    "/artes",
    "/pcp",
    "/estoque",
    "/estoque/movimentacoes",
    "/estoque/compras",
    "/estoque/disponibilidade",
    "/expedicao",
    "/cadastros",
    "/cadastros/clientes",
    "/cadastros/clientes/segmentos",
    "/cadastros/produtos",
    "/cadastros/insumos",
    "/cadastros/categorias",
    "/cadastros/fornecedores",
    "/cadastros/pagamentos",
    "/cadastros/precos",
    "/relatorios/os",
    "/relatorios/sla",
    "/relatorios/vendas",
    "/arquivos",
    "/marketing",
    "/configuracoes",
    "/configuracoes/sla",
    "/configuracoes/crm",
    "/configuracoes/vendas",
    "/configuracoes/etiquetas",
    "/perfil",
  ],
  financeiro: [
    "/financeiro",
    "/financeiro/receber",
    "/financeiro/pagar",
    "/financeiro/caixa",
    "/financeiro/dre",
    "/financeiro/margem",
  ],
  atendimento: [],
  producao: [],
  expedicao: [],
};

for (const scheme of ["light", "dark"] as const) {
  test.describe(`telas internas (${scheme === "light" ? "tema claro" : "tema escuro"})`, () => {
    test.use({ colorScheme: scheme });
    for (const [persona, paths] of Object.entries(SCREENS) as [PersonaKey, string[]][]) {
      if (!paths.length) continue;
      test.describe(persona, () => {
        test.use({ storageState: storageStatePath(persona) });
        for (const path of paths) {
          test(`${path} sem violações WCAG A/AA`, async ({ page }) => {
            await page.goto(path);
            await page.waitForLoadState("networkidle");
            // Sem acesso, a tela volta ao Início: a lista acima precisa refletir as permissões.
            expect(new URL(page.url()).pathname).toBe(path);
            expect(await audit(page)).toEqual([]);
          });
        }
      });
    }

    test.describe("ficha do pedido", () => {
      test.use({ storageState: storageStatePath("gerente") });
      test("/pedidos/[id] sem violações WCAG A/AA", async ({ page }) => {
        await page.goto("/pedidos");
        const link = page.locator('a[href^="/pedidos/"]').filter({ hasText: /#\d+/ }).first();
        const href = await link.getAttribute("href");
        test.skip(!href, "Nenhum pedido criado ainda nesta execução.");
        await page.goto(href!);
        await page.waitForLoadState("networkidle");
        expect(await audit(page)).toEqual([]);
      });
    });
  });
}
