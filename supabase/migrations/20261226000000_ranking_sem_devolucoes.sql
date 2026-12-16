-- Ranking e comissão da equipe descontam as devoluções das vendas (antes, só o
-- cancelamento saía da conta; a devolução parcial continuava somando).

-- Ranking da equipe no período [p_from, p_to): vendas (fora a Shopee, já sem as devoluções)
-- e produção.
-- Valores em R$ só para quem vê o financeiro; contagens conforme a permissão.
create or replace function public.team_ranking(p_org uuid, p_from timestamptz, p_to timestamptz)
returns table (user_id uuid, sales numeric, orders integer, last_sale_at timestamptz, produced integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_sales boolean := private.has_permission(p_org, 'pedidos.ver');
  v_money boolean := v_sales and private.has_permission(p_org, 'financeiro.ver');
  v_prod boolean := private.has_permission(p_org, 'pcp.ver');
begin
  if not (v_sales or v_prod) then
    raise exception 'Sem permissão para ver o ranking.' using errcode = '42501';
  end if;
  if p_to - p_from > interval '400 days' then
    raise exception 'Período longo demais (máximo de 400 dias).' using errcode = '22023';
  end if;
  return query
  with s as (
    select coalesce(o.seller_id, o.created_by) as uid,
           sum(o.total - coalesce(d.v, 0)) as v, count(*)::integer as n, max(o.confirmed_at) as last_at
      from public.orders o
      -- Devoluções (totais ou parciais) saem da venda e, com isso, da comissão.
      left join lateral (
        select sum(r.refund_amount) as v
          from public.order_returns r
         where r.order_id = o.id and r.kind = 'devolucao'
      ) d on true
     where v_sales
       and o.organization_id = p_org
       and o.channel <> 'shopee'
       and o.status not in ('orcamento', 'cancelado')
       and o.confirmed_at >= p_from and o.confirmed_at < p_to
       and coalesce(o.seller_id, o.created_by) is not null
     group by 1
  ),
  p as (
    select e.actor_id as uid, count(distinct e.order_id)::integer as n
      from public.order_events e
     where v_prod
       and e.organization_id = p_org
       and e.type = 'status' and e.to_status = 'expedicao'
       and e.created_at >= p_from and e.created_at < p_to
       and e.actor_id is not null
     group by 1
  )
  select coalesce(s.uid, p.uid),
         case when v_money then coalesce(s.v, 0) end,
         case when v_sales then coalesce(s.n, 0) end,
         case when v_sales then s.last_at end,
         case when v_prod then coalesce(p.n, 0) end
    from s full join p on p.uid = s.uid;
end;
$$;

revoke all on function public.team_ranking(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.team_ranking(uuid, timestamptz, timestamptz) to authenticated;
