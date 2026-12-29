import path from "node:path";

/**
 * Pessoas da gráfica de teste dos E2E logados. Os perfis não têm permissão sensível, então o
 * login não pede o código do autenticador (MFA). As senhas são sorteadas a cada execução e
 * nunca ficam em arquivo; a sessão de cada pessoa fica em `e2e/.auth/` (fora do Git).
 */
export const E2E_ORG = { slug: "grafica-e2e", name: "Gráfica E2E" } as const;

export type PersonaKey = "gerente" | "atendimento" | "producao";

export const PERSONAS: Record<
  PersonaKey,
  {
    username: string;
    fullName: string;
    /** Perfil padrão da gráfica, ou "gerente" (criado pelo setup, sem permissões sensíveis). */
    role: "gerente" | "Atendimento" | "Produção";
  }
> = {
  gerente: { username: "gil.gerente", fullName: "Gil Gerente", role: "gerente" },
  atendimento: { username: "ana.atendimento", fullName: "Ana Atendimento", role: "Atendimento" },
  producao: { username: "pedro.producao", fullName: "Pedro Produção", role: "Produção" },
};

export function storageStatePath(persona: PersonaKey) {
  return path.join(__dirname, "..", ".auth", `${persona}.json`);
}

/** Os testes logados só rodam quando o setup preparou a gráfica (Supabase local do CI). */
export function loggedInEnabled() {
  return process.env.E2E_LOGADO === "1";
}
