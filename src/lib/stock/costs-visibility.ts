import { can } from "@/lib/auth/permissions";

/**
 * Custo médio dos insumos, custo da ficha técnica, valor em estoque e margem do produto só
 * aparecem para quem vê o financeiro ou gerencia os cadastros. Quem só consulta cadastros,
 * estoque ou PCP não recebe esses valores (nem na tela nem nos dados enviados ao navegador).
 * "financeiro.gerenciar" já inclui "financeiro.ver" na expansão de permissões.
 */
export function canSeeCosts(permissions: readonly string[] | null | undefined) {
  if (!permissions) return false;
  return can(permissions, ["financeiro.ver", "cadastros.gerenciar"]);
}
