import { expect, test } from "@playwright/test";
import { audit } from "./support/axe";

/**
 * Auditoria automática de acessibilidade (axe-core, WCAG 2.1 A e AA) nas páginas públicas,
 * nos temas claro e escuro. As telas internas estão em e2e/logado/acessibilidade.spec.ts.
 */
const PAGES = [
  { path: "/login", name: "login" },
  { path: "/esqueci-senha", name: "esqueci a senha" },
  { path: "/privacidade", name: "política de privacidade" },
  { path: "/termos", name: "termos de uso" },
  { path: "/tv", name: "conectar TV" },
  // Consulta o banco (no CI, o Supabase local do job de E2E).
  { path: "/a/00000000000000000000000000000000", name: "link de arte inválido" },
];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`acessibilidade (${scheme === "light" ? "tema claro" : "tema escuro"})`, () => {
    test.use({ colorScheme: scheme });
    for (const { path, name } of PAGES) {
      test(`${name} sem violações WCAG A/AA`, async ({ page }) => {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
        expect(await audit(page)).toEqual([]);
      });
    }
  });
}
