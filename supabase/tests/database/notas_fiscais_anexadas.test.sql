-- Notas fiscais anexadas: só quem tem nfe.gerenciar anexa, sempre a pedido da própria gráfica.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'admin@nota.local'),
  ('00000000-0000-0000-0000-0000000000f2', 'vendas@nota.local'),
  ('00000000-0000-0000-0000-0000000000f3', 'outra@nota.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000f1', 'nina.admin', 'Nina'),
  ('00000000-0000-0000-0000-0000000000f2', 'vitor.vendas', 'Vitor'),
  ('00000000-0000-0000-0000-0000000000f3', 'otto.outra', 'Otto');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000f1', 'grafica-nota', 'Gráfica Nota'),
  ('10000000-0000-0000-0000-0000000000f2', 'grafica-nota-2', 'Outra Nota');
insert into public.organization_roles (id, organization_id, name, permissions) values
  ('90000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1', 'Vendas', array['pedidos.gerenciar']);
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
from (values
  ('00000000-0000-0000-0000-0000000000f1'::uuid, '10000000-0000-0000-0000-0000000000f1'::uuid),
  ('00000000-0000-0000-0000-0000000000f3'::uuid, '10000000-0000-0000-0000-0000000000f2'::uuid)
) as u (id, org)
join public.organization_roles r on r.organization_id = u.org and r.is_admin;
insert into public.organization_members (organization_id, user_id, role_id) values
  ('10000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f2', '90000000-0000-0000-0000-0000000000f1');

insert into public.orders (id, organization_id, customer_name, status) values
  ('30000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1', 'Cliente Nota', 'novo'),
  ('30000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-0000000000f2', 'Cliente Outra', 'novo');

-- Admin da gráfica.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated","aal":"aal2"}';
set local role authenticated;

select lives_ok(
  $$ insert into public.order_invoices (organization_id, order_id, access_key, number, series, issued_at, total, issuer_document, storage_path)
     values ('10000000-0000-0000-0000-0000000000f1', '30000000-0000-0000-0000-0000000000f1',
       '52261212345678000199550010000001231000001234', 123, 1, now(), 59.9, '12345678000199',
       '10000000-0000-0000-0000-0000000000f1/30000000-0000-0000-0000-0000000000f1/nota.xml') $$,
  'admin anexa a nota ao pedido da gráfica');
select throws_ok(
  $$ insert into public.order_invoices (organization_id, order_id, access_key, number, series, issued_at, total, issuer_document, storage_path)
     values ('10000000-0000-0000-0000-0000000000f1', '30000000-0000-0000-0000-0000000000f2',
       '52261212345678000199550010000001241000001234', 124, 1, now(), 10, '12345678000199', 'x/y.xml') $$,
  '42501', null, 'não anexa nota a pedido de outra gráfica');
select throws_ok(
  $$ insert into public.order_invoices (organization_id, order_id, access_key, number, series, issued_at, total, issuer_document, storage_path)
     values ('10000000-0000-0000-0000-0000000000f1', '30000000-0000-0000-0000-0000000000f1',
       '123', 1, 1, now(), 10, '12345678000199', 'x/y.xml') $$,
  '23514', null, 'chave de acesso inválida é recusada');
select throws_ok(
  $$ insert into public.order_invoices (organization_id, order_id, access_key, number, series, issued_at, total, issuer_document, storage_path)
     values ('10000000-0000-0000-0000-0000000000f1', '30000000-0000-0000-0000-0000000000f1',
       '52261212345678000199550010000001251000001234', 125, 1, now(), 10, '12345678000199', 'x/y.xml') $$,
  '23505', null, 'uma nota por pedido');
reset role;

-- Vendedor sem permissão de NF-e: vê o pedido, não anexa nota.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000f2","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is((select count(*) from public.order_invoices), 1::bigint, 'quem vê pedidos vê a nota');
-- Update sem permissão não lança erro: o RLS só não deixa afetar linhas.
update public.order_invoices set status = 'erro';
select is((select status from public.order_invoices), 'anexada', 'sem nfe.gerenciar a nota não muda');
reset role;

-- Outra gráfica não vê.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000f3","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is((select count(*) from public.order_invoices), 0::bigint, 'outra gráfica não vê as notas');
reset role;

select * from finish();
rollback;
