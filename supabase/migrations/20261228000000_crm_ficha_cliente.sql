-- =============================================================================
-- CRM, onda A, PR 2: ficha do cliente, condições comerciais e refazer pedido
-- (docs/fases/crm-plano.md)
--   Decisão do usuário em 2026-12-22: o desconto padrão do cliente só vem preenchido
--   na venda e no orçamento. Acima do limite do vendedor, a liberação do gerente
--   continua sendo pedida, como antes (o banco segue conferindo em bind_order_discount).
--   * customers.default_payment_terms_days (0 a 180) e default_discount_pct (0 a 100).
--   * orders.payment_terms_days: o prazo do cliente fica guardado no pedido e soma ao
--     prazo de recebimento da forma de pagamento no vencimento da conta a receber.
--     Prazo maior que o do cadastro do cliente só com crm.gerenciar ou financeiro.gerenciar,
--     e a venda concluída não muda de prazo.
--   * orders.reorder_of_id: pedido refeito a partir de outro (referência da arte).
--   * customer_summary: resumo da ficha (compras sem devoluções, ticket médio,
--     última compra, orçamentos em aberto e contas vencidas).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Condições comerciais do cliente
-- -----------------------------------------------------------------------------
alter table public.customers
  add column default_payment_terms_days smallint not null default 0
    check (default_payment_terms_days between 0 and 180),
  add column default_discount_pct numeric(5, 2) not null default 0
    check (default_discount_pct between 0 and 100);

comment on column public.customers.default_payment_terms_days is
  'Prazo para pagar (dias) que vem preenchido no pedido e na venda.';
comment on column public.customers.default_discount_pct is
  'Desconto (%) que vem preenchido no pedido e na venda. Não dispensa a liberação acima do limite do vendedor.';

-- Etiquetas, responsável e condições comerciais são do CRM ou do cadastro: quem só
-- gerencia pedidos não muda (nem pelo PostgREST).
create or replace function private.customers_check_crm()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and new.anonymized_at is null
     and (case when tg_op = 'INSERT'
               then cardinality(new.tags) > 0 or new.owner_id is not null
                    or new.default_payment_terms_days <> 0 or new.default_discount_pct <> 0
               else new.tags is distinct from old.tags
                    or new.owner_id is distinct from old.owner_id
                    or new.default_payment_terms_days is distinct from old.default_payment_terms_days
                    or new.default_discount_pct is distinct from old.default_discount_pct
          end)
     and not private.has_any_permission(new.organization_id, 'crm.gerenciar', 'cadastros.gerenciar') then
    raise exception 'Só quem gerencia o CRM ou o cadastro muda etiquetas, responsável e condições comerciais.'
      using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.anonymized_at is not null
     and (new.tags is distinct from old.tags or new.owner_id is distinct from old.owner_id
          or new.referred_by_customer_id is distinct from old.referred_by_customer_id
          or new.default_payment_terms_days is distinct from old.default_payment_terms_days
          or new.default_discount_pct is distinct from old.default_discount_pct) then
    raise exception 'Cliente anonimizado não pode ser editado.' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(new.tags) t where t <> btrim(t) or char_length(t) not between 1 and 30) then
    raise exception 'Cada etiqueta precisa ter de 1 a 30 caracteres.' using errcode = '23514';
  end if;
  if new.owner_id is not null
     and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not exists (
       select 1 from public.organization_members m
        where m.organization_id = new.organization_id and m.user_id = new.owner_id
     ) then
    raise exception 'O responsável precisa ser da equipe da gráfica.' using errcode = '42501';
  end if;
  if new.referred_by_customer_id is not null
     and (tg_op = 'INSERT' or new.referred_by_customer_id is distinct from old.referred_by_customer_id)
     and not exists (
       select 1 from public.customers c
        where c.id = new.referred_by_customer_id and c.organization_id = new.organization_id
          and c.anonymized_at is null
     ) then
    raise exception 'Cliente que indicou não encontrado.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.customers_check_crm() from public, anon, authenticated;

drop trigger customers_check_crm on public.customers;
create trigger customers_check_crm
  before insert or update of tags, owner_id, referred_by_customer_id,
    default_payment_terms_days, default_discount_pct on public.customers
  for each row execute function private.customers_check_crm();

-- -----------------------------------------------------------------------------
-- Pedido: prazo para pagar e pedido de origem
-- -----------------------------------------------------------------------------
alter table public.orders
  add column payment_terms_days smallint not null default 0
    check (payment_terms_days between 0 and 180),
  add column reorder_of_id uuid references public.orders (id) on delete set null,
  add constraint orders_not_self_reorder check (reorder_of_id <> id);

comment on column public.orders.payment_terms_days is
  'Prazo para o cliente pagar (dias), somado ao prazo de recebimento da forma de pagamento.';
comment on column public.orders.reorder_of_id is
  'Pedido refeito: o pedido de origem, com a arte aprovada como referência.';

create index orders_reorder_of_idx on public.orders (reorder_of_id) where reorder_of_id is not null;

-- O update em orders é liberado coluna a coluna (20261011): as novas entram aqui.
-- Regras nos gatilhos abaixo e em orders_sale_rules.
grant update (payment_terms_days, reorder_of_id) on public.orders to authenticated;

-- Prazo além do combinado no cadastro do cliente é decisão do CRM ou do financeiro
-- (senão o vendedor empurraria o vencimento de quem está devendo).
create or replace function private.orders_check_terms()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and (tg_op = 'INSERT' or new.payment_terms_days is distinct from old.payment_terms_days)
     and new.payment_terms_days > coalesce((
           select c.default_payment_terms_days from public.customers c
            where c.id = new.customer_id and c.organization_id = new.organization_id), 0)
     and not private.has_any_permission(new.organization_id, 'crm.gerenciar', 'financeiro.gerenciar') then
    raise exception 'Prazo maior que o do cadastro do cliente: só quem gerencia o CRM ou o financeiro.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.orders_check_terms() from public, anon, authenticated;

create trigger orders_check_terms
  before insert or update of payment_terms_days on public.orders
  for each row execute function private.orders_check_terms();

-- O pedido de origem é da mesma gráfica, já saiu do orçamento, não foi cancelado e não
-- muda depois.
create or replace function private.orders_check_reorder()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.reorder_of_id is not null
     and new.reorder_of_id is distinct from old.reorder_of_id
     and new.reorder_of_id is not null then
    raise exception 'O pedido de origem não muda.' using errcode = '23514';
  end if;
  if new.reorder_of_id is not null
     and (tg_op = 'INSERT' or new.reorder_of_id is distinct from old.reorder_of_id)
     and not exists (
       select 1 from public.orders o
        where o.id = new.reorder_of_id and o.organization_id = new.organization_id
          and o.status not in ('orcamento', 'cancelado')
     ) then
    raise exception 'Pedido de origem não encontrado.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.orders_check_reorder() from public, anon, authenticated;

create trigger orders_check_reorder
  before insert or update of reorder_of_id on public.orders
  for each row execute function private.orders_check_reorder();

-- Campos do pedido vindos da tela (create_order, update_order e create_sale passam por aqui).
-- payment_terms_days só muda quando vem no pedido; reorder_of_id só é gravado uma vez.
create or replace function private.apply_order_fields(p_order uuid, p_fields jsonb)
returns void
language sql
set search_path = ''
as $$
  update public.orders
  set channel = coalesce((p_fields ->> 'channel')::public.sales_channel, channel),
      customer_id = nullif(p_fields ->> 'customer_id', '')::uuid,
      customer_name = p_fields ->> 'customer_name',
      customer_phone = nullif(p_fields ->> 'customer_phone', ''),
      needs_art = coalesce((p_fields ->> 'needs_art')::boolean, needs_art),
      due_date = nullif(p_fields ->> 'due_date', '')::date,
      payment_method_id = nullif(p_fields ->> 'payment_method_id', '')::uuid,
      shipping = coalesce((p_fields ->> 'shipping')::numeric, 0),
      discount = coalesce((p_fields ->> 'discount')::numeric, 0),
      notes = nullif(p_fields ->> 'notes', ''),
      internal_notes = case when p_fields ? 'internal_notes'
                            then nullif(btrim(p_fields ->> 'internal_notes'), '')
                            else internal_notes end,
      payment_terms_days = case when p_fields ? 'payment_terms_days'
                                then coalesce(nullif(p_fields ->> 'payment_terms_days', '')::smallint, 0)
                                else payment_terms_days end,
      reorder_of_id = case when reorder_of_id is null
                           then nullif(p_fields ->> 'reorder_of_id', '')::uuid
                           else reorder_of_id end
  where id = p_order
$$;

revoke all on function private.apply_order_fields(uuid, jsonb) from public;

-- Conta a receber: vencimento = confirmação + prazo da forma de pagamento + prazo do cliente.
create or replace function private.sync_order_receivable(p_order uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  r public.receivables;
  v_fee_pct numeric := 0;
  v_days integer := 0;
  v_fee numeric;
begin
  select id, organization_id, number, status, total, customer_name, channel, payment_method_id,
         confirmed_at, channel_fee, payment_terms_days
  into o from public.orders where id = p_order;
  if o.id is null then
    return;
  end if;

  select * into r from public.receivables where order_id = p_order for update;

  if o.status in ('orcamento', 'cancelado') then
    if r.id is not null and r.status = 'aberto' then
      update public.receivables set status = 'cancelado' where id = r.id;
    end if;
    return;
  end if;

  if o.payment_method_id is not null then
    select fee_pct, settlement_days into v_fee_pct, v_days
    from public.payment_methods where id = o.payment_method_id;
  end if;
  v_days := coalesce(v_days, 0) + coalesce(o.payment_terms_days, 0);
  v_fee := least(coalesce(o.channel_fee, round(o.total * coalesce(v_fee_pct, 0) / 100, 2)), o.total);

  if r.id is null then
    insert into public.receivables
      (organization_id, order_id, description, customer_name, channel, payment_method_id, gross, fee, due_date, created_by)
    values
      (o.organization_id, o.id, 'Pedido #' || o.number, o.customer_name, o.channel, o.payment_method_id,
       o.total, v_fee,
       (coalesce(o.confirmed_at, now()) at time zone 'America/Sao_Paulo')::date + v_days,
       (select auth.uid()));
  elsif r.status <> 'recebido' then
    update public.receivables
    set gross = o.total,
        fee = v_fee,
        customer_name = o.customer_name,
        channel = o.channel,
        payment_method_id = o.payment_method_id,
        -- Recalcula quando a forma muda ou a conta cancelada reabre (o prazo pode ter
        -- mudado nesse meio-tempo); senão mantém o que o financeiro ajustou.
        due_date = case
          when r.payment_method_id is distinct from o.payment_method_id or r.status = 'cancelado'
            then (coalesce(o.confirmed_at, now()) at time zone 'America/Sao_Paulo')::date + v_days
          else r.due_date
        end,
        status = 'aberto'
    where id = r.id;
  end if;
end;
$$;

revoke all on function private.sync_order_receivable(uuid) from public;

-- Prazo do cliente mudou no pedido: a conta em aberto e ainda não vencida acompanha
-- (a vencida segue como está: quem negocia prazo de dívida é o financeiro, na conta).
create or replace function private.orders_terms_receivable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.receivables r
     set due_date = (coalesce(new.confirmed_at, now()) at time zone 'America/Sao_Paulo')::date
                    + coalesce((select m.settlement_days from public.payment_methods m
                                 where m.id = new.payment_method_id), 0)
                    + new.payment_terms_days
   where r.order_id = new.id and r.status = 'aberto'
     and r.due_date >= (now() at time zone 'America/Sao_Paulo')::date;
  return null;
end;
$$;

revoke all on function private.orders_terms_receivable() from public, anon, authenticated;

create trigger orders_terms_receivable
  after update of payment_terms_days on public.orders
  for each row when (old.payment_terms_days is distinct from new.payment_terms_days)
  execute function private.orders_terms_receivable();

-- -----------------------------------------------------------------------------
-- Resumo da ficha do cliente
-- -----------------------------------------------------------------------------
create or replace function public.customer_summary(p_customer uuid)
returns table (
  orders_count integer,
  total_bought numeric,
  avg_ticket numeric,
  last_purchase_at timestamptz,
  open_quotes integer,
  overdue_count integer,
  overdue_total numeric,
  oldest_due date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_due boolean;
begin
  select organization_id into v_org from public.customers where id = p_customer;
  if v_org is null or not private.has_any_permission(v_org, 'pedidos.ver', 'crm.ver') then
    raise exception 'Cliente não encontrado.' using errcode = '42501';
  end if;
  -- Contas vencidas: quem vende (como no aviso da venda) e o financeiro.
  v_due := private.has_any_permission(v_org, 'pedidos.gerenciar', 'vendas.gerenciar', 'financeiro.ver');

  return query
  with s as (
    select count(*)::integer as n,
           coalesce(sum(o.total - coalesce(d.v, 0)), 0) as t,
           max(coalesce(o.confirmed_at, o.created_at)) as last_at
      from public.orders o
      -- Devoluções (totais ou parciais) saem do total comprado.
      left join lateral (
        select sum(r.refund_amount) as v
          from public.order_returns r
         where r.order_id = o.id and r.kind = 'devolucao'
      ) d on true
     where o.organization_id = v_org and o.customer_id = p_customer
       and o.status not in ('orcamento', 'cancelado')
  ),
  q as (
    select count(*)::integer as n
      from public.orders o
     where o.organization_id = v_org and o.customer_id = p_customer and o.status = 'orcamento'
  ),
  od as (
    select count(*)::integer as n, coalesce(sum(r.gross), 0) as t, min(r.due_date) as d
      from public.orders o
      join public.receivables r on r.order_id = o.id
     where v_due
       and o.organization_id = v_org and o.customer_id = p_customer
       and r.status = 'aberto'
       and r.due_date < (now() at time zone 'America/Sao_Paulo')::date
  )
  select s.n, s.t,
         case when s.n > 0 then round(s.t / s.n, 2) else 0 end,
         s.last_at, q.n,
         case when v_due then od.n end,
         case when v_due then od.t end,
         case when v_due then od.d end
    from s, q, od;
end;
$$;

comment on function public.customer_summary(uuid) is
  'Resumo da ficha do cliente. Contas vencidas só para quem vende e o financeiro.';

revoke all on function public.customer_summary(uuid) from public, anon;
grant execute on function public.customer_summary(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Venda concluída: prazo e pedido de origem também ficam travados
-- (igual a 20261126000100, com payment_terms_days e reorder_of_id na lista)
-- -----------------------------------------------------------------------------
create or replace function private.orders_sale_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- Exclusão da gráfica inteira (cascata) continua possível.
    if old.status = 'vendido'
       and exists (select 1 from public.organizations g where g.id = old.organization_id) then
      raise exception 'Venda concluída não pode ser apagada; use cancelar ou devolver.' using errcode = '42501';
    end if;
    return old;
  end if;

  if new.status = 'vendido' and (tg_op = 'INSERT' or old.status is distinct from 'vendido') then
    new.sold_at := coalesce(new.sold_at, now());
  end if;

  if tg_op = 'UPDATE' and old.status = 'vendido' then
    -- Só o cancelamento/devolução (Fase 9.4) tira a venda de Vendido.
    if new.status is distinct from old.status
       and coalesce(current_setting('app.sale_reversal', true), '') <> 'on' then
      raise exception 'Venda concluída não muda de status; use cancelar ou devolver.' using errcode = '42501';
    end if;
    -- Nome e telefone podem mudar (LGPD: anonimização); valores e vínculos não.
    if (new.kind, new.channel, new.customer_id, new.payment_method_id, new.seller_id,
        new.subtotal, new.discount, new.discount_percent, new.shipping, new.total,
        new.discount_authorized_by, new.sold_at, new.payment_terms_days, new.reorder_of_id)
       is distinct from
       (old.kind, old.channel, old.customer_id, old.payment_method_id, old.seller_id,
        old.subtotal, old.discount, old.discount_percent, old.shipping, old.total,
        old.discount_authorized_by, old.sold_at, old.payment_terms_days, old.reorder_of_id) then
      raise exception 'Venda concluída não pode ser editada; use cancelar ou devolver.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
