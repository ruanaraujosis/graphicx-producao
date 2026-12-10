-- =============================================================================
-- Ordem de serviço impressa
--   Medida (largura × altura em cm) e acabamento por item do pedido, impressos
--   na OS. save_order_items só mexe nesses campos quando eles vêm no item
--   (a venda rápida e chamadas antigas continuam iguais).
-- =============================================================================

alter table public.order_items
  add column if not exists width_cm numeric(8, 1) check (width_cm is null or (width_cm > 0 and width_cm <= 100000)),
  add column if not exists height_cm numeric(8, 1) check (height_cm is null or (height_cm > 0 and height_cm <= 100000)),
  add column if not exists finishing text check (finishing is null or char_length(finishing) <= 200);

-- A equipe edita itens coluna a coluna (ver 20261011000000): libera as novas.
grant update (width_cm, height_cm, finishing) on public.order_items to authenticated;

comment on column public.order_items.width_cm is 'Largura da peça em cm (sai na ordem de serviço).';
comment on column public.order_items.height_cm is 'Altura da peça em cm (sai na ordem de serviço).';
comment on column public.order_items.finishing is 'Acabamento (ilhós, refile, recorte...), impresso na ordem de serviço.';

create or replace function public.save_order_items(p_order uuid, p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org uuid;
  v_channel public.sales_channel;
  v_keep uuid[];
  v_item jsonb;
  v_pos smallint := 0;
  v_id uuid;
  v_variant uuid;
  v_price numeric;
  v_width numeric;
  v_height numeric;
  v_finishing text;
begin
  select organization_id, channel into v_org, v_channel from public.orders where id = p_order;
  if v_org is null then
    raise exception 'Pedido não encontrado.' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Inclua pelo menos um item.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'Máximo de 100 itens por pedido.' using errcode = '22023';
  end if;

  select coalesce(array_agg((e ->> 'id')::uuid), '{}')
  into v_keep
  from jsonb_array_elements(p_items) e
  where nullif(e ->> 'id', '') is not null;

  delete from public.order_items where order_id = p_order and not (id = any (v_keep));

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_pos := v_pos + 1;
    v_id := nullif(v_item ->> 'id', '')::uuid;
    v_variant := nullif(v_item ->> 'variant_id', '')::uuid;
    v_price := (v_item ->> 'unit_price')::numeric;
    v_width := nullif(v_item ->> 'width_cm', '')::numeric;
    v_height := nullif(v_item ->> 'height_cm', '')::numeric;
    v_finishing := nullif(btrim(v_item ->> 'finishing'), '');

    if v_id is null
       or exists (
         select 1 from public.order_items i
          where i.id = v_id and i.order_id = p_order
            and (i.unit_price is distinct from v_price or i.variant_id is distinct from v_variant)
       ) then
      perform private.check_item_price(v_org, v_variant, v_channel, v_price);
    end if;

    if v_id is null then
      insert into public.order_items
        (organization_id, order_id, variant_id, description, quantity, unit_price, position,
         width_cm, height_cm, finishing)
      values (v_org, p_order, v_variant, v_item ->> 'description',
              (v_item ->> 'quantity')::numeric, v_price, v_pos,
              v_width, v_height, v_finishing);
    else
      update public.order_items i
      set variant_id = v_variant,
          description = v_item ->> 'description',
          quantity = (v_item ->> 'quantity')::numeric,
          unit_price = v_price,
          position = v_pos,
          width_cm = case when v_item ? 'width_cm' then v_width else i.width_cm end,
          height_cm = case when v_item ? 'height_cm' then v_height else i.height_cm end,
          finishing = case when v_item ? 'finishing' then v_finishing else i.finishing end
      where i.id = v_id and i.order_id = p_order
        and (i.variant_id is distinct from v_variant
          or i.description is distinct from v_item ->> 'description'
          or i.quantity is distinct from (v_item ->> 'quantity')::numeric
          or i.unit_price is distinct from v_price
          or i.position is distinct from v_pos
          or (v_item ? 'width_cm' and i.width_cm is distinct from v_width)
          or (v_item ? 'height_cm' and i.height_cm is distinct from v_height)
          or (v_item ? 'finishing' and i.finishing is distinct from v_finishing));
    end if;
  end loop;
end;
$$;
