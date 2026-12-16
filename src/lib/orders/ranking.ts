/**
 * Ranking da equipe no Início: quem mais vendeu (pedidos confirmados de quem é o
 * vendedor, já sem as devoluções), a comissão sobre essas vendas e quem mais produziu (pedidos que a
 * pessoa levou à Expedição). As somas vêm do banco (`team_ranking`), que já
 * esconde os valores em R$ de quem não vê o financeiro.
 */

export type TeamMember = { userId: string; name: string; role: string | null };

/** Uma linha do `team_ranking`: nulo = a pessoa que consulta não pode ver o dado. */
export type RankingTotals = {
  user_id: string | null;
  sales: number | string | null;
  orders: number | null;
  last_sale_at: string | null;
  produced: number | null;
};

export type MemberStats = TeamMember & {
  sales: number;
  orders: number;
  avgTicket: number;
  /** Percentual definido pelo financeiro; nulo = sem comissão. */
  commissionRate: number | null;
  commission: number;
  produced: number;
  lastSaleAt: string | null;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Números de cada pessoa da equipe a partir dos totais do banco. Quem não está na
 * equipe ativa fica de fora; quem está e não vendeu aparece com zero.
 * Sem `showMoney`, nenhum valor em R$ sai daqui (nem a taxa de comissão).
 */
export function rankingFromTotals(
  members: TeamMember[],
  totals: RankingTotals[],
  rates: Map<string, number>,
  showMoney: boolean,
): MemberStats[] {
  const byUser = new Map(totals.filter((t) => t.user_id).map((t) => [t.user_id!, t]));
  return members
    .map((m) => {
      const t = byUser.get(m.userId);
      const orders = t?.orders ?? 0;
      const sales = showMoney ? round2(Number(t?.sales ?? 0)) : 0;
      const commissionRate = showMoney ? (rates.get(m.userId) ?? null) : null;
      return {
        ...m,
        sales,
        orders,
        avgTicket: showMoney && orders ? round2(sales / orders) : 0,
        commissionRate,
        commission: round2((sales * (commissionRate ?? 0)) / 100),
        produced: t?.produced ?? 0,
        lastSaleAt: t?.last_sale_at ?? null,
      };
    })
    .sort(
      (a, b) =>
        b.sales - a.sales ||
        b.orders - a.orders ||
        b.produced - a.produced ||
        a.name.localeCompare(b.name),
    );
}
