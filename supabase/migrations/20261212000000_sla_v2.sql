-- =============================================================================
-- SLA das ordens de serviço — versão 2
--   * Pausa enquanto a OS espera o cliente: Orçamento, Aguardando arte e
--     Aguardando aprovação. O tempo pausado não conta contra a equipe.
--   * Fim: quando o pedido é enviado (ou entregue no balcão), não mais em Expedição.
--   * Configurável por gráfica: horas corridas ou só no expediente (por dia da
--     semana), feriados e os limites de cor (atenção e crítico).
--   * Sem data de entrega, o prazo vem do maior prazo de produção dos produtos
--     do pedido (products.production_days), contado da confirmação.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Configuração por gráfica
-- -----------------------------------------------------------------------------
create table public.sla_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  hours_mode text not null default 'corridas' check (hours_mode in ('corridas', 'comerciais')),
  -- 7 posições, 0 = domingo; cada uma é null (fechado) ou {"start":"08:00","end":"18:00"}.
  schedule jsonb not null default
    '[null, {"start":"08:00","end":"18:00"}, {"start":"08:00","end":"18:00"}, {"start":"08:00","end":"18:00"}, {"start":"08:00","end":"18:00"}, {"start":"08:00","end":"18:00"}, {"start":"08:00","end":"12:00"}]'::jsonb
    check (jsonb_typeof(schedule) = 'array' and jsonb_array_length(schedule) = 7),
  warning_pct numeric(5, 2) not null default 25 check (warning_pct between 1 and 100),
  critical_pct numeric(5, 2) not null default 10 check (critical_pct between 0 and 99),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (critical_pct < warning_pct)
);

comment on table public.sla_settings is
  'Regras do SLA da OS por gráfica: horas corridas ou comerciais, expediente e limites de cor.';

create table public.sla_holidays (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  day date not null,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  created_at timestamptz not null default now(),
  unique (organization_id, day)
);

comment on table public.sla_holidays is 'Feriados da gráfica: não contam no SLA em horas comerciais.';

create trigger sla_settings_set_updated_at before update on public.sla_settings
  for each row execute function private.set_updated_at();
create trigger sla_settings_audit after insert or update or delete on public.sla_settings
  for each row execute function private.audit_row_change();
create trigger sla_holidays_audit after insert or update or delete on public.sla_holidays
  for each row execute function private.audit_row_change();

alter table public.sla_settings enable row level security;
alter table public.sla_holidays enable row level security;

create policy "Ler regras do SLA" on public.sla_settings for select to authenticated
  using ((select private.is_member(organization_id)));
create policy "Criar regras do SLA" on public.sla_settings for insert to authenticated
  with check ((select private.has_permission(organization_id, 'configuracoes.gerenciar')));
create policy "Alterar regras do SLA" on public.sla_settings for update to authenticated
  using ((select private.has_permission(organization_id, 'configuracoes.gerenciar')))
  with check ((select private.has_permission(organization_id, 'configuracoes.gerenciar')));

create policy "Ler feriados" on public.sla_holidays for select to authenticated
  using ((select private.is_member(organization_id)));
create policy "Criar feriados" on public.sla_holidays for insert to authenticated
  with check ((select private.has_permission(organization_id, 'configuracoes.gerenciar')));
create policy "Apagar feriados" on public.sla_holidays for delete to authenticated
  using ((select private.has_permission(organization_id, 'configuracoes.gerenciar')));

revoke all on public.sla_settings, public.sla_holidays from anon;

-- Valores em vigor (com os padrões quando a gráfica ainda não salvou nada).
create or replace function private.sla_settings_for(p_org uuid)
returns public.sla_settings
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s from public.sla_settings s where s.organization_id = p_org),
    row(p_org, 'corridas',
        '[null, {"start":"08:00","end":"18:00"}, {"start":"08:00","end":"18:00"}, {"start":"08:00","end":"18:00"}, {"start":"08:00","end":"18:00"}, {"start":"08:00","end":"18:00"}, {"start":"08:00","end":"12:00"}]'::jsonb,
        25, 10, null, now(), now())::public.sla_settings
  )
$$;

-- -----------------------------------------------------------------------------
-- Tempo de trabalho entre dois instantes (segundos), conforme a regra da gráfica.
-- Mesma conta de `workMs` em src/lib/orders/sla.ts.
-- -----------------------------------------------------------------------------
create or replace function private.sla_work_seconds(p_org uuid, p_from timestamptz, p_to timestamptz)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.sla_settings;
  v_total numeric := 0;
  v_day date;
  v_last date;
  v_hours jsonb;
  v_open timestamptz;
  v_close timestamptz;
begin
  if p_from is null or p_to is null or p_to <= p_from then
    return 0;
  end if;
  s := private.sla_settings_for(p_org);
  if s.hours_mode = 'corridas' then
    return extract(epoch from (p_to - p_from));
  end if;

  v_day := (p_from at time zone 'America/Sao_Paulo')::date;
  v_last := least((p_to at time zone 'America/Sao_Paulo')::date, v_day + 800);
  while v_day <= v_last loop
    v_hours := s.schedule -> extract(dow from v_day)::int;
    if v_hours is not null and jsonb_typeof(v_hours) = 'object'
       and not exists (select 1 from public.sla_holidays h
                       where h.organization_id = p_org and h.day = v_day) then
      v_open := (v_day + (v_hours ->> 'start')::time) at time zone 'America/Sao_Paulo';
      v_close := (v_day + (v_hours ->> 'end')::time) at time zone 'America/Sao_Paulo';
      v_total := v_total + greatest(0, extract(epoch from (least(v_close, p_to) - greatest(v_open, p_from))));
    end if;
    v_day := v_day + 1;
  end loop;
  return v_total;
end;
$$;

-- Prazo padrão: p_days dias (úteis, em horas comerciais) depois de p_from, no fim do expediente
-- (ou à meia-noite, em horas corridas). 0 dia = o próprio dia.
create or replace function private.sla_add_days(p_org uuid, p_from timestamptz, p_days integer)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.sla_settings;
  v_day date := (p_from at time zone 'America/Sao_Paulo')::date;
  v_left integer := greatest(p_days, 0);
  v_hours jsonb;
  v_guard integer := 0;
begin
  if p_from is null or p_days is null then
    return null;
  end if;
  s := private.sla_settings_for(p_org);
  if s.hours_mode = 'corridas' then
    return (v_day + v_left + 1)::timestamp at time zone 'America/Sao_Paulo';
  end if;

  loop
    v_hours := s.schedule -> extract(dow from v_day)::int;
    if v_hours is not null and jsonb_typeof(v_hours) = 'object'
       and not exists (select 1 from public.sla_holidays h
                       where h.organization_id = p_org and h.day = v_day) then
      exit when v_left = 0;
      v_left := v_left - 1;
    end if;
    v_day := v_day + 1;
    v_guard := v_guard + 1;
    if v_guard > 800 then
      return null;
    end if;
  end loop;
  return (v_day + (v_hours ->> 'end')::time) at time zone 'America/Sao_Paulo';
end;
$$;

revoke all on function private.sla_settings_for(uuid) from public;
revoke all on function private.sla_work_seconds(uuid, timestamptz, timestamptz) from public;
revoke all on function private.sla_add_days(uuid, timestamptz, integer) from public;

-- -----------------------------------------------------------------------------
-- Pedido: pausas e prazo padrão
-- -----------------------------------------------------------------------------
alter table public.orders
  add column if not exists sla_paused_seconds numeric not null default 0 check (sla_paused_seconds >= 0),
  add column if not exists sla_paused_since timestamptz,
  add column if not exists sla_due_at timestamptz;

comment on column public.orders.sla_paused_seconds is
  'Tempo de trabalho (segundos, na regra da gráfica) em que a OS esperou o cliente depois de confirmada.';
comment on column public.orders.sla_paused_since is
  'Início da pausa atual do SLA (Orçamento, Aguardando arte ou Aguardando aprovação); nulo sem pausa.';
comment on column public.orders.sla_due_at is
  'Prazo padrão pelo maior prazo de produção dos produtos; usado quando não há data de entrega.';
comment on column public.orders.finished_at is
  'Quando a OS concluiu (pedido enviado ou entregue). Volta a nulo se o pedido voltar de etapa.';

-- Prazo padrão de um pedido pelos produtos dele.
create or replace function private.order_sla_due(p_order uuid, p_org uuid, p_confirmed timestamptz)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select private.sla_add_days(p_org, p_confirmed, max(p.production_days))
  from public.order_items i
  join public.product_variants v on v.id = i.variant_id
  join public.products p on p.id = v.product_id
  where i.order_id = p_order and p_confirmed is not null
$$;

revoke all on function private.order_sla_due(uuid, uuid, timestamptz) from public;

create or replace function private.orders_set_finished_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paused constant public.order_status[] :=
    array['orcamento', 'aguardando_arte', 'aguardando_aprovacao']::public.order_status[];
begin
  -- Fim da OS: envio (ou entrega no balcão).
  if new.status in ('enviado', 'entregue') then
    if new.finished_at is null then
      new.finished_at := now();
    end if;
  elsif new.status <> 'cancelado' then
    new.finished_at := null;
  end if;

  -- Pausas: só contam depois da confirmação.
  if tg_op = 'INSERT' then
    new.sla_paused_seconds := 0;
    new.sla_paused_since := case when new.status = any (v_paused) then now() end;
  elsif new.status is distinct from old.status then
    if new.status = any (v_paused) then
      new.sla_paused_since := coalesce(old.sla_paused_since, now());
    elsif old.sla_paused_since is not null then
      new.sla_paused_seconds := old.sla_paused_seconds + private.sla_work_seconds(
        new.organization_id,
        greatest(old.sla_paused_since, coalesce(new.confirmed_at, now())),
        now());
      new.sla_paused_since := null;
    end if;
  end if;

  -- Prazo padrão a partir da confirmação (os itens recalculam quando mudam).
  if new.confirmed_at is not null and (tg_op = 'INSERT' or old.confirmed_at is null) then
    new.sla_due_at := private.order_sla_due(new.id, new.organization_id, new.confirmed_at);
  end if;
  return new;
end;
$$;

-- Itens mudaram: recalcula o prazo padrão do pedido confirmado.
create or replace function private.order_items_refresh_sla_due()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order uuid := coalesce(new.order_id, old.order_id);
begin
  update public.orders o
  set sla_due_at = private.order_sla_due(o.id, o.organization_id, o.confirmed_at)
  where o.id = v_order
    and o.confirmed_at is not null
    and o.sla_due_at is distinct from private.order_sla_due(o.id, o.organization_id, o.confirmed_at);
  return null;
end;
$$;

drop trigger if exists order_items_refresh_sla_due on public.order_items;
create trigger order_items_refresh_sla_due
  after insert or update of variant_id or delete on public.order_items
  for each row execute function private.order_items_refresh_sla_due();

-- -----------------------------------------------------------------------------
-- Ajuste dos pedidos existentes (regra padrão: horas corridas)
-- -----------------------------------------------------------------------------
alter table public.orders disable trigger user;

-- Fim no envio.
update public.orders o
set finished_at = case
  when o.status in ('enviado', 'entregue') then coalesce(
    (select min(e.created_at) from public.order_events e
      where e.order_id = o.id and e.type in ('criado', 'status')
        and e.to_status in ('enviado', 'entregue')),
    o.status_changed_at, o.updated_at)
  when o.status = 'cancelado' then
    (select min(e.created_at) from public.order_events e
      where e.order_id = o.id and e.type in ('criado', 'status')
        and e.to_status in ('enviado', 'entregue'))
  else null end
where o.kind = 'producao';

-- Pausas já encerradas e a pausa atual, pela linha do tempo.
with steps as (
  select e.order_id, e.to_status, e.created_at as began,
         lead(e.created_at) over (partition by e.order_id order by e.created_at, e.id) as ended
  from public.order_events e
  where e.type in ('criado', 'status') and e.to_status is not null
),
closed as (
  select s.order_id,
         sum(greatest(0, extract(epoch from (s.ended - greatest(s.began, o.confirmed_at))))) as secs
  from steps s
  join public.orders o on o.id = s.order_id
  where s.to_status in ('orcamento', 'aguardando_arte', 'aguardando_aprovacao')
    and s.ended is not null and o.confirmed_at is not null
  group by s.order_id
)
update public.orders o
set sla_paused_seconds = coalesce(c.secs, 0)
from closed c
where c.order_id = o.id;

update public.orders o
set sla_paused_since = coalesce(
  (select max(e.created_at) from public.order_events e
    where e.order_id = o.id and e.type in ('criado', 'status') and e.to_status = o.status),
  o.status_changed_at, o.created_at)
where o.status in ('orcamento', 'aguardando_arte', 'aguardando_aprovacao');

update public.orders o
set sla_due_at = private.order_sla_due(o.id, o.organization_id, o.confirmed_at)
where o.confirmed_at is not null and o.kind = 'producao';

alter table public.orders enable trigger user;

-- -----------------------------------------------------------------------------
-- Cálculo do SLA (mesma conta de `computeSla` em src/lib/orders/sla.ts)
-- -----------------------------------------------------------------------------
drop function if exists private.order_deadline(timestamptz, date);

create or replace function private.order_deadline(p_ship_by timestamptz, p_due date, p_default timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_ship_by, ((p_due + 1)::timestamp at time zone 'America/Sao_Paulo'), p_default);
$$;

-- Segundos de trabalho consumidos pela OS até p_at (descontadas as pausas).
create or replace function private.sla_consumed(
  p_org uuid, p_start timestamptz, p_at timestamptz, p_paused numeric, p_paused_since timestamptz)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0,
    private.sla_work_seconds(p_org, p_start, p_at)
    - coalesce(p_paused, 0)
    - case when p_paused_since is null then 0
           else private.sla_work_seconds(p_org, greatest(p_paused_since, p_start), p_at) end);
$$;

drop function if exists private.sla_percent(timestamptz, timestamptz, timestamptz);

-- Percentual restante: (orçamento − consumido) / orçamento × 100.
create or replace function private.sla_percent(p_budget numeric, p_consumed numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round(((p_budget - p_consumed) / greatest(p_budget, 3600)) * 100, 1);
$$;

revoke all on function private.order_deadline(timestamptz, date, timestamptz) from public;
revoke all on function private.sla_consumed(uuid, timestamptz, timestamptz, numeric, timestamptz) from public;
revoke all on function private.sla_percent(numeric, numeric) from public;

-- -----------------------------------------------------------------------------
-- Relatório de desempenho (SLA) com a regra nova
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
  v_settings public.sla_settings;
begin
  if not private.has_permission(p_org, 'relatorios.ver') then
    raise exception 'Sem permissão para ver relatórios.' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 731 then
    raise exception 'Período inválido.' using errcode = '22023';
  end if;
  v_settings := private.sla_settings_for(p_org);

  with done as (
    select o.id, o.number, o.channel, o.customer_name,
           case when o.channel = 'shopee' then null else coalesce(o.seller_id, o.created_by) end as seller,
           o.confirmed_at as started_at, o.finished_at,
           private.order_deadline(o.ship_by_at, o.due_date, o.sla_due_at) as deadline,
           private.sla_consumed(p_org, o.confirmed_at, o.finished_at, o.sla_paused_seconds, null) as consumed
    from public.orders o
    where o.organization_id = p_org
      and o.kind = 'producao'
      and o.finished_at is not null
      and o.confirmed_at is not null
      and (o.finished_at at time zone 'America/Sao_Paulo')::date between p_from and p_to
  ),
  measured as (
    select d.*,
           d.consumed / 3600 as lead_hours,
           case when d.deadline is null then null
                else (d.consumed - private.sla_work_seconds(p_org, d.started_at, d.deadline)) / 3600 end as delay_hours,
           case when d.deadline is null then null
                else private.sla_percent(private.sla_work_seconds(p_org, d.started_at, d.deadline), d.consumed) end as sla_pct
    from done d
  ),
  open_now as (
    select o.status,
           private.order_deadline(o.ship_by_at, o.due_date, o.sla_due_at) as deadline,
           coalesce(o.confirmed_at, o.created_at) as started_at,
           o.sla_paused_seconds, o.sla_paused_since
    from public.orders o
    where o.organization_id = p_org
      and o.kind = 'producao'
      and o.status in ('novo', 'aguardando_arte', 'arte_em_criacao', 'aguardando_aprovacao',
                       'aprovado', 'em_impressao', 'acabamento', 'expedicao')
  ),
  open_pct as (
    select n.*,
           case when n.deadline is null then null else private.sla_percent(
             private.sla_work_seconds(p_org, n.started_at, n.deadline),
             private.sla_consumed(p_org, n.started_at, now(), n.sla_paused_seconds, n.sla_paused_since)) end as pct
    from open_now n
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
        'late', count(*) filter (where pct < 0),
        'at_risk', count(*) filter (where pct >= 0 and pct < v_settings.warning_pct),
        'paused', count(*) filter (where sla_paused_since is not null)
      ) from open_pct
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
