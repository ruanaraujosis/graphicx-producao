-- =============================================================================
-- Fase 10.2 — Relatório de pedidos e vendas
--   Uma função de leitura (relatorios.ver) que devolve, em JSON, tudo o que a tela
--   mostra: resumo com comparação, evolução, vendedores, perfis, canais, produtos,
--   clientes, horários de pico e conversão de orçamentos.
--   Regras iguais às do DRE e do ranking do Início:
--     * pedido entra pela data de confirmação (fuso America/Sao_Paulo);
--     * orçamento e cancelado ficam fora da receita;
--     * taxa = taxa registrada na conta a receber (canal da Shopee ou forma de pagamento);
--     * vendedor = quem foi escolhido na venda, senão quem lançou; Shopee fica fora.
-- =============================================================================

-- Pedidos confirmados do período, com os filtros da tela. Só a função pública chama.
create or replace function private.sales_report_orders(
  p_org uuid,
  p_from date,
  p_to date,
  p_channel text,
  p_status text,
  p_seller uuid,
  p_customer uuid
)
returns table (
  id uuid,
  total numeric,
  discount numeric,
  fee numeric,
  local_at timestamp,
  channel text,
  seller uuid,
  customer_key text,
  customer_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.total, o.discount, coalesce(r.fee, 0),
         o.confirmed_at at time zone 'America/Sao_Paulo',
         o.channel::text,
         case when o.channel <> 'shopee' then coalesce(o.seller_id, o.created_by) end,
         coalesce(o.customer_id::text, lower(btrim(o.customer_name))),
         o.customer_name
  from public.orders o
  left join public.receivables r on r.order_id = o.id
  where o.organization_id = p_org
    and o.confirmed_at is not null
    and o.status not in ('orcamento', 'cancelado')
    and (o.confirmed_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
    and (p_channel is null or o.channel::text = p_channel)
    and (p_status is null or o.status::text = p_status)
    and (p_seller is null or (o.channel <> 'shopee' and coalesce(o.seller_id, o.created_by) = p_seller))
    and (p_customer is null or o.customer_id = p_customer)
$$;

revoke all on function private.sales_report_orders(uuid, date, date, text, text, uuid, uuid) from public;

-- Números do resumo de um intervalo (usado no período, no anterior e no do ano passado).
create or replace function private.sales_report_summary(
  p_org uuid,
  p_from date,
  p_to date,
  p_channel text,
  p_status text,
  p_seller uuid,
  p_customer uuid
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with o as (
    select * from private.sales_report_orders(p_org, p_from, p_to, p_channel, p_status, p_seller, p_customer)
  ),
  canceled as (
    select count(*) as n, coalesce(sum(c.total), 0) as v
    from public.orders c
    where c.organization_id = p_org
      and c.status = 'cancelado'
      and (coalesce(c.confirmed_at, c.created_at) at time zone 'America/Sao_Paulo')::date between p_from and p_to
      and (p_channel is null or c.channel::text = p_channel)
      and (p_seller is null or (c.channel <> 'shopee' and coalesce(c.seller_id, c.created_by) = p_seller))
      and (p_customer is null or c.customer_id = p_customer)
  ),
  returned as (
    select count(*) as n, coalesce(sum(r.refund_amount), 0) as v
    from public.order_returns r
    join public.orders c on c.id = r.order_id
    where r.organization_id = p_org
      and r.kind = 'devolucao'
      and (r.created_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
      and (p_channel is null or c.channel::text = p_channel)
      and (p_seller is null or (c.channel <> 'shopee' and coalesce(c.seller_id, c.created_by) = p_seller))
      and (p_customer is null or c.customer_id = p_customer)
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'orders', (select count(*) from o),
    'gross', round((select coalesce(sum(total), 0) from o), 2),
    'fees', round((select coalesce(sum(fee), 0) from o), 2),
    'net', round((select coalesce(sum(total - fee), 0) from o), 2),
    'discounts', round((select coalesce(sum(discount), 0) from o), 2),
    'avg_ticket', round((select coalesce(avg(total), 0) from o), 2),
    'canceled', (select n from canceled),
    'canceled_value', round((select v from canceled), 2),
    'returns', (select n from returned),
    'returns_value', round((select v from returned), 2)
  )
$$;

revoke all on function private.sales_report_summary(uuid, date, date, text, text, uuid, uuid) from public;

create or replace function public.sales_report(
  p_org uuid,
  p_from date,
  p_to date,
  p_group text default 'dia',
  p_channel text default null,
  p_status text default null,
  p_seller uuid default null,
  p_customer uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := p_to - p_from + 1;
  v_prev_from date := p_from - (p_to - p_from + 1);
  v_prev_to date := p_from - 1;
  v_unit text;
  v_result jsonb;
begin
  if not private.has_permission(p_org, 'relatorios.ver') then
    raise exception 'Sem permissão para ver relatórios.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  if v_days > 732 then
    raise exception 'Escolha um período de até 2 anos.' using errcode = '22023';
  end if;
  v_unit := case p_group when 'semana' then 'week' when 'mes' then 'month' else 'day' end;

  with o as (
    select * from private.sales_report_orders(p_org, p_from, p_to, p_channel, p_status, p_seller, p_customer)
  ),
  prev as (
    select * from private.sales_report_orders(p_org, v_prev_from, v_prev_to, p_channel, p_status, p_seller, p_customer)
  ),
  -- Evolução: cada intervalo do período ao lado do intervalo equivalente do período anterior.
  buckets as (
    select b::date as bucket, row_number() over (order by b) as pos
    from generate_series(date_trunc(v_unit, p_from::timestamp), p_to::timestamp, ('1 ' || v_unit)::interval) b
  ),
  prev_buckets as (
    select b::date as bucket, row_number() over (order by b) as pos
    from generate_series(date_trunc(v_unit, v_prev_from::timestamp), v_prev_to::timestamp, ('1 ' || v_unit)::interval) b
  ),
  series as (
    select b.bucket, b.pos,
           (select count(*) from o where date_trunc(v_unit, o.local_at)::date = b.bucket) as orders,
           (select coalesce(sum(total), 0) from o where date_trunc(v_unit, o.local_at)::date = b.bucket) as gross,
           (select coalesce(sum(total - fee), 0) from o where date_trunc(v_unit, o.local_at)::date = b.bucket) as net,
           (select coalesce(sum(total), 0) from prev where date_trunc(v_unit, prev.local_at)::date = pb.bucket) as prev_gross
    from buckets b
    left join prev_buckets pb on pb.pos = b.pos
  ),
  members as (
    select m.user_id, p.full_name, r.name as role_name
    from public.organization_members m
    join public.profiles p on p.id = m.user_id
    left join public.organization_roles r on r.id = m.role_id
    where m.organization_id = p_org
  ),
  sellers as (
    select o.seller, coalesce(mb.full_name, 'Sem vendedor') as name, mb.role_name,
           count(*) as orders, sum(o.total) as gross, sum(o.discount) as discounts
    from o
    left join members mb on mb.user_id = o.seller
    where o.channel <> 'shopee'
    group by o.seller, mb.full_name, mb.role_name
  ),
  channels as (
    select o.channel, count(*) as orders, sum(o.total) as gross, sum(o.total - o.fee) as net
    from o group by o.channel
  ),
  products as (
    select coalesce(v.id::text, lower(btrim(i.description))) as key,
           coalesce(pr.name, max(i.description)) as product_name,
           v.name as variant_name, v.sku,
           sum(i.quantity) as quantity,
           sum(i.quantity * i.unit_price) as revenue,
           count(distinct i.order_id) as orders
    from o
    join public.order_items i on i.order_id = o.id
    left join public.product_variants v on v.id = i.variant_id
    left join public.products pr on pr.id = v.product_id
    group by 1, pr.name, v.name, v.sku
  ),
  customers as (
    select o.customer_key, max(o.customer_name) as name,
           (array_agg(o.id order by o.local_at desc))[1] as last_order_id,
           count(*) as orders, sum(o.total) as gross, max(o.local_at) as last_at
    from o
    group by o.customer_key
  ),
  heat as (
    select extract(isodow from o.local_at)::int as dow, extract(hour from o.local_at)::int as hour,
           count(*) as orders, sum(o.total) as gross
    from o group by 1, 2
  ),
  quotes as (
    select q.id, q.confirmed_at
    from public.orders q
    where q.organization_id = p_org
      and (q.created_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
      and exists (select 1 from public.order_events e
                   where e.order_id = q.id and e.type = 'criado' and e.to_status = 'orcamento')
      and (p_channel is null or q.channel::text = p_channel)
      and (p_seller is null or (q.channel <> 'shopee' and coalesce(q.seller_id, q.created_by) = p_seller))
      and (p_customer is null or q.customer_id = p_customer)
  )
  select jsonb_build_object(
    'group', p_group,
    'summary', private.sales_report_summary(p_org, p_from, p_to, p_channel, p_status, p_seller, p_customer),
    'previous', private.sales_report_summary(p_org, v_prev_from, v_prev_to, p_channel, p_status, p_seller, p_customer),
    'last_year', case when (p_from - interval '1 year')::date >= (
        select (min(confirmed_at) at time zone 'America/Sao_Paulo')::date from public.orders
         where organization_id = p_org and confirmed_at is not null)
      then private.sales_report_summary(p_org, (p_from - interval '1 year')::date, (p_to - interval '1 year')::date,
             p_channel, p_status, p_seller, p_customer)
    end,
    'series', coalesce((select jsonb_agg(jsonb_build_object(
        'bucket', s.bucket, 'orders', s.orders, 'gross', round(s.gross, 2), 'net', round(s.net, 2),
        'prev_gross', round(s.prev_gross, 2)) order by s.bucket) from series s), '[]'::jsonb),
    'sellers', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', s.seller, 'name', s.name, 'role', s.role_name, 'orders', s.orders,
        'gross', round(s.gross, 2), 'avg_ticket', round(s.gross / s.orders, 2),
        'discounts', round(s.discounts, 2)) order by s.gross desc, s.name) from sellers s), '[]'::jsonb),
    'roles', coalesce((select jsonb_agg(jsonb_build_object(
        'role', x.role, 'people', x.people, 'orders', x.orders, 'gross', round(x.gross, 2)) order by x.gross desc)
        from (select coalesce(s.role_name, 'Sem perfil') as role, count(distinct s.seller) as people,
                     sum(s.orders) as orders, sum(s.gross) as gross
                from sellers s group by 1) x), '[]'::jsonb),
    'channels', coalesce((select jsonb_agg(jsonb_build_object(
        'channel', c.channel, 'orders', c.orders, 'gross', round(c.gross, 2), 'net', round(c.net, 2))
        order by c.gross desc) from channels c), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(x.j order by x.revenue desc) from (
        select jsonb_build_object('product', p.product_name, 'variant', p.variant_name, 'sku', p.sku,
                 'quantity', p.quantity, 'revenue', round(p.revenue, 2), 'orders', p.orders) as j, p.revenue
        from products p order by p.revenue desc, p.quantity desc limit 20) x), '[]'::jsonb),
    'customers', coalesce((select jsonb_agg(x.j order by x.gross desc) from (
        select jsonb_build_object('name', c.name, 'customer_id',
                 case when c.customer_key ~ '^[0-9a-f-]{36}$' then c.customer_key end,
                 'orders', c.orders, 'gross', round(c.gross, 2), 'avg_ticket', round(c.gross / c.orders, 2),
                 'last_at', c.last_at, 'last_order_id', c.last_order_id) as j, c.gross
        from customers c order by c.gross desc, c.orders desc limit 20) x), '[]'::jsonb),
    'heatmap', coalesce((select jsonb_agg(jsonb_build_object(
        'dow', h.dow, 'hour', h.hour, 'orders', h.orders, 'gross', round(h.gross, 2))) from heat h), '[]'::jsonb),
    'quotes', jsonb_build_object(
        'created', (select count(*) from quotes),
        'converted', (select count(*) from quotes where confirmed_at is not null))
  ) into v_result;
  return v_result;
end;
$$;

comment on function public.sales_report(uuid, date, date, text, text, text, uuid, uuid) is
  'Relatório de pedidos e vendas (relatorios.ver): resumo com comparação, evolução e rankings.';

revoke all on function public.sales_report(uuid, date, date, text, text, text, uuid, uuid) from public, anon;
grant execute on function public.sales_report(uuid, date, date, text, text, text, uuid, uuid) to authenticated;
