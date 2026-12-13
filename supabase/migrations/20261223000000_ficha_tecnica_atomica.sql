-- Ficha técnica gravada numa transação só: apagar a antiga e gravar a nova não
-- podem acontecer separados (se a gravação falhasse, o produto ficava sem ficha,
-- o estoque deixava de baixar e o custo sumia).
--
-- security invoker: roda com as permissões de quem chama, então o RLS de bom_items
-- continua valendo; a checagem explícita só dá uma mensagem clara.

create or replace function public.replace_bom(p_variants uuid[], p_items jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org uuid;
  v_orgs integer;
  v_found integer;
begin
  if p_variants is null or cardinality(p_variants) = 0 then
    raise exception 'Escolha ao menos uma variação.' using errcode = '22023';
  end if;
  if cardinality(p_variants) > 200 then
    raise exception 'Máximo de 200 variações por vez.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Ficha técnica inválida.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 100 then
    raise exception 'Máximo de 100 insumos por ficha.' using errcode = '22023';
  end if;

  select count(*), count(distinct organization_id), min(organization_id::text)::uuid
    into v_found, v_orgs, v_org
  from public.product_variants
  where id = any (p_variants);
  if v_found <> cardinality(array(select distinct unnest(p_variants))) or v_orgs <> 1 then
    raise exception 'Variação não encontrada.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_org, 'cadastros.gerenciar') then
    raise exception 'Sem permissão para alterar a ficha técnica.' using errcode = '42501';
  end if;

  -- Todo insumo precisa ser da mesma gráfica.
  if exists (
    select 1
    from jsonb_to_recordset(p_items) as x (material_id uuid)
    left join public.materials m on m.id = x.material_id and m.organization_id = v_org
    where m.id is null
  ) then
    raise exception 'Insumo não encontrado.' using errcode = 'P0002';
  end if;

  delete from public.bom_items where variant_id = any (p_variants);

  insert into public.bom_items (organization_id, variant_id, material_id, quantity, waste_pct)
  select v_org, v.id, x.material_id, x.quantity, coalesce(x.waste_pct, 0)
  from unnest(array(select distinct unnest(p_variants))) as v (id)
  cross join jsonb_to_recordset(p_items) as x (material_id uuid, quantity numeric, waste_pct numeric);
end;
$$;

comment on function public.replace_bom(uuid[], jsonb) is
  'Substitui a ficha técnica das variações numa transação só (RLS vale: security invoker).';

revoke all on function public.replace_bom(uuid[], jsonb) from public, anon;
grant execute on function public.replace_bom(uuid[], jsonb) to authenticated;
