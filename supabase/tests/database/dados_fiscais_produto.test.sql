-- Dados fiscais do produto: valores fora do padrão da NF-e/Shopee são recusados.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000e1', 'grafica-fiscal', 'Gráfica Fiscal');
insert into public.products (id, organization_id, name) values
  ('20000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1', 'Adesivo');

select is(
  (select origin::int || measure_unit from public.products where id = '20000000-0000-0000-0000-0000000000e1'),
  '0UN', 'produto novo nasce nacional, em unidade');
select lives_ok(
  $$ update public.products set cfop_other_state = '6102', csosn = '102', origin = 2, measure_unit = 'KIT'
     where id = '20000000-0000-0000-0000-0000000000e1' $$,
  'aceita CFOP, CSOSN, origem e unidade válidos');
select throws_ok(
  $$ update public.products set origin = 9 where id = '20000000-0000-0000-0000-0000000000e1' $$,
  '23514', null, 'origem vai de 0 a 8');
select throws_ok(
  $$ update public.products set csosn = '1020' where id = '20000000-0000-0000-0000-0000000000e1' $$,
  '23514', null, 'CSOSN tem 3 dígitos');
select throws_ok(
  $$ update public.products set measure_unit = 'un' where id = '20000000-0000-0000-0000-0000000000e1' $$,
  '23514', null, 'unidade em maiúsculas');

select lives_ok(
  $$ insert into public.product_variants (organization_id, product_id, sku, name, gtin)
     values ('10000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e1',
       'ADS-1', 'Padrão', '7891234567895') $$,
  'GTIN de 13 dígitos');
select throws_ok(
  $$ insert into public.product_variants (organization_id, product_id, sku, name, gtin)
     values ('10000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e1',
       'ADS-2', 'Outra', '1234567890') $$,
  '23514', null, 'GTIN de 10 dígitos é recusado');

select * from finish();
rollback;
