-- =============================================================================
-- SLA das ordens de serviço
--   Início: confirmação do pedido (confirmed_at).
--   Prazo: limite de postagem da Shopee (ship_by_at) ou o fim do dia da data
--          de entrega (due_date, horário de Brasília).
--   Fim: quando a OS chega em Expedição (produção concluída) — finished_at.
--   Percentual restante = (prazo − agora ou fim) / (prazo − início) × 100:
--   100% no início, 0% no prazo, negativo depois dele.
-- =============================================================================

alter table public.orders add column if not exists finished_at timestamptz;

comment on column public.orders.finished_at is
  'Quando a produção terminou (o pedido chegou em Expedição). Volta a nulo se o pedido voltar de etapa.';

create or replace function private.orders_set_finished_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status in ('expedicao', 'enviado', 'entregue') then
    if new.finished_at is null then
      new.finished_at := now();
    end if;
  elsif new.status <> 'cancelado' then
    new.finished_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_set_finished_at on public.orders;
create trigger orders_set_finished_at
  before insert or update of status on public.orders
  for each row execute function private.orders_set_finished_at();

-- Pedidos já concluídos: primeira vez que chegaram em Expedição (ou depois).
update public.orders o
set finished_at = coalesce(
  (select min(e.created_at) from public.order_events e
    where e.order_id = o.id and e.type = 'status'
      and e.to_status in ('expedicao', 'enviado', 'entregue')),
  o.status_changed_at,
  o.updated_at)
where o.status in ('expedicao', 'enviado', 'entregue') and o.finished_at is null;

create index if not exists orders_finished_idx on public.orders (organization_id, finished_at)
  where finished_at is not null;

-- Prazo do SLA de um pedido (nulo = sem prazo).
create or replace function private.order_deadline(p_ship_by timestamptz, p_due date)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_ship_by, ((p_due + 1)::timestamp at time zone 'America/Sao_Paulo'));
$$;

-- Percentual restante do SLA no instante p_at.
create or replace function private.sla_percent(p_start timestamptz, p_deadline timestamptz, p_at timestamptz)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(
    (extract(epoch from (p_deadline - p_at))
      / greatest(extract(epoch from (p_deadline - p_start)), 3600)) * 100, 1);
$$;

revoke all on function private.order_deadline(timestamptz, date) from public;
revoke all on function private.sla_percent(timestamptz, timestamptz, timestamptz) from public;

-- -----------------------------------------------------------------------------
-- Relatório de desempenho (SLA)
-- -----------------------------------------------------------------------------
create or replace function public.sla_report(p_org uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not private.has_permission(p_org, 'relatorios.ver') then
    raise exception 'Sem permissão para ver relatórios.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 731 then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;

  with done as (
    select o.id, o.number, o.channel, o.customer_name,
           case when o.channel = 'shopee' then null else coalesce(o.seller_id, o.created_by) end as seller,
           o.confirmed_at as started_at, o.finished_at,
           private.order_deadline(o.ship_by_at, o.due_date) as deadline
    from public.orders o
    where o.organization_id = p_org
      and o.kind = 'producao'
      and o.finished_at is not null
      and o.confirmed_at is not null
      and (o.finished_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
  ),
  measured as (
    select d.*,
           extract(epoch from (d.finished_at - d.started_at)) / 3600 as lead_hours,
           case when d.deadline is null then null
                else extract(epoch from (d.finished_at - d.deadline)) / 3600 end as delay_hours,
           case when d.deadline is null then null
                else private.sla_percent(d.started_at, d.deadline, d.finished_at) end as sla_pct
    from done d
  ),
  open_now as (
    select private.order_deadline(o.ship_by_at, o.due_date) as deadline,
           coalesce(o.confirmed_at, o.created_at) as started_at
    from public.orders o
    where o.organization_id = p_org
      and o.kind = 'producao'
      and o.status in ('novo', 'aguardando_arte', 'arte_em_criacao', 'aguardando_aprovacao',
                       'aprovado', 'em_impressao', 'acabamento')
  )
  select jsonb_build_object(
    'summary', (
      select jsonb_build_object(
        'finished', count(*),
        'with_deadline', count(*) filter (where deadline is not null),
        'on_time', count(*) filter (where delay_hours <= 0),
        'late', count(*) filter (where delay_hours > 0),
        'avg_lead_hours', coalesce(round(avg(lead_hours)::numeric, 1), 0),
        'avg_delay_hours', coalesce(round((avg(delay_hours) filter (where delay_hours > 0))::numeric, 1), 0),
        'avg_sla_pct', coalesce(round(avg(sla_pct), 1), 0)
      ) from measured
    ),
    'open', (
      select jsonb_build_object(
        'total', count(*),
        'no_deadline', count(*) filter (where deadline is null),
        'late', count(*) filter (where deadline < now()),
        'at_risk', count(*) filter (
          where deadline >= now() and private.sla_percent(started_at, deadline, now()) < 25)
      ) from open_now
    ),
    'channels', coalesce((
      select jsonb_agg(c order by c.finished desc) from (
        select channel, count(*) as finished,
               count(*) filter (where delay_hours <= 0) as on_time,
               count(*) filter (where delay_hours > 0) as late,
               round(avg(lead_hours)::numeric, 1) as avg_lead_hours
        from measured group by channel
      ) c), '[]'::jsonb),
    'sellers', coalesce((
      select jsonb_agg(s order by s.finished desc) from (
        select m.seller as user_id, coalesce(p.full_name, 'Sem nome') as name,
               count(*) as finished,
               count(*) filter (where m.delay_hours <= 0) as on_time,
               count(*) filter (where m.delay_hours > 0) as late,
               round(avg(m.lead_hours)::numeric, 1) as avg_lead_hours
        from measured m
        left join public.profiles p on p.id = m.seller
        where m.seller is not null
        group by m.seller, p.full_name
      ) s), '[]'::jsonb),
    'late_orders', coalesce((
      select jsonb_agg(l order by l.delay_hours desc) from (
        select id, number, customer_name, channel, deadline, finished_at,
               round(delay_hours::numeric, 1) as delay_hours, sla_pct
        from measured where delay_hours > 0
        order by delay_hours desc limit 50
      ) l), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.sla_report(uuid, date, date) from public, anon;
grant execute on function public.sla_report(uuid, date, date) to authenticated;
