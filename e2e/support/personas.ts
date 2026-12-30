import path from "node:path";

/**
 * Pessoas da gráfica de teste dos E2E logados. Só o financeiro tem permissão sensível e entra com
 * o código do autenticador (MFA), calculado a cada execução. As senhas e o segredo do MFA são
 * sorteados a cada execução e nunca ficam em arquivo; a sessão de cada pessoa fica em
 * `e2e/.auth/` (fora do Git).
 */
export const E2E_ORG = { slug: "grafica-e2e", name: "Gráfica E2E" } as const;

export type PersonaKey = "gerente" | "atendimento" | "producao" | "expedicao" | "financeiro";

export const PERSONAS: Record<
  PersonaKey,
  {
    username: string;
    fullName: string;
    /** Perfil padrão da gráfica, ou "gerente" (criado pelo setup, sem permissões sensíveis). */
    role: "gerente" | "Atendimento" | "Produção" | "Expedição" | "Financeiro";
    /** O perfil exige o código do autenticador (MFA). */
    mfa?: boolean;
  }
> = {
  gerente: { username: "gil.gerente", fullName: "Gil Gerente", role: "gerente" },
  atendimento: { username: "ana.atendimento", fullName: "Ana Atendimento", role: "Atendimento" },
  producao: { username: "pedro.producao", fullName: "Pedro Produção", role: "Produção" },
  expedicao: { username: "edu.expedicao", fullName: "Edu Expedição", role: "Expedição" },
  financeiro: {
    username: "fabi.financeiro",
    fullName: "Fabi Financeiro",
    role: "Financeiro",
    mfa: true,
  },
};

export function storageStatePath(persona: PersonaKey) {
  return path.join(__dirname, "..", ".auth", `${persona}.json`);
}

/** Os testes logados só rodam quando o setup preparou a gráfica (Supabase local do CI). */
export function loggedInEnabled() {
  return process.env.E2E_LOGADO === "1";
}

/** Variável (só na memória da execução) com a senha sorteada da pessoa. */
export function passwordEnv(persona: PersonaKey) {
  return `E2E_SENHA_${persona.toUpperCase()}`;
}

export function passwordOf(persona: PersonaKey) {
  const value = process.env[passwordEnv(persona)];
  if (!value) throw new Error(`Senha de teste de ${persona} indisponível.`);
  return value;
}
