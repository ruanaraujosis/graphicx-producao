-- =============================================================================
-- Dados fiscais do produto (Etapa B de docs/fases/shopee-brasil-e-nfe.md)
--   A Shopee Brasil pede o tax_info do anúncio (NCM, CFOP, CSOSN, origem, CEST,
--   unidade) e o GTIN. NCM, CEST e CFOP (mesmo estado) já existiam no produto.
-- =============================================================================

alter table public.products
  add column cfop_other_state text check (cfop_other_state is null or cfop_other_state ~ '^[0-9]{4}$'),
  add column csosn text check (csosn is null or csosn ~ '^[0-9]{3}$'),
  add column origin smallint not null default 0 check (origin between 0 and 8),
  add column measure_unit text not null default 'UN' check (measure_unit ~ '^[A-Z0-9]{1,6}$');

comment on column public.products.cfop is 'CFOP para venda no mesmo estado (ex.: 5102).';
comment on column public.products.cfop_other_state is 'CFOP para venda a outro estado (ex.: 6102).';
comment on column public.products.csosn is 'CSOSN do Simples Nacional (ex.: 102).';
comment on column public.products.origin is 'Origem da mercadoria na NF-e (0 = nacional ... 8).';
comment on column public.products.measure_unit is 'Unidade comercial na lista da Shopee (UN, PC, KIT, CJ...).';

-- GTIN/EAN: 8, 12, 13 ou 14 dígitos; vazio = produto sem GTIN.
alter table public.product_variants
  add column gtin text check (gtin is null or gtin ~ '^([0-9]{8}|[0-9]{12,14})$');

-- O anúncio leva os dados fiscais do produto e o GTIN de cada variação.
create or replace function public.marketplace_publication_payload(p_publication uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'publication', to_jsonb(pub),
    'product', jsonb_build_object(
      'name', p.name, 'production_days', p.production_days, 'active', p.active,
      'ncm', p.ncm, 'cest', p.cest, 'cfop', p.cfop, 'cfop_other_state', p.cfop_other_state,
      'csosn', p.csosn, 'origin', p.origin, 'measure_unit', p.measure_unit
    ),
    'images', coalesce((
      select jsonb_agg(i.storage_path order by i.position, i.created_at)
      from public.product_images i where i.product_id = p.id
    ), '[]'::jsonb),
    'variants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'variant_id', v.id,
        'sku', v.sku,
        'name', v.name,
        'price', public.variant_price(v.id, 'shopee'),
        'stock', case
          when p.fulfillment = 'sob_encomenda' and va.bom_items = 0 then null
          else floor(va.available_units * s.stock_ratio)::integer
        end,
        'weight_g', v.weight_g,
        'length_cm', v.length_cm,
        'width_cm', v.width_cm,
        'height_cm', v.height_cm,
        'gtin', v.gtin
      ) order by v.sku)
      from public.product_variants v
      join public.variant_availability va on va.variant_id = v.id
      where v.product_id = p.id and v.active
    ), '[]'::jsonb)
  )
  from public.marketplace_publications pub
  join public.products p on p.id = pub.product_id
  join public.marketplace_shops s on s.id = pub.shop_id
  where pub.id = p_publication
$$;

revoke all on function public.marketplace_publication_payload(uuid) from public, anon, authenticated;
grant execute on function public.marketplace_publication_payload(uuid) to service_role;
