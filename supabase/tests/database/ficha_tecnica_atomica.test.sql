-- Ficha técnica: troca atômica e permissão conferida no banco.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'admin@ft.local'),
  ('00000000-0000-0000-0000-0000000000f2', 'design@ft.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000f1', 'admin.ft', 'Admin'),
  ('00000000-0000-0000-0000-0000000000f2', 'design.ft', 'Designer');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000f1', 'grafica-ft', 'Gráfica FT'),
  ('10000000-0000-0000-0000-0000000000f2', 'grafica-ft2', 'Gráfica FT2');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
from public.organization_roles r
join (values ('00000000-0000-0000-0000-0000000000f1'::uuid, 'Administrador'),
             ('00000000-0000-0000-0000-0000000000f2'::uuid, 'Designer')) as u (id, role)
  on u.role = r.name
where r.organization_id = '10000000-0000-0000-0000-0000000000f1';

insert into public.products (id, organization_id, name)
values ('40000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1', 'Cartão FT');
insert into public.product_variants (id, organization_id, product_id, sku, name) values
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1',
   '40000000-0000-0000-0000-0000000000f1', 'FT-1', 'Padrão'),
  ('50000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-0000000000f1',
   '40000000-0000-0000-0000-0000000000f1', 'FT-2', 'Grande');
insert into public.materials (id, organization_id, name, unit) values
  ('60000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1', 'Papel FT', 'folha'),
  ('60000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-0000000000f2', 'Papel de outra', 'folha');
insert into public.bom_items (organization_id, variant_id, material_id, quantity)
values ('10000000-0000-0000-0000-0000000000f1', '50000000-0000-0000-0000-0000000000f1',
        '60000000-0000-0000-0000-0000000000f1', 1);

set local role authenticated;
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated","aal":"aal2"}';
select throws_ok(
  $$ select public.replace_bom('{50000000-0000-0000-0000-0000000000f1}',
       '[{"material_id":"60000000-0000-0000-0000-0000000000f1","quantity":3}]') $$,
  '42501', null, 'sem cadastros.gerenciar, não troca a ficha');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated","aal":"aal2"}';
select throws_ok(
  $$ select public.replace_bom('{50000000-0000-0000-0000-0000000000f1}',
       '[{"material_id":"60000000-0000-0000-0000-0000000000f1","quantity":0}]') $$,
  '23514', null, 'quantidade inválida falha');
select is(
  (select quantity from public.bom_items where variant_id = '50000000-0000-0000-0000-0000000000f1'),
  1::numeric, 'quando a gravação falha, a ficha antiga continua');
select throws_ok(
  $$ select public.replace_bom('{50000000-0000-0000-0000-0000000000f1}',
       '[{"material_id":"60000000-0000-0000-0000-0000000000f2","quantity":1}]') $$,
  'P0002', null, 'insumo de outra gráfica é recusado');
select lives_ok(
  $$ select public.replace_bom('{50000000-0000-0000-0000-0000000000f1,50000000-0000-0000-0000-0000000000f2}',
       '[{"material_id":"60000000-0000-0000-0000-0000000000f1","quantity":2,"waste_pct":5}]') $$,
  'troca a ficha de duas variações');
select is(
  (select count(*)::int from public.bom_items where quantity = 2 and waste_pct = 5),
  2, 'as duas variações ficam com a ficha nova');
select lives_ok(
  $$ select public.replace_bom('{50000000-0000-0000-0000-0000000000f2}', '[]') $$,
  'ficha vazia limpa a variação');

select * from finish();
rollback;
