-- Ordem de serviço: medida e acabamento do item gravados por save_order_items.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'admin@os.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000f1', 'olga.admin', 'Olga');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000f1', 'grafica-os', 'Gráfica OS');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000f1', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000f1' and r.is_admin;
insert into public.orders (id, organization_id, customer_name, status, channel, created_by) values
  ('30000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1', 'Ana', 'novo',
   'balcao', '00000000-0000-0000-0000-0000000000f1');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated","aal":"aal2"}';
set local role authenticated;

select lives_ok(
  $$ select public.save_order_items('30000000-0000-0000-0000-0000000000f1',
       '[{"description":"Lona ilhós","quantity":"1","unit_price":"108","width_cm":"270","height_cm":"80","finishing":"Ilhós a cada 50 cm"}]') $$,
  'cria o item com medida e acabamento');

select is(
  (select width_cm || 'x' || height_cm || ' ' || finishing from public.order_items
    where order_id = '30000000-0000-0000-0000-0000000000f1'),
  '270.0x80.0 Ilhós a cada 50 cm', 'medida e acabamento gravados');

-- Sem os campos novos (ex.: chamada antiga): mantém o que já estava.
select public.save_order_items('30000000-0000-0000-0000-0000000000f1',
  (select jsonb_agg(jsonb_build_object('id', id, 'description', description,
     'quantity', quantity, 'unit_price', unit_price))
   from public.order_items where order_id = '30000000-0000-0000-0000-0000000000f1'));
select is(
  (select width_cm from public.order_items where order_id = '30000000-0000-0000-0000-0000000000f1'),
  270.0::numeric, 'item salvo sem os campos novos mantém a medida');

select throws_ok(
  $$ select public.save_order_items('30000000-0000-0000-0000-0000000000f1',
       '[{"description":"Lona","quantity":"1","unit_price":"10","width_cm":"-5"}]') $$,
  '23514', null, 'medida negativa é recusada');

reset role;
select * from finish();
rollback;
