-- =============================================================================
-- CRM, onda A, PR 5: segmentos de clientes e exportação CSV (docs/fases/crm-plano.md)
--   * customer_segments: filtros salvos (jsonb validado aqui e por zod na aplicação).
--   * segment_preview: quantos e quais clientes entram (crm.ver). Valores comprados só
--     para quem vê o financeiro.
--   * segment_export: lista para CSV (crm.gerenciar), por padrão só quem aceitou ofertas
--     no canal escolhido; cada exportação fica na auditoria (quem, quando, quantas linhas).
-- =============================================================================

-- Exportação entra como ação própria na auditoria.
alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('INSERT', 'UPDATE', 'DELETE', 'PASSWORD_RESET', 'MFA_RESET', 'EXPORT'));

-- Filtros aceitos (chaves fechadas, tipos e limites).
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

-- Usada no CHECK de customer_segments: quem grava precisa poder executá-la (não lê dados).
revoke all on function private.valid_segment_filters(jsonb) from public, anon;
grant execute on function private.valid_segment_filters(jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- Segmentos salvos
-- -----------------------------------------------------------------------------
create table public.customer_segments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  filters jsonb not null default '{}'::jsonb check (private.valid_segment_filters(filters)),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.customer_segments is 'Segmentos de clientes do CRM (filtros salvos).';

create unique index customer_segments_name_idx on public.customer_segments (organization_id, lower(name));
create index customer_segments_created_by_idx on public.customer_segments (created_by)
  where created_by is not null;

create trigger customer_segments_set_updated_at before update on public.customer_segments
  for each row execute function private.set_updated_at();
create trigger customer_segments_audit after insert or update or delete on public.customer_segments
  for each row execute function private.audit_row_change();

alter table public.customer_segments enable row level security;
create policy "Ler segmentos" on public.customer_segments for select to authenticated
  using ((select private.has_permission(organization_id, 'crm.ver')));
create policy "Criar segmentos" on public.customer_segments for insert to authenticated
  with check ((select private.has_permission(organization_id, 'crm.gerenciar')));
create policy "Alterar segmentos" on public.customer_segments for update to authenticated
  using ((select private.has_permission(organization_id, 'crm.gerenciar')))
  with check ((select private.has_permission(organization_id, 'crm.gerenciar')));
create policy "Apagar segmentos" on public.customer_segments for delete to authenticated
  using ((select private.has_permission(organization_id, 'crm.gerenciar')));

revoke all on public.customer_segments from anon;
revoke insert, update on public.customer_segments from authenticated;
grant insert (organization_id, name, filters) on public.customer_segments to authenticated;
grant update (name, filters) on public.customer_segments to authenticated;

-- -----------------------------------------------------------------------------
-- Clientes de um segmento (uso interno; as funções públicas conferem a permissão)
-- -----------------------------------------------------------------------------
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
$$;

revoke all on function private.segment_rows(uuid, jsonb) from public, anon, authenticated;

-- Confere filtros e permissões comuns à prévia e à exportação. Devolve se a pessoa vê valores.
create or replace function private.segment_guard(p_org uuid, p_filters jsonb, p_perm text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_money boolean;
begin
  if not private.has_permission(p_org, p_perm) then
    raise exception 'Sem permissão para segmentos de clientes.' using errcode = '42501';
  end if;
  if not private.valid_segment_filters(p_filters) then
    raise exception 'Filtros do segmento inválidos.' using errcode = '22023';
  end if;
  v_money := private.has_permission(p_org, 'financeiro.ver');
  if not v_money and (p_filters ? 'total_min' or p_filters ? 'total_max') then
    raise exception 'O filtro por valor comprado é só para quem vê o financeiro.' using errcode = '42501';
  end if;
  return v_money;
end;
$$;

revoke all on function private.segment_guard(uuid, jsonb, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Prévia na tela
-- -----------------------------------------------------------------------------
create or replace function public.segment_preview(p_org uuid, p_filters jsonb, p_limit integer default 50)
returns table (
  total_count bigint,
  customer_id uuid,
  name text,
  city text,
  state text,
  tags text[],
  owner_id uuid,
  orders_count integer,
  last_purchase_at timestamptz,
  total_bought numeric,
  consent_whatsapp boolean,
  consent_email boolean,
  consent_sms boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_money boolean := private.segment_guard(p_org, p_filters, 'crm.ver');
begin
  return query
  select count(*) over (), r.customer_id, r.name, r.city, r.state, r.tags, r.owner_id,
         r.orders_count, r.last_purchase_at,
         case when v_money then r.total_bought end,
         r.consent_whatsapp, r.consent_email, r.consent_sms
    from private.segment_rows(p_org, p_filters) r
   order by r.name, r.customer_id
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

comment on function public.segment_preview(uuid, jsonb, integer) is
  'Prévia de um segmento de clientes (crm.ver). Valores comprados só com financeiro.ver.';

revoke all on function public.segment_preview(uuid, jsonb, integer) from public, anon;
grant execute on function public.segment_preview(uuid, jsonb, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- Exportação (CSV na aplicação)
-- -----------------------------------------------------------------------------
-- Devolve um único jsonb (o PostgREST corta conjuntos em max_rows; um valor só, não).
-- Só sai o contato do canal escolhido, e quem recusou ofertas nele nunca sai. Desmarcar
-- "só quem aceitou" inclui apenas quem nunca respondeu.
create or replace function public.segment_export(
  p_org uuid,
  p_filters jsonb,
  p_channel text,
  p_only_consented boolean default true,
  p_segment uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_money boolean := private.segment_guard(p_org, p_filters, 'crm.gerenciar');
  v_only boolean := coalesce(p_only_consented, true);
  v_limit constant integer := 10000;
  v_rows jsonb;
  v_count integer;
begin
  if p_channel is null or p_channel not in ('whatsapp', 'email', 'sms') then
    raise exception 'Escolha o canal da exportação.' using errcode = '22023';
  end if;
  if p_segment is not null
     and not exists (select 1 from public.customer_segments s
                      where s.id = p_segment and s.organization_id = p_org) then
    raise exception 'Segmento não encontrado.' using errcode = '22023';
  end if;
  -- Até 10 exportações por hora por pessoa.
  if not public.rate_limit_hit('segment_export:' || (select auth.uid())::text, 10, 3600) then
    raise exception 'Muitas exportações seguidas. Tente de novo daqui a pouco.' using errcode = 'P0001';
  end if;

  with picked as (
    select r.*,
           case p_channel when 'whatsapp' then r.consent_whatsapp
                          when 'email' then r.consent_email
                          else r.consent_sms end as ok,
           case p_channel when 'whatsapp' then r.whatsapp
                          when 'email' then r.email
                          else coalesce(r.phone, r.whatsapp) end as contact
      from private.segment_rows(p_org, p_filters) r
  )
  select count(*)::integer,
         coalesce(jsonb_agg(jsonb_build_object(
           'name', p.name, 'contact', p.contact, 'city', p.city, 'state', p.state,
           'tags', to_jsonb(p.tags), 'orders_count', p.orders_count,
           'last_purchase_at', p.last_purchase_at,
           'total_bought', case when v_money then p.total_bought end,
           'consented', p.ok
         ) order by p.name, p.customer_id), '[]'::jsonb)
    into v_count, v_rows
    from picked p
   where p.contact is not null
     and p.ok is not false
     and (not v_only or p.ok is true);

  if v_count > v_limit then
    raise exception 'O segmento tem % clientes; o limite da exportação é %. Refine os filtros.',
      v_count, v_limit using errcode = '22023';
  end if;

  insert into public.audit_log
    (organization_id, table_name, record_id, action, new_data, actor_id)
  values
    (p_org, 'customer_segments', p_segment::text, 'EXPORT',
     jsonb_build_object('filtros', p_filters, 'canal', p_channel, 'so_quem_aceitou', v_only,
                        'com_valores', v_money, 'linhas', v_count),
     (select auth.uid()));

  return v_rows;
end;
$$;

comment on function public.segment_export(uuid, jsonb, text, boolean, uuid) is
  'Lista de um segmento para exportar (crm.gerenciar), com o contato do canal escolhido. Registra a exportação na auditoria.';

revoke all on function public.segment_export(uuid, jsonb, text, boolean, uuid) from public, anon;
grant execute on function public.segment_export(uuid, jsonb, text, boolean, uuid) to authenticated;
