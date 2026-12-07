-- Relatório de pedidos e vendas: só com relatorios.ver, mesmas regras de receita do DRE.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'admin@relatorio.local'),
  ('00000000-0000-0000-0000-0000000000e2', 'balcao@relatorio.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000e1', 'rita.admin', 'Rita'),
  ('00000000-0000-0000-0000-0000000000e2', 'bruno.balcao', 'Bruno');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000e1', 'grafica-relatorio', 'Gráfica Relatório');
insert into public.organization_roles (id, organization_id, name, permissions) values
  ('90000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1', 'Balcão', array['pedidos.ver', 'pedidos.gerenciar']);
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000e1', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000e1' and r.is_admin;
insert into public.organization_members (organization_id, user_id, role_id) values
  ('10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2', '90000000-0000-0000-0000-0000000000e1');

-- Bruno lança dois pedidos no balcão, um orçamento que vira pedido, um orçamento parado,
-- um cancelado e um pedido da Shopee (sem vendedor).
insert into public.orders (id, organization_id, customer_name, status, channel, created_by) values
  ('30000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1', 'Ana', 'novo', 'balcao', '00000000-0000-0000-0000-0000000000e2'),
  ('30000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-0000000000e1', 'Ana', 'novo', 'whatsapp', '00000000-0000-0000-0000-0000000000e2'),
  ('30000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-0000000000e1', 'Caio', 'orcamento', 'balcao', '00000000-0000-0000-0000-0000000000e2'),
  ('30000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-0000000000e1', 'Dora', 'orcamento', 'balcao', '00000000-0000-0000-0000-0000000000e2'),
  ('30000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-0000000000e1', 'Eva', 'novo', 'balcao', '00000000-0000-0000-0000-0000000000e2'),
  ('30000000-0000-0000-0000-0000000000e6', '10000000-0000-0000-0000-0000000000e1', 'Comprador', 'novo', 'shopee', null);
insert into public.order_items (organization_id, order_id, description, quantity, unit_price, position)
select '10000000-0000-0000-0000-0000000000e1', o.id, 'Cartão de visita', 1, o.price, 1
from (values
  ('30000000-0000-0000-0000-0000000000e1'::uuid, 100),
  ('30000000-0000-0000-0000-0000000000e2'::uuid, 50),
  ('30000000-0000-0000-0000-0000000000e3'::uuid, 30),
  ('30000000-0000-0000-0000-0000000000e4'::uuid, 999),
  ('30000000-0000-0000-0000-0000000000e5'::uuid, 70),
  ('30000000-0000-0000-0000-0000000000e6'::uuid, 40)
) as o (id, price);
update public.orders set status = 'novo' where id = '30000000-0000-0000-0000-0000000000e3';
update public.orders set status = 'cancelado', cancel_reason = 'Desistiu' where id = '30000000-0000-0000-0000-0000000000e5';

-- Sem relatorios.ver: recusado.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select throws_ok(
  $$ select public.sales_report('10000000-0000-0000-0000-0000000000e1', current_date - 30, current_date) $$,
  '42501', null, 'sem relatorios.ver não vê o relatório');
reset role;

-- Administrador.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select public.sales_report('10000000-0000-0000-0000-0000000000e1', current_date - 30, current_date) as r \gset

select is((:'r'::jsonb #>> '{summary,orders}')::int, 4,
  'conta os pedidos confirmados (sem orçamento parado nem cancelado)');
select is((:'r'::jsonb #>> '{summary,gross}')::numeric, 220::numeric, 'receita bruta = 100 + 50 + 30 + 40');
select is((:'r'::jsonb #>> '{summary,canceled}')::int, 1, 'cancelamento contado à parte');
select is((:'r'::jsonb #>> '{sellers,0,gross}')::numeric, 180::numeric,
  'vendas do Bruno sem o pedido da Shopee');
select is(jsonb_array_length(:'r'::jsonb -> 'sellers'), 1, 'Shopee fica fora de vendas por colaborador');
select is((:'r'::jsonb #>> '{quotes,created}')::int || '/' || (:'r'::jsonb #>> '{quotes,converted}'),
  '2/1', 'dois orçamentos criados, um virou pedido');
select is((select (public.sales_report('10000000-0000-0000-0000-0000000000e1', current_date - 30, current_date,
  'dia', 'shopee') #>> '{summary,gross}')::numeric), 40::numeric, 'filtro por canal');
select throws_ok(
  $$ select public.sales_report('10000000-0000-0000-0000-0000000000e1', current_date, current_date - 1) $$,
  '22023', null, 'período invertido é recusado');
reset role;

select * from finish();
rollback;
