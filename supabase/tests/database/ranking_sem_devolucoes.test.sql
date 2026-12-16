-- Ranking e comissão: a devolução sai do valor vendido.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(2);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d7', 'fin@rd.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000d7', 'fin.rd', 'Financeiro RD');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000d7', 'grafica-rd', 'Gráfica RD');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000d7', r.id
  from public.organization_roles r
 where r.organization_id = '10000000-0000-0000-0000-0000000000d7' and r.is_admin;

-- Duas vendas de R$ 100 do mesmo vendedor; uma teve devolução parcial de R$ 30.
insert into public.orders (id, organization_id, status, customer_name, subtotal, confirmed_at, created_by, seller_id) values
  ('30000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d7', 'novo', 'Cliente RD',
   100, now() - interval '1 hour', '00000000-0000-0000-0000-0000000000d7', '00000000-0000-0000-0000-0000000000d7'),
  ('30000000-0000-0000-0000-0000000000d2', '10000000-0000-0000-0000-0000000000d7', 'novo', 'Cliente RD 2',
   100, now() - interval '1 hour', '00000000-0000-0000-0000-0000000000d7', '00000000-0000-0000-0000-0000000000d7');
-- O subtotal vem dos itens.
insert into public.order_items (organization_id, order_id, description, quantity, unit_price) values
  ('10000000-0000-0000-0000-0000000000d7', '30000000-0000-0000-0000-0000000000d1', 'Banner', 1, 100),
  ('10000000-0000-0000-0000-0000000000d7', '30000000-0000-0000-0000-0000000000d2', 'Banner', 1, 100);
insert into public.order_returns (organization_id, order_id, kind, reason, refund_amount, refund_via, idempotency_key)
values ('10000000-0000-0000-0000-0000000000d7', '30000000-0000-0000-0000-0000000000d1', 'devolucao',
        'Defeito', 30, 'nenhum', gen_random_uuid());

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d7","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is(
  (select sales from public.team_ranking('10000000-0000-0000-0000-0000000000d7',
     now() - interval '1 day', now() + interval '1 day')
   where user_id = '00000000-0000-0000-0000-0000000000d7'),
  170::numeric, 'a devolução parcial sai do valor vendido');
select is(
  (select orders from public.team_ranking('10000000-0000-0000-0000-0000000000d7',
     now() - interval '1 day', now() + interval '1 day')
   where user_id = '00000000-0000-0000-0000-0000000000d7'),
  2, 'a venda com devolução parcial continua contando como venda');
reset role;

select * from finish();
rollback;
