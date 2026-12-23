-- =============================================================================
-- CRM, onda B, PR 6: recompra prevista (docs/fases/crm-plano.md, ideia 5)
--   * customer_repurchase_forecasts: para cada cliente e categoria de produto com ao menos
--     2 compras (em dias diferentes, nos últimos 3 anos), o intervalo médio entre elas e a
--     data prevista da próxima. Recalculada pela rotina diária; ninguém grava pela tela.
--   * crm_settings ganha a regra "recompra": sugere o follow-up N dias antes da data
--     prevista (padrão 14, ligada).
--   * customer_tasks ganha a categoria da sugestão, para não repetir a do mesmo ciclo.
-- Decisão do usuário em 2026-12-23: por categoria, não por produto.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Previsões
-- -----------------------------------------------------------------------------
create table public.customer_repurchase_forecasts (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  category_id uuid not null references public.product_categories (id) on delete cascade,
  purchases integer not null check (purchases >= 2),
  avg_interval_days integer not null check (avg_interval_days between 7 and 730),
  -- Datas no fuso de São Paulo.
  last_purchase_on date not null,
  next_expected_on date not null,
  computed_at timestamptz not null default now(),
  primary key (customer_id, category_id)
);

comment on table public.customer_repurchase_forecasts is
  'Recompra prevista por cliente e categoria (CRM). Calculada pela rotina diária.';

create index customer_repurchase_forecasts_org_idx
  on public.customer_repurchase_forecasts (organization_id, next_expected_on);
create index customer_repurchase_forecasts_category_idx
  on public.customer_repurchase_forecasts (category_id);

-- checar: sem-auditoria public.customer_repurchase_forecasts: dado calculado pela rotina, refeito todo dia; ninguém grava pela tela.
alter table public.customer_repurchase_forecasts enable row level security;
-- Histórico de compra: as mesmas permissões do resumo da ficha (customer_summary).
create policy "Ler recompra prevista" on public.customer_repurchase_forecasts for select to authenticated
  using ((select private.has_any_permission(organization_id, 'pedidos.ver', 'crm.ver')));

revoke all on public.customer_repurchase_forecasts from anon, authenticated;
grant select on public.customer_repurchase_forecasts to authenticated;

-- -----------------------------------------------------------------------------
-- Regra nas configurações do CRM
-- -----------------------------------------------------------------------------
alter table public.crm_settings
  add column repurchase_enabled boolean not null default true,
  add column repurchase_days smallint not null default 14 check (repurchase_days between 1 and 60);

grant insert (repurchase_enabled, repurchase_days) on public.crm_settings to authenticated;
grant update (repurchase_enabled, repurchase_days) on public.crm_settings to authenticated;

-- -----------------------------------------------------------------------------
-- Categoria da sugestão de recompra (só a rotina preenche: fica fora dos grants)
-- -----------------------------------------------------------------------------
alter table public.customer_tasks
  add column product_category_id uuid references public.product_categories (id) on delete set null;

create index customer_tasks_category_idx on public.customer_tasks (product_category_id)
  where product_category_id is not null;
create unique index customer_tasks_open_repurchase_idx
  on public.customer_tasks (customer_id, product_category_id)
  where status = 'aberta' and source = 'recompra' and product_category_id is not null;

-- -----------------------------------------------------------------------------
-- Cálculo
-- -----------------------------------------------------------------------------
create or replace function private.crm_compute_repurchase()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.customer_repurchase_forecasts where true;

  insert into public.customer_repurchase_forecasts
    (organization_id, customer_id, category_id, purchases, avg_interval_days,
     last_purchase_on, next_expected_on)
  select a.organization_id, a.customer_id, a.category_id, a.n, a.avg_days,
         a.last_on, a.last_on + a.avg_days
    from (
      select b.organization_id, b.customer_id, b.category_id,
             count(*)::integer as n,
             max(b.d) as last_on,
             round((max(b.d) - min(b.d))::numeric / (count(*) - 1))::integer as avg_days
        from (
          -- Uma compra por dia e categoria (dois pedidos no mesmo dia contam uma vez).
          select o.organization_id, o.customer_id, p.category_id,
                 (coalesce(o.confirmed_at, o.created_at) at time zone 'America/Sao_Paulo')::date as d
            from public.orders o
            join public.customers c
              on c.id = o.customer_id and c.organization_id = o.organization_id
            join public.order_items i
              on i.order_id = o.id and i.organization_id = o.organization_id
            join public.product_variants v
              on v.id = i.variant_id and v.organization_id = o.organization_id
            join public.products p
              on p.id = v.product_id and p.organization_id = o.organization_id
            join public.product_categories pc
              on pc.id = p.category_id and pc.organization_id = o.organization_id
           where o.customer_id is not null
             and o.status not in ('orcamento', 'cancelado')
             and c.anonymized_at is null
             -- Item devolvido por inteiro não conta como compra.
             and i.quantity - private.item_returned(i.id) > 0
             and coalesce(o.confirmed_at, o.created_at) >= now() - interval '3 years'
           group by 1, 2, 3, 4
        ) b
       group by b.organization_id, b.customer_id, b.category_id
      having count(*) >= 2
    ) a
   where a.avg_days between 7 and 730;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function private.crm_compute_repurchase() from public, anon, authenticated;

-- Sugere o follow-up N dias antes da data prevista; passou 30 dias da data, a regra de
-- cliente sem comprar cuida. Uma sugestão por ciclo (depois da última compra da categoria), e
-- nunca na primeira metade do intervalo (cliente que compra a cada poucos dias).
create or replace function private.crm_generate_repurchase_follow_ups()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_due timestamptz := (v_today + time '09:00') at time zone 'America/Sao_Paulo';
  v_n integer;
begin
  -- Sugestão em aberto de um ciclo que já passou (o cliente comprou de novo) é cancelada.
  update public.customer_tasks t
     set status = 'cancelada'
    from public.customer_repurchase_forecasts f
   where t.source = 'recompra' and t.status = 'aberta'
     and t.customer_id = f.customer_id and t.product_category_id = f.category_id
     and t.created_at < ((f.last_purchase_on + 1) + time '00:00') at time zone 'America/Sao_Paulo';

  insert into public.customer_tasks
    (organization_id, customer_id, product_category_id, kind, title, assigned_to, due_at,
     source, created_by)
  select f.organization_id, f.customer_id, f.category_id,
         private.crm_task_kind(c.id, c.whatsapp),
         left('Recompra prevista: ' || pc.name || ', por volta de '
              || to_char(f.next_expected_on, 'DD/MM'), 160),
         private.crm_assignee(f.organization_id, c.owner_id,
           (select o.seller_id from public.orders o
             where o.customer_id = f.customer_id and o.organization_id = f.organization_id
               and o.status not in ('orcamento', 'cancelado')
             order by coalesce(o.confirmed_at, o.created_at) desc
             limit 1)),
         v_due, 'recompra', null
    from public.customer_repurchase_forecasts f
    join public.customers c on c.id = f.customer_id and c.organization_id = f.organization_id
    join public.product_categories pc
      on pc.id = f.category_id and pc.organization_id = f.organization_id
    left join public.crm_settings s on s.organization_id = f.organization_id
   where coalesce(s.repurchase_enabled, true)
     and c.active and c.anonymized_at is null
     and v_today between greatest(f.next_expected_on - coalesce(s.repurchase_days, 14),
                                  f.last_purchase_on + ceil(f.avg_interval_days / 2.0)::integer)
                     and f.next_expected_on + 30
     and not exists (
       select 1 from public.customer_tasks t
        where t.customer_id = f.customer_id and t.product_category_id = f.category_id
          and t.source = 'recompra'
          and t.created_at >= ((f.last_purchase_on + 1) + time '00:00') at time zone 'America/Sao_Paulo'
     )
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function private.crm_generate_repurchase_follow_ups() from public, anon, authenticated;

create or replace function private.crm_repurchase_daily()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.crm_compute_repurchase();
  return private.crm_generate_repurchase_follow_ups();
end;
$$;

revoke all on function private.crm_repurchase_daily() from public, anon, authenticated;

-- 6h15 em São Paulo (depois da rotina de follow-ups).
select cron.schedule('crm-recompra', '15 9 * * *', $$select private.crm_repurchase_daily()$$);

-- -----------------------------------------------------------------------------
-- LGPD: anonimizar apaga as previsões do cliente
-- -----------------------------------------------------------------------------
create or replace function private.customers_anonymize_repurchase()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.customer_repurchase_forecasts where customer_id = new.id;
  return null;
end;
$$;

revoke all on function private.customers_anonymize_repurchase() from public, anon, authenticated;

create trigger customers_anonymize_repurchase
  after update of anonymized_at on public.customers
  for each row when (old.anonymized_at is null and new.anonymized_at is not null)
  execute function private.customers_anonymize_repurchase();

-- Primeira carga.
select private.crm_compute_repurchase();
