-- =============================================================================
-- CRM, onda B, PR 7: classificação RFV (docs/fases/crm-plano.md, ideia 9)
--   * customer_scores: recência, frequência e valor das compras dos últimos 12 meses, de 1 a 5
--     cada, em faixas dentro da própria gráfica, e o rótulo (campeão, fiel, promissor, em
--     risco, perdido). Recalculada pela rotina diária; ninguém grava pela tela.
--   * A nota de valor não sai da tabela pela API: só pela função customer_rfv, para quem vê
--     o financeiro.
--   * O rótulo vira filtro dos segmentos (rfv_label). Ele mostra a faixa de gasto relativa do
--     cliente dentro da gráfica (nunca um valor em R$); o plano libera o rótulo para quem vê o CRM.
-- Quem não comprou nos últimos 12 meses fica sem nota (a ficha mostra "sem compras").
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Notas
-- -----------------------------------------------------------------------------
-- checar: sem-auditoria public.customer_scores: dado calculado pela rotina diária a partir dos pedidos, que já são auditados; ninguém grava pela aplicação.
create table public.customer_scores (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid primary key references public.customers (id) on delete cascade,
  recency_score smallint not null check (recency_score between 1 and 5),
  frequency_score smallint not null check (frequency_score between 1 and 5),
  monetary_score smallint not null check (monetary_score between 1 and 5),
  label text not null check (label in ('campeao', 'fiel', 'promissor', 'em_risco', 'perdido')),
  computed_at timestamptz not null default now()
);

comment on table public.customer_scores is
  'Classificação RFV dos clientes (CRM), últimos 12 meses. Calculada pela rotina diária.';
comment on column public.customer_scores.monetary_score is
  'Nota de valor: não é lida direto pela API; sai pela função customer_rfv só com financeiro.ver.';

create index customer_scores_org_label_idx on public.customer_scores (organization_id, label);

alter table public.customer_scores enable row level security;
create policy "Ler classificação RFV" on public.customer_scores for select to authenticated
  using ((select private.has_any_permission(organization_id, 'pedidos.ver', 'crm.ver')));

-- Leitura sem a nota de valor; nada de gravar pela API.
revoke all on public.customer_scores from anon, authenticated;
grant select (organization_id, customer_id, recency_score, frequency_score, label, computed_at)
  on public.customer_scores to authenticated;

-- -----------------------------------------------------------------------------
-- Cálculo
-- -----------------------------------------------------------------------------
-- Compras: pedidos fora de orçamento e cancelado, nos últimos 12 meses; devoluções saem do
-- valor (mesma regra da ficha e dos segmentos). Cada nota vai de 1 a 5 pela posição do
-- cliente entre os clientes da gráfica que compraram no período (empates ficam na mesma nota;
-- a recência conta por dia, no fuso de São Paulo).
create or replace function private.crm_compute_rfv()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.customer_scores where true;

  with refunds as (
    select r.order_id, sum(r.refund_amount) as v
      from public.order_returns r
      join public.orders ro on ro.id = r.order_id
     where r.kind = 'devolucao'
       and coalesce(ro.confirmed_at, ro.created_at) >= now() - interval '12 months'
     group by r.order_id
  ),
  stats as (
    select o.organization_id, o.customer_id,
           max((coalesce(o.confirmed_at, o.created_at) at time zone 'America/Sao_Paulo')::date) as last_on,
           count(*) as n,
           greatest(sum(o.total - coalesce(d.v, 0)), 0) as total
      from public.orders o
      join public.customers c
        on c.id = o.customer_id and c.organization_id = o.organization_id
      left join refunds d on d.order_id = o.id
     where o.customer_id is not null
       and o.status not in ('orcamento', 'cancelado')
       and c.anonymized_at is null
       and coalesce(o.confirmed_at, o.created_at) >= now() - interval '12 months'
     group by o.organization_id, o.customer_id
  ),
  ranked as (
    -- Posição média dentro do empate (entre percent_rank e cume_dist): um cliente sozinho ou
    -- todos empatados ficam no meio (3), não na nota mais baixa. O round evita que um inteiro
    -- exato vire x,9999 no ponto flutuante e caia uma nota.
    select s.organization_id, s.customer_id,
           least(5, 1 + floor(round((2.5 * (percent_rank() over w_r + cume_dist() over w_r))::numeric, 9)))::smallint as r,
           least(5, 1 + floor(round((2.5 * (percent_rank() over w_f + cume_dist() over w_f))::numeric, 9)))::smallint as f,
           least(5, 1 + floor(round((2.5 * (percent_rank() over w_m + cume_dist() over w_m))::numeric, 9)))::smallint as m
      from stats s
    window w_r as (partition by s.organization_id order by s.last_on),
           w_f as (partition by s.organization_id order by s.n),
           w_m as (partition by s.organization_id order by s.total)
  )
  insert into public.customer_scores
    (organization_id, customer_id, recency_score, frequency_score, monetary_score, label)
  select k.organization_id, k.customer_id, k.r, k.f, k.m,
         case
           when k.r >= 4 and round((k.f + k.m) / 2.0) >= 4 then 'campeao'
           when k.r >= 3 and round((k.f + k.m) / 2.0) >= 3 then 'fiel'
           when k.r >= 3 then 'promissor'
           when round((k.f + k.m) / 2.0) >= 3 then 'em_risco'
           else 'perdido'
         end
    from ranked k;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function private.crm_compute_rfv() from public, anon, authenticated;

-- Rotina diária (6h30 em São Paulo), depois da recompra.
select cron.schedule('crm-rfv', '30 9 * * *', $$select private.crm_compute_rfv()$$);

-- -----------------------------------------------------------------------------
-- Leitura na ficha, com a nota de valor só para quem vê o financeiro
-- -----------------------------------------------------------------------------
create or replace function public.customer_rfv(p_customer uuid)
returns table (
  recency_score smallint,
  frequency_score smallint,
  monetary_score smallint,
  label text,
  computed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.recency_score, s.frequency_score,
         case when private.has_permission(s.organization_id, 'financeiro.ver')
              then s.monetary_score end,
         s.label, s.computed_at
    from public.customer_scores s
   where s.customer_id = p_customer
     and private.has_any_permission(s.organization_id, 'pedidos.ver', 'crm.ver')
$$;

comment on function public.customer_rfv(uuid) is
  'Classificação RFV de um cliente (pedidos.ver ou crm.ver). A nota de valor só com financeiro.ver.';

revoke all on function public.customer_rfv(uuid) from public, anon;
grant execute on function public.customer_rfv(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- LGPD: anonimizar o cliente apaga a classificação
-- -----------------------------------------------------------------------------
create or replace function private.customers_anonymize_scores()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.customer_scores where customer_id = new.id;
  return null;
end;
$$;

revoke all on function private.customers_anonymize_scores() from public, anon, authenticated;

create trigger customers_anonymize_scores
  after update of anonymized_at on public.customers
  for each row when (old.anonymized_at is null and new.anonymized_at is not null)
  execute function private.customers_anonymize_scores();

-- -----------------------------------------------------------------------------
-- Segmentos: filtro pelo rótulo RFV
-- -----------------------------------------------------------------------------
create or replace function private.valid_segment_filters(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  k text;
  v jsonb;
  n numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return false;
  end if;
  for k, v in select e.key, e.value from jsonb_each(p) e loop
    case k
      when 'inactive_days_min' then
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if n <> trunc(n) or n not between 1 and 3650 then return false; end if;
      when 'first_purchase_from', 'first_purchase_to' then
        if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
        begin
          perform (v #>> '{}')::date;
        exception when others then
          return false;
        end;
      when 'total_min', 'total_max' then
        if jsonb_typeof(v) <> 'number' then return false; end if;
        n := (v #>> '{}')::numeric;
        if n not between 0 and 1000000000 then return false; end if;
      when 'tags' then
        if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) not between 1 and 20 then return false; end if;
        if exists (select 1 from jsonb_array_elements(v) t
                    where jsonb_typeof(t) <> 'string' or char_length(t #>> '{}') not between 1 and 30) then
          return false;
        end if;
      when 'owner' then
        if jsonb_typeof(v) <> 'string'
           or ((v #>> '{}') <> 'nenhum'
               and (v #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
          return false;
        end if;
      when 'city' then
        if jsonb_typeof(v) <> 'string' or char_length(btrim(v #>> '{}')) not between 1 and 80 then return false; end if;
      when 'origin' then
        if jsonb_typeof(v) <> 'string'
           or (v #>> '{}') not in ('balcao', 'shopee', 'whatsapp') then
          return false;
        end if;
      when 'consent_channel' then
        if jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('whatsapp', 'email', 'sms') then return false; end if;
      when 'consent_status' then
        if jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('aceita', 'recusa', 'sem_registro') then
          return false;
        end if;
      when 'rfv_label' then
        if jsonb_typeof(v) <> 'string'
           or (v #>> '{}') not in ('campeao', 'fiel', 'promissor', 'em_risco', 'perdido', 'sem_compras') then
          return false;
        end if;
      when 'include_inactive' then
        if jsonb_typeof(v) <> 'boolean' then return false; end if;
      else
        return false;
    end case;
  end loop;
  -- Canal e situação do consentimento andam juntos; faixas na ordem certa.
  return (p ? 'consent_channel') = (p ? 'consent_status')
    and (p ->> 'first_purchase_from' is null or p ->> 'first_purchase_to' is null
         or (p ->> 'first_purchase_from')::date <= (p ->> 'first_purchase_to')::date)
    and (p ->> 'total_min' is null or p ->> 'total_max' is null
         or (p ->> 'total_min')::numeric <= (p ->> 'total_max')::numeric);
end;
$$;

revoke all on function private.valid_segment_filters(jsonb) from public, anon;
grant execute on function private.valid_segment_filters(jsonb) to authenticated;

-- Mesma função do PR 5, com o filtro rfv_label ("sem_compras" = sem nota nos últimos 12 meses).
create or replace function private.segment_rows(p_org uuid, p_filters jsonb)
returns table (
  customer_id uuid,
  name text,
  email text,
  whatsapp text,
  phone text,
  city text,
  state text,
  tags text[],
  owner_id uuid,
  orders_count integer,
  first_purchase_at timestamptz,
  last_purchase_at timestamptz,
  total_bought numeric,
  consent_whatsapp boolean,
  consent_email boolean,
  consent_sms boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with refunds as (
    select r.order_id, sum(r.refund_amount) as v
      from public.order_returns r
     where r.organization_id = p_org and r.kind = 'devolucao'
     group by r.order_id
  ),
  stats as (
    -- Compras: pedidos fora de orçamento e cancelado; devoluções saem do total
    -- (a mesma regra do resumo da ficha do cliente).
    select o.customer_id,
           count(*)::integer as n,
           min(coalesce(o.confirmed_at, o.created_at)) as first_at,
           max(coalesce(o.confirmed_at, o.created_at)) as last_at,
           sum(o.total - coalesce(d.v, 0)) as total
      from public.orders o
      left join refunds d on d.order_id = o.id
     where o.organization_id = p_org and o.customer_id is not null
       and o.status not in ('orcamento', 'cancelado')
     group by o.customer_id
  ),
  latest_consent as (
    -- Último registro por cliente e canal, só desta gráfica (usa o índice por gráfica).
    select distinct on (cc.customer_id, cc.channel) cc.customer_id, cc.channel, cc.granted
      from public.customer_consents cc
     where cc.organization_id = p_org
     order by cc.customer_id, cc.channel, cc.recorded_at desc, cc.seq desc
  ),
  consent as (
    select cs.customer_id,
           bool_or(cs.granted) filter (where cs.channel = 'whatsapp') as w,
           bool_or(cs.granted) filter (where cs.channel = 'email') as e,
           bool_or(cs.granted) filter (where cs.channel = 'sms') as s
      from latest_consent cs
     group by cs.customer_id
  ),
  today as (select (now() at time zone 'America/Sao_Paulo')::date as d)
  select c.id, c.name, c.email, c.whatsapp, c.phone, c.city, c.state, c.tags, c.owner_id,
         coalesce(st.n, 0), st.first_at, st.last_at, coalesce(st.total, 0),
         k.w, k.e, k.s
    from public.customers c
    left join stats st on st.customer_id = c.id
    left join consent k on k.customer_id = c.id
    left join public.customer_scores sc
      on sc.customer_id = c.id and sc.organization_id = p_org
    cross join today
   where c.organization_id = p_org
     and c.anonymized_at is null
     and (coalesce((p_filters ->> 'include_inactive')::boolean, false) or c.active)
     and (p_filters ->> 'inactive_days_min' is null
          or (st.last_at is not null
              and today.d - (st.last_at at time zone 'America/Sao_Paulo')::date
                  >= (p_filters ->> 'inactive_days_min')::integer))
     and (p_filters ->> 'first_purchase_from' is null
          or (st.first_at at time zone 'America/Sao_Paulo')::date >= (p_filters ->> 'first_purchase_from')::date)
     and (p_filters ->> 'first_purchase_to' is null
          or (st.first_at at time zone 'America/Sao_Paulo')::date <= (p_filters ->> 'first_purchase_to')::date)
     and (p_filters ->> 'total_min' is null
          or coalesce(st.total, 0) >= (p_filters ->> 'total_min')::numeric)
     and (p_filters ->> 'total_max' is null
          or coalesce(st.total, 0) <= (p_filters ->> 'total_max')::numeric)
     and (p_filters -> 'tags' is null
          or c.tags && array(select jsonb_array_elements_text(p_filters -> 'tags')))
     and (p_filters ->> 'owner' is null
          or (p_filters ->> 'owner' = 'nenhum' and c.owner_id is null)
          or c.owner_id::text = p_filters ->> 'owner')
     and (p_filters ->> 'city' is null
          or lower(btrim(c.city)) = lower(btrim(p_filters ->> 'city')))
     and (p_filters ->> 'origin' is null or c.origin::text = p_filters ->> 'origin')
     and (p_filters ->> 'consent_channel' is null
          or (case p_filters ->> 'consent_status'
                when 'aceita' then (case p_filters ->> 'consent_channel'
                                      when 'whatsapp' then k.w when 'email' then k.e else k.s end) is true
                when 'recusa' then (case p_filters ->> 'consent_channel'
                                      when 'whatsapp' then k.w when 'email' then k.e else k.s end) is false
                else (case p_filters ->> 'consent_channel'
                        when 'whatsapp' then k.w when 'email' then k.e else k.s end) is null
              end))
     and (p_filters ->> 'rfv_label' is null
          or (p_filters ->> 'rfv_label' = 'sem_compras' and sc.customer_id is null)
          or sc.label = p_filters ->> 'rfv_label')
$$;

revoke all on function private.segment_rows(uuid, jsonb) from public, anon, authenticated;

-- Primeira carga.
select private.crm_compute_rfv();
