-- Somas do Início, do Financeiro e do ranking: permissão conferida no banco.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'aten@sb.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'fin@sb.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'aten.sb', 'Atendimento'),
  ('00000000-0000-0000-0000-0000000000a2', 'fin.sb', 'Financeiro');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000a1', 'grafica-sb', 'Gráfica SB'),
  ('10000000-0000-0000-0000-0000000000a2', 'grafica-sb2', 'Gráfica SB2');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
from public.organization_roles r
join (values ('00000000-0000-0000-0000-0000000000a1'::uuid, 'Atendimento'),
             ('00000000-0000-0000-0000-0000000000a2'::uuid, 'Financeiro')) as u (id, role)
  on u.role = r.name
where r.organization_id = '10000000-0000-0000-0000-0000000000a1';

insert into public.orders (organization_id, status, customer_name, due_date)
values ('10000000-0000-0000-0000-0000000000a1', 'novo', 'Cliente SB', current_date);
-- Venda confirmada lançada pelo Atendimento: entra no ranking.
insert into public.orders (organization_id, status, customer_name, confirmed_at, created_by)
values ('10000000-0000-0000-0000-0000000000a1', 'novo', 'Cliente SB 2', now() - interval '1 hour',
        '00000000-0000-0000-0000-0000000000a1');

set local role authenticated;
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","aal":"aal2"}';

select throws_ok(
  $$ select * from public.revenue_by_day('10000000-0000-0000-0000-0000000000a1', current_date) $$,
  '42501', null, 'sem o financeiro, não vê o faturamento');
select throws_ok(
  $$ select * from public.finance_open_totals('10000000-0000-0000-0000-0000000000a1', current_date) $$,
  '42501', null, 'sem o financeiro, não vê as contas em aberto');
select is(
  (select due_today from public.open_order_counts('10000000-0000-0000-0000-0000000000a1',
     current_date, '{novo}') where status = 'novo'),
  1, 'conta os pedidos em aberto e os que vencem hoje');
select is(
  (select count(*)::int from public.team_ranking('10000000-0000-0000-0000-0000000000a1',
     now() - interval '30 days', now() + interval '1 day') where sales is not null),
  0, 'sem o financeiro, o ranking não traz valores em R$');
select is(
  (select orders from public.team_ranking('10000000-0000-0000-0000-0000000000a1',
     now() - interval '30 days', now() + interval '1 day')
   where user_id = '00000000-0000-0000-0000-0000000000a1'),
  1, 'mas traz a contagem de vendas');
select throws_ok(
  $$ select * from public.open_order_counts('10000000-0000-0000-0000-0000000000a2', current_date, '{novo}') $$,
  '42501', null, 'outra gráfica: recusado');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated","aal":"aal2"}';
select is(
  (select rec_total from public.finance_open_totals('10000000-0000-0000-0000-0000000000a1', current_date)),
  0::numeric, 'o financeiro vê os totais em aberto');
select is(
  (select count(*)::int from public.team_ranking('10000000-0000-0000-0000-0000000000a1',
     now() - interval '30 days', now() + interval '1 day') where sales is not null),
  1, 'com o financeiro, o ranking traz o valor');
select throws_ok(
  $$ select * from public.team_ranking('10000000-0000-0000-0000-0000000000a1',
       now() - interval '500 days', now()) $$,
  '22023', null, 'período do ranking limitado');

reset role;
select ok(not has_function_privilege('anon', 'public.revenue_by_day(uuid, date)', 'execute'),
  'visitante não chama as somas');

select * from finish();
rollback;
