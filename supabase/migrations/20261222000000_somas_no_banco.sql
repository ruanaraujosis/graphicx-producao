-- Somas do Início, do Financeiro e do ranking calculadas no banco (revisão de 2026-12).
-- Antes o app somava as linhas recebidas, e a API devolve no máximo 1000 linhas por
-- consulta: com mais pedidos/contas que isso, os totais saíam menores sem aviso.
-- Todas conferem a permissão por dentro (security definer, como finance_cash_flow).

-- Faturamento por dia (em São Paulo) a partir de uma data: pedidos confirmados.
create or replace function public.revenue_by_day(p_org uuid, p_from date)
returns table (day date, total numeric, orders integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  -- Financeiro E pedidos: o RLS de orders também exige uma permissão de pedidos.
  if not (private.has_any_permission(p_org, 'financeiro.ver', 'relatorios.ver')
          and private.has_any_permission(p_org, 'pedidos.ver', 'artes.ver', 'pcp.ver', 'expedicao.ver')) then
    raise exception 'Sem permissão para ver o faturamento.' using errcode = '42501';
  end if;
  return query
  select (o.confirmed_at at time zone 'America/Sao_Paulo')::date, sum(o.total), count(*)::integer
    from public.orders o
   where o.organization_id = p_org
     and o.status not in ('orcamento', 'cancelado')
     and o.confirmed_at >= (p_from::timestamp at time zone 'America/Sao_Paulo')
   group by 1
   order by 1;
end;
$$;

-- Contas em aberto: total e vencido, a receber e a pagar.
create or replace function public.finance_open_totals(p_org uuid, p_today date)
returns table (rec_total numeric, rec_late numeric, pay_total numeric, pay_late numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_any_permission(p_org, 'financeiro.ver', 'relatorios.ver') then
    raise exception 'Sem permissão para ver o financeiro.' using errcode = '42501';
  end if;
  return query
  select
    (select coalesce(sum(r.net), 0) from public.receivables r
      where r.organization_id = p_org and r.status = 'aberto'),
    (select coalesce(sum(r.net), 0) from public.receivables r
      where r.organization_id = p_org and r.status = 'aberto' and r.due_date < p_today),
    (select coalesce(sum(p.amount), 0) from public.payables p
      where p.organization_id = p_org and p.status = 'aberto'),
    (select coalesce(sum(p.amount), 0) from public.payables p
      where p.organization_id = p_org and p.status = 'aberto' and p.due_date < p_today);
end;
$$;

-- Pedidos por etapa (as etapas "em aberto" vêm do app), com os que vencem hoje e os atrasados.
create or replace function public.open_order_counts(p_org uuid, p_today date, p_statuses public.order_status[])
returns table (status public.order_status, total integer, due_today integer, late integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.has_any_permission(p_org, 'pedidos.ver', 'artes.ver', 'pcp.ver', 'expedicao.ver') then
    raise exception 'Sem permissão para ver os pedidos.' using errcode = '42501';
  end if;
  return query
  select o.status,
         count(*)::integer,
         count(*) filter (where o.due_date = p_today)::integer,
         count(*) filter (where o.due_date < p_today)::integer
    from public.orders o
   where o.organization_id = p_org
     and o.status = any (p_statuses)
   group by o.status;
end;
$$;

-- Ranking da equipe no período [p_from, p_to): vendas (fora a Shopee) e produção.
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
           sum(o.total) as v, count(*)::integer as n, max(o.confirmed_at) as last_at
      from public.orders o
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

revoke all on function public.revenue_by_day(uuid, date) from public, anon;
revoke all on function public.finance_open_totals(uuid, date) from public, anon;
revoke all on function public.open_order_counts(uuid, date, public.order_status[]) from public, anon;
revoke all on function public.team_ranking(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.revenue_by_day(uuid, date) to authenticated;
grant execute on function public.finance_open_totals(uuid, date) to authenticated;
grant execute on function public.open_order_counts(uuid, date, public.order_status[]) to authenticated;
grant execute on function public.team_ranking(uuid, timestamptz, timestamptz) to authenticated;
