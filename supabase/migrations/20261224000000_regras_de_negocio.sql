-- Regras de negócio decididas na revisão de dezembro de 2026:
--   1. Teto de desconto (vendedor/gerente) vale para pedido e orçamento, não só venda.
--      Acima do limite do vendedor, só com a liberação de um gerente. Conferido num
--      gatilho no fim da transação, para valer por qualquer caminho de gravação.
--   2. Link do cliente (proposta e arte): o token só é lido por quem gerencia.
--   3. Cancelar (ou reabrir) pedido exige pedidos.cancelar, inclusive voltar um pedido
--      para orçamento (que também solta o estoque). Orçamento recusado não.
--   4. Observação interna no pedido, que nunca é impressa nem vai para o cliente.
--   5. Na venda, "já recebido" só dá baixa na conta para quem tem financeiro.gerenciar;
--      para os demais a conta fica em aberto.

-- -----------------------------------------------------------------------------
-- 4. Observação interna
-- -----------------------------------------------------------------------------
alter table public.orders
  add column internal_notes text check (char_length(internal_notes) <= 2000);

comment on column public.orders.internal_notes is
  'Observação só da equipe. Nunca sai na impressão, na etiqueta nem nos links do cliente.';

-- Mesmas regras das demais colunas editáveis do pedido (RLS: pedidos.gerenciar).
grant update (internal_notes) on public.orders to authenticated;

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
                            else internal_notes end
  where id = p_order
$$;

-- -----------------------------------------------------------------------------
-- 1. Teto de desconto em todo pedido
-- -----------------------------------------------------------------------------

-- Confere o desconto que vai ser gravado e guarda em orders.discount_percent o
-- percentual aceito (coluna que a equipe não edita direto). Acima do limite do
-- vendedor, só com a liberação do gerente (uso único, 5 minutos), a menos que o
-- percentual não tenha subido em relação ao que o pedido já tinha (edição de
-- pedido antigo ou já liberado). Chamada de dentro de create_order/update_order
-- antes de gravar o desconto, para o erro sair na hora; o gatilho
-- orders_discount_ceiling confere o resultado no fim da transação.
create or replace function private.bind_order_discount(
  p_order uuid,
  p_discount numeric,
  p_previous_percent numeric,
  p_authorization uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_subtotal numeric;
  v_settings public.sales_settings;
  v_percent numeric := 0;
  v_auth public.discount_authorizations;
begin
  select organization_id, subtotal into v_org, v_subtotal from public.orders where id = p_order;
  if v_org is null then
    raise exception 'Pedido não encontrado.' using errcode = 'P0002';
  end if;
  if coalesce(p_discount, 0) > 0 and v_subtotal > 0 then
    if not private.has_any_permission(v_org, 'pedidos.gerenciar', 'vendas.gerenciar') then
      raise exception 'Sem permissão para dar desconto.' using errcode = '42501';
    end if;
    v_percent := round(p_discount * 100 / v_subtotal, 2);
  end if;

  v_settings := private.sales_settings_for(v_org);
  if v_percent <= v_settings.seller_max_discount or v_percent <= coalesce(p_previous_percent, 0) then
    update public.orders set discount_percent = v_percent
     where id = p_order and discount_percent is distinct from v_percent;
    return;
  end if;
  if v_percent > v_settings.manager_max_discount then
    raise exception '%', format('Desconto de %s%% passa do limite de %s%% da gráfica.',
      v_percent, v_settings.manager_max_discount) using errcode = '42501';
  end if;

  select * into v_auth from public.discount_authorizations
   where id = p_authorization and organization_id = v_org
   for update;
  if v_auth.id is null or v_auth.used_at is not null or v_auth.expires_at < now()
     or v_auth.max_percent < v_percent then
    raise exception '%', format('Desconto acima de %s%% precisa da liberação de um gerente.',
      v_settings.seller_max_discount) using errcode = '42501';
  end if;
  -- O gerente ainda precisa ter a permissão no momento do uso.
  if not exists (
    select 1 from public.organization_members m
      join public.organization_roles r on r.id = m.role_id
     where m.organization_id = v_org and m.user_id = v_auth.authorized_by and m.active
       and (r.is_admin or 'vendas.autorizar' = any (r.permissions))
  ) then
    raise exception 'A liberação não vale mais. Peça de novo ao gerente.' using errcode = '42501';
  end if;

  update public.discount_authorizations set used_at = now(), order_id = p_order where id = v_auth.id;
  update public.orders
     set discount_percent = v_percent,
         discount_authorized_by = v_auth.authorized_by,
         discount_authorized_at = now()
   where id = p_order;
  insert into public.order_events (organization_id, order_id, type, message, actor_id)
  values (v_org, p_order, 'desconto_autorizado',
          format('Desconto de %s%% liberado por %s.', v_percent,
                 coalesce((select full_name from public.profiles where id = v_auth.authorized_by), 'gerente')),
          v_auth.authorized_by);
end;
$$;

revoke all on function private.bind_order_discount(uuid, numeric, numeric, uuid) from public, anon;
grant execute on function private.bind_order_discount(uuid, numeric, numeric, uuid) to authenticated;

-- Confere no fim da transação o desconto que ficou gravado, venha de onde vier
-- (funções ou update direto em orders/order_items). Passa se estiver no limite do
-- vendedor ou não passar do percentual aceito por bind_order_discount. Processos
-- do sistema (sem usuário) e pedidos de marketplace (shop_id, que a equipe não
-- edita), cujo desconto vem do canal, ficam de fora.
create or replace function private.orders_discount_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_shop uuid;
  v_subtotal numeric;
  v_discount numeric;
  v_accepted numeric;
  v_settings public.sales_settings;
  v_percent numeric;
begin
  if auth.uid() is null then
    return null;
  end if;
  select organization_id, shop_id, subtotal, discount, discount_percent
    into v_org, v_shop, v_subtotal, v_discount, v_accepted
    from public.orders where id = new.id;
  if v_org is null or coalesce(v_discount, 0) <= 0 or v_shop is not null then
    return null;
  end if;
  if v_discount > v_subtotal then
    raise exception 'O desconto é maior que o valor dos itens.' using errcode = '23514';
  end if;

  v_percent := round(v_discount * 100 / v_subtotal, 2);
  v_settings := private.sales_settings_for(v_org);
  if v_percent <= v_settings.seller_max_discount or v_percent <= coalesce(v_accepted, 0) then
    return null;
  end if;
  raise exception '%', format('Desconto de %s%% passa do limite de %s%%. Peça a liberação de um gerente.',
    v_percent, v_settings.seller_max_discount) using errcode = '42501';
end;
$$;

revoke all on function private.orders_discount_check() from public, anon, authenticated;

create constraint trigger orders_discount_ceiling
  after insert or update of discount, subtotal on public.orders
  deferrable initially deferred
  for each row execute function private.orders_discount_check();

-- create_order e update_order recebem a liberação do gerente (opcional).
drop function public.create_order(uuid, public.order_status, jsonb, jsonb);
create function public.create_order(
  p_org uuid,
  p_status public.order_status,
  p_fields jsonb,
  p_items jsonb,
  p_authorization uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.orders (organization_id, status, customer_name, channel)
  values (p_org, p_status, p_fields ->> 'customer_name',
          coalesce((p_fields ->> 'channel')::public.sales_channel, 'balcao'))
  returning id into v_id;

  perform public.save_order_items(v_id, p_items);
  perform private.bind_order_discount(v_id, (p_fields ->> 'discount')::numeric, 0, p_authorization);
  perform private.apply_order_fields(v_id, p_fields);
  return v_id;
end;
$$;

revoke all on function public.create_order(uuid, public.order_status, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.create_order(uuid, public.order_status, jsonb, jsonb, uuid) to authenticated;

drop function public.update_order(uuid, jsonb, jsonb);
create function public.update_order(
  p_order uuid,
  p_fields jsonb,
  p_items jsonb,
  p_authorization uuid default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_previous numeric;
begin
  -- Percentual de antes da edição: mantê-lo (ou baixar) não pede nova liberação.
  select case when subtotal > 0 then round(discount * 100 / subtotal, 2) else 0 end
    into v_previous
    from public.orders where id = p_order;
  update public.orders
     set discount = 0,
         channel = coalesce((p_fields ->> 'channel')::public.sales_channel, channel)
   where id = p_order;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0002';
  end if;
  perform public.save_order_items(p_order, p_items);
  perform private.bind_order_discount(p_order, (p_fields ->> 'discount')::numeric, v_previous, p_authorization);
  perform private.apply_order_fields(p_order, p_fields);
end;
$$;

revoke all on function public.update_order(uuid, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.update_order(uuid, jsonb, jsonb, uuid) to authenticated;

-- Venda: a liberação passa por create_order (que a vincula) e, sem
-- financeiro.gerenciar, a conta fica em aberto mesmo com "já recebido".
create or replace function public.create_sale(
  p_org uuid,
  p_fields jsonb,
  p_items jsonb,
  p_paid boolean default true,
  p_authorization uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.sales_settings;
  v_channel public.sales_channel;
  v_seller uuid;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_variant uuid;
  v_price numeric;
  v_subtotal numeric := 0;
  v_discount numeric;
  v_percent numeric := 0;
  v_customer uuid;
  v_id uuid;
begin
  if not (private.has_permission(p_org, 'pedidos.gerenciar') or private.has_permission(p_org, 'vendas.gerenciar')) then
    raise exception 'Sem permissão para lançar vendas.' using errcode = '42501';
  end if;

  v_settings := private.sales_settings_for(p_org);
  v_channel := coalesce((p_fields ->> 'channel')::public.sales_channel, 'balcao');
  if v_channel not in ('balcao', 'whatsapp') then
    raise exception 'Pedido de venda é para balcão ou WhatsApp.' using errcode = '22023';
  end if;
  if v_settings.require_payment_method and nullif(p_fields ->> 'payment_method_id', '') is null then
    raise exception 'Informe a forma de pagamento.' using errcode = '22023';
  end if;

  v_seller := coalesce(nullif(p_fields ->> 'seller_id', '')::uuid, auth.uid());

  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Inclua pelo menos um produto.' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_variant := nullif(v_item ->> 'variant_id', '')::uuid;
    if v_variant is null
       or not exists (select 1 from public.product_variants pv
                       where pv.id = v_variant and pv.organization_id = p_org) then
      raise exception 'Produto não encontrado no cadastro.' using errcode = '22023';
    end if;
    v_price := public.variant_price(v_variant, v_channel);
    if nullif(v_item ->> 'unit_price', '') is not null
       and round((v_item ->> 'unit_price')::numeric, 2) <> round(v_price, 2) then
      if not private.has_bom(v_variant) then
        raise exception 'O preço deste produto vem do cadastro.' using errcode = '42501';
      end if;
      perform private.check_item_price(p_org, v_variant, v_channel, (v_item ->> 'unit_price')::numeric);
      v_price := round((v_item ->> 'unit_price')::numeric, 2);
    end if;
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'id', '',
      'variant_id', v_variant,
      'description', v_item ->> 'description',
      'quantity', (v_item ->> 'quantity')::numeric,
      'unit_price', v_price
    ));
    v_subtotal := v_subtotal + round((v_item ->> 'quantity')::numeric * v_price, 2);
  end loop;

  v_discount := round(coalesce((p_fields ->> 'discount')::numeric, 0), 2);
  if v_discount < 0 or v_discount > v_subtotal then
    raise exception 'O desconto é maior que o total.' using errcode = '22023';
  end if;
  if v_discount > 0 then
    if not private.has_permission(p_org, 'vendas.gerenciar') then
      raise exception 'Só quem tem a permissão de vendedor dá desconto.' using errcode = '42501';
    end if;
    v_percent := round(v_discount * 100 / v_subtotal, 2);
  end if;

  v_customer := nullif(p_fields ->> 'customer_id', '')::uuid;

  -- Mesmo caminho do pedido comum (itens, totais, reserva, teto de desconto).
  v_id := public.create_order(
    p_org, 'novo',
    (p_fields - 'seller_id' - 'internal_notes') || jsonb_build_object('needs_art', false, 'channel', v_channel,
      'discount', v_discount, 'shipping', 0,
      'notes', coalesce(nullif(p_fields ->> 'notes', ''), v_settings.default_note)),
    v_items,
    p_authorization);

  update public.order_items i
     set complement = left(nullif(btrim(x.value ->> 'complement'), ''), 500)
    from jsonb_array_elements(p_items) with ordinality as x (value, pos)
   where i.order_id = v_id and i.position = x.pos
     and nullif(btrim(x.value ->> 'complement'), '') is not null;

  update public.orders
     set kind = 'venda',
         seller_id = v_seller,
         discount_percent = v_percent,
         first_purchase = v_settings.tag_first_purchase and v_customer is not null
           and not exists (select 1 from public.orders o
                            where o.customer_id = v_customer and o.id <> v_id
                              and o.status not in ('orcamento', 'cancelado'))
   where id = v_id;

  perform set_config('app.status_note', 'Pedido de venda concluído.', true);
  update public.orders set status = 'vendido' where id = v_id;

  -- Baixa da conta só para quem cuida do financeiro; os demais deixam em aberto.
  if p_paid and private.has_permission(p_org, 'financeiro.gerenciar') then
    update public.receivables
    set status = 'recebido',
        received_at = (now() at time zone 'America/Sao_Paulo')::date
    where order_id = v_id and status = 'aberto';
  end if;
  return v_id;
end;
$$;

revoke all on function public.create_sale(uuid, jsonb, jsonb, boolean, uuid) from public, anon;
grant execute on function public.create_sale(uuid, jsonb, jsonb, boolean, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Token do link do cliente só para quem gerencia
-- -----------------------------------------------------------------------------
drop policy "Ler links da proposta" on public.quote_links;
create policy "Ler links da proposta" on public.quote_links for select to authenticated
  using ((select private.has_permission(organization_id, 'pedidos.gerenciar')));

drop policy "Ler links de arte" on public.art_links;
create policy "Ler links de arte" on public.art_links for select to authenticated
  using ((select private.has_any_permission(organization_id, 'pedidos.gerenciar', 'artes.gerenciar')));

-- -----------------------------------------------------------------------------
-- 3. Cancelar ou reabrir pedido exige pedidos.cancelar
-- -----------------------------------------------------------------------------
create or replace function private.can_set_order_status(org uuid, p_from public.order_status, p_to public.order_status)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_from <> 'vendido' and p_to <> 'vendido'
    and (not (p_from = 'cancelado'
              or (p_to in ('cancelado', 'orcamento') and p_from not in ('orcamento', 'cancelado')))
         or private.has_permission(org, 'pedidos.cancelar'))
    and (
      private.has_permission(org, 'pedidos.gerenciar')
      or (
        p_from not in ('orcamento', 'cancelado') and p_to not in ('orcamento', 'cancelado')
        and (
          (private.has_permission(org, 'artes.gerenciar')
            and p_from between 'novo' and 'aprovado' and p_to between 'novo' and 'aprovado')
          or (private.has_permission(org, 'pcp.gerenciar')
            and p_from between 'novo' and 'expedicao' and p_to between 'novo' and 'expedicao')
          or (private.has_permission(org, 'expedicao.gerenciar')
            and p_from between 'expedicao' and 'entregue' and p_to between 'expedicao' and 'entregue')
        )
      )
    )
$$;

-- Defesa em profundidade: a equipe não tem update direto em orders.status, mas
-- funções security definer mudam o status. Processos do sistema (Shopee,
-- resposta do cliente no link) não têm usuário e ficam de fora.
create or replace function private.orders_cancel_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and new.status is distinct from old.status
     and (old.status = 'cancelado'
          or (new.status in ('cancelado', 'orcamento') and old.status not in ('orcamento', 'cancelado')))
     and not private.has_permission(new.organization_id, 'pedidos.cancelar') then
    raise exception 'Sem permissão para cancelar ou reabrir pedidos.' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function private.orders_cancel_guard() from public, anon, authenticated;

create trigger orders_cancel_guard
  before update of status on public.orders
  for each row execute function private.orders_cancel_guard();
