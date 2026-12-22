-- CRM, PR 2: condições comerciais do cliente, prazo no vencimento, refazer pedido e resumo.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

-- Gráfica A: Atendimento (CRM), Só TV, Só pedidos (gerencia), Só ver pedidos.
-- Gráfica B: Administrador.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'atendimento@ficha.local'),
  ('00000000-0000-0000-0000-0000000000d2', 'tv@ficha.local'),
  ('00000000-0000-0000-0000-0000000000d3', 'pedidos@ficha.local'),
  ('00000000-0000-0000-0000-0000000000d4', 'outra@ficha.local'),
  ('00000000-0000-0000-0000-0000000000d5', 'ver@ficha.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000d1', 'bia.ficha', 'Bia'),
  ('00000000-0000-0000-0000-0000000000d2', 'tito.ficha', 'Tito'),
  ('00000000-0000-0000-0000-0000000000d3', 'pia.ficha', 'Pia'),
  ('00000000-0000-0000-0000-0000000000d4', 'otto.ficha', 'Otto'),
  ('00000000-0000-0000-0000-0000000000d5', 'vera.ficha', 'Vera');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000d1', 'grafica-ficha-a', 'Gráfica Ficha A'),
  ('10000000-0000-0000-0000-0000000000d2', 'grafica-ficha-b', 'Gráfica Ficha B');
insert into public.organization_roles (organization_id, name, description, permissions)
values ('10000000-0000-0000-0000-0000000000d1', 'Só TV', 'Teste', array['configuracoes.ver']),
       ('10000000-0000-0000-0000-0000000000d1', 'Só pedidos', 'Teste', array['pedidos.ver', 'pedidos.gerenciar']),
       ('10000000-0000-0000-0000-0000000000d1', 'Só ver pedidos', 'Teste', array['pedidos.ver']);
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
  from public.organization_roles r
  join (values
    ('00000000-0000-0000-0000-0000000000d1'::uuid, '10000000-0000-0000-0000-0000000000d1'::uuid, 'Atendimento'),
    ('00000000-0000-0000-0000-0000000000d2'::uuid, '10000000-0000-0000-0000-0000000000d1'::uuid, 'Só TV'),
    ('00000000-0000-0000-0000-0000000000d3'::uuid, '10000000-0000-0000-0000-0000000000d1'::uuid, 'Só pedidos'),
    ('00000000-0000-0000-0000-0000000000d4'::uuid, '10000000-0000-0000-0000-0000000000d2'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000d5'::uuid, '10000000-0000-0000-0000-0000000000d1'::uuid, 'Só ver pedidos')
  ) as u (id, org, role_name) on u.org = r.organization_id and u.role_name = r.name;

insert into public.customers (id, organization_id, name) values
  ('20000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', 'Carla Ficha'),
  ('20000000-0000-0000-0000-0000000000d3', '10000000-0000-0000-0000-0000000000d2', 'Cliente de Outra');
insert into public.payment_methods (id, organization_id, name, kind, fee_pct, settlement_days)
values ('30000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', 'Boleto', 'boleto', 0, 2);

-- Condições comerciais --------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated","aal":"aal1"}';
set local role authenticated;

select lives_ok(
  $$update public.customers set default_payment_terms_days = 30, default_discount_pct = 5
     where id = '20000000-0000-0000-0000-0000000000d1'$$,
  'Atendimento grava prazo e desconto padrão do cliente');
select throws_ok(
  $$update public.customers set default_payment_terms_days = 181
     where id = '20000000-0000-0000-0000-0000000000d1'$$,
  '23514', null, 'prazo padrão vai até 180 dias');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d3","role":"authenticated","aal":"aal1"}';
select throws_ok(
  $$update public.customers set default_discount_pct = 20
     where id = '20000000-0000-0000-0000-0000000000d1'$$,
  '42501', null, 'quem só gerencia pedidos não muda o desconto padrão');
select throws_ok(
  $$insert into public.customers (organization_id, name, default_payment_terms_days)
    values ('10000000-0000-0000-0000-0000000000d1', 'Novo com prazo', 30)$$,
  '42501', null, 'quem só gerencia pedidos não cria cliente com prazo');
select lives_ok(
  $$update public.customers set notes = 'liga de manhã'
     where id = '20000000-0000-0000-0000-0000000000d1'$$,
  'quem só gerencia pedidos ainda edita o restante do cadastro');

-- Prazo do pedido no vencimento --------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated","aal":"aal1"}';

select public.create_order('10000000-0000-0000-0000-0000000000d1', 'novo',
  '{"customer_id":"20000000-0000-0000-0000-0000000000d1","customer_name":"Carla Ficha","payment_method_id":"30000000-0000-0000-0000-0000000000d1","payment_terms_days":"30","shipping":"0","discount":"0"}',
  '[{"description":"Banner","quantity":"1","unit_price":"100"}]')
  as order_a \gset

select is((select payment_terms_days from public.orders where id = :'order_a'), 30::smallint,
  'o pedido guarda o prazo do cliente');

reset role;
select is((select due_date from public.receivables where order_id = :'order_a'),
  (now() at time zone 'America/Sao_Paulo')::date + 32,
  'vencimento soma o prazo da forma de pagamento (2) e o do cliente (30)');

set local role authenticated;
select public.update_order(:'order_a',
  '{"customer_id":"20000000-0000-0000-0000-0000000000d1","customer_name":"Carla Ficha","payment_method_id":"30000000-0000-0000-0000-0000000000d1","payment_terms_days":"10","shipping":"0","discount":"0"}',
  '[{"description":"Banner","quantity":"1","unit_price":"100"}]');
reset role;
select is((select due_date from public.receivables where order_id = :'order_a'),
  (now() at time zone 'America/Sao_Paulo')::date + 12,
  'mudar o prazo no pedido muda o vencimento da conta em aberto');

set local role authenticated;
select public.create_order('10000000-0000-0000-0000-0000000000d1', 'orcamento',
  '{"customer_id":"20000000-0000-0000-0000-0000000000d1","customer_name":"Carla Ficha","shipping":"0","discount":"0"}',
  '[{"description":"Cartão","quantity":"1","unit_price":"50"}]')
  as quote_a \gset
select is((select payment_terms_days from public.orders where id = :'quote_a'), 0::smallint,
  'sem prazo informado, o pedido fica com 0 dias');

-- Prazo acima do cadastro: só CRM ou financeiro ---------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d3","role":"authenticated","aal":"aal1"}';
select throws_ok(
  $$select public.create_order('10000000-0000-0000-0000-0000000000d1', 'orcamento',
    '{"customer_id":"20000000-0000-0000-0000-0000000000d1","customer_name":"Carla Ficha","payment_terms_days":"60","shipping":"0","discount":"0"}',
    '[{"description":"Banner","quantity":"1","unit_price":"100"}]')$$,
  '42501', null, 'vendedor não dá prazo maior que o do cadastro do cliente');
select lives_ok(
  $$select public.create_order('10000000-0000-0000-0000-0000000000d1', 'orcamento',
    '{"customer_id":"20000000-0000-0000-0000-0000000000d1","customer_name":"Carla Ficha","payment_terms_days":"15","shipping":"0","discount":"0"}',
    '[{"description":"Banner","quantity":"1","unit_price":"100"}]')$$,
  'vendedor dá prazo menor ou igual ao do cadastro');
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated","aal":"aal1"}';
select lives_ok(
  $$select public.create_order('10000000-0000-0000-0000-0000000000d1', 'orcamento',
    '{"customer_id":"20000000-0000-0000-0000-0000000000d1","customer_name":"Carla Ficha","payment_terms_days":"60","shipping":"0","discount":"0"}',
    '[{"description":"Banner","quantity":"1","unit_price":"100"}]')$$,
  'quem gerencia o CRM estende o prazo');

-- Refazer pedido -------------------------------------------------------------------------
select public.create_order('10000000-0000-0000-0000-0000000000d1', 'orcamento',
  format('{"customer_id":"20000000-0000-0000-0000-0000000000d1","customer_name":"Carla Ficha","shipping":"0","discount":"0","reorder_of_id":"%s"}', :'order_a')::jsonb,
  '[{"description":"Banner","quantity":"1","unit_price":"120"}]')
  as reorder_a \gset
select is((select reorder_of_id from public.orders where id = :'reorder_a'), :'order_a'::uuid,
  'o orçamento refeito aponta para o pedido de origem');

select public.update_order(:'reorder_a',
  format('{"customer_id":"20000000-0000-0000-0000-0000000000d1","customer_name":"Carla Ficha","shipping":"0","discount":"0","reorder_of_id":"%s"}', :'quote_a')::jsonb,
  '[{"description":"Banner","quantity":"1","unit_price":"120"}]');
select is((select reorder_of_id from public.orders where id = :'reorder_a'), :'order_a'::uuid,
  'editar o pedido não troca a origem');

select throws_ok(
  format($$select public.create_order('10000000-0000-0000-0000-0000000000d1', 'orcamento',
    '{"customer_name":"Carla Ficha","shipping":"0","discount":"0","reorder_of_id":"%s"}',
    '[{"description":"Banner","quantity":"1","unit_price":"120"}]')$$, :'quote_a'),
  '23514', 'Pedido de origem não encontrado.', 'orçamento não serve de origem');

reset role;
insert into public.orders (id, organization_id, status, customer_name, channel)
values ('40000000-0000-0000-0000-0000000000d3', '10000000-0000-0000-0000-0000000000d2', 'novo',
        'Cliente de Outra', 'balcao');
set local role authenticated;
select throws_ok(
  $$select public.create_order('10000000-0000-0000-0000-0000000000d1', 'orcamento',
    '{"customer_name":"Carla Ficha","shipping":"0","discount":"0","reorder_of_id":"40000000-0000-0000-0000-0000000000d3"}',
    '[{"description":"Banner","quantity":"1","unit_price":"120"}]')$$,
  '23514', 'Pedido de origem não encontrado.', 'pedido de outra gráfica não serve de origem');

-- Resumo da ficha ---------------------------------------------------------------------
select results_eq(
  $$select orders_count, total_bought, avg_ticket, open_quotes
      from public.customer_summary('20000000-0000-0000-0000-0000000000d1')$$,
  $$values (1, 100.00::numeric, 100.00::numeric, 4)$$,
  'resumo: um pedido de R$ 100 e quatro orçamentos em aberto');

reset role;
update public.receivables set due_date = (now() at time zone 'America/Sao_Paulo')::date - 5
 where order_id = :'order_a';
set local role authenticated;
select results_eq(
  $$select overdue_count, overdue_total from public.customer_summary('20000000-0000-0000-0000-0000000000d1')$$,
  $$values (1, 100.00::numeric)$$,
  'o Atendimento (vende) vê a conta vencida do cliente');

select public.update_order(:'order_a',
  '{"customer_id":"20000000-0000-0000-0000-0000000000d1","customer_name":"Carla Ficha","payment_method_id":"30000000-0000-0000-0000-0000000000d1","payment_terms_days":"20","shipping":"0","discount":"0"}',
  '[{"description":"Banner","quantity":"1","unit_price":"100"}]');
reset role;
select is((select due_date from public.receivables where order_id = :'order_a'),
  (now() at time zone 'America/Sao_Paulo')::date - 5,
  'mudar o prazo não mexe em conta já vencida');
set local role authenticated;

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d3","role":"authenticated","aal":"aal1"}';
select is((select overdue_count from public.customer_summary('20000000-0000-0000-0000-0000000000d1')), 1,
  'quem vende também vê a conta vencida');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d5","role":"authenticated","aal":"aal1"}';
select results_eq(
  $$select orders_count, overdue_count, overdue_total from public.customer_summary('20000000-0000-0000-0000-0000000000d1')$$,
  $$values (1, null::integer, null::numeric)$$,
  'quem só vê pedidos não vê as contas vencidas');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated","aal":"aal1"}';
select throws_ok(
  $$select * from public.customer_summary('20000000-0000-0000-0000-0000000000d1')$$,
  '42501', 'Cliente não encontrado.', 'sem pedidos nem CRM, o resumo é negado');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d4","role":"authenticated","aal":"aal1"}';
select throws_ok(
  $$select * from public.customer_summary('20000000-0000-0000-0000-0000000000d1')$$,
  '42501', 'Cliente não encontrado.', 'outra gráfica não lê o resumo');

reset role;
update public.customers set anonymized_at = now(), name = 'Cliente anonimizado'
 where id = '20000000-0000-0000-0000-0000000000d3';
select throws_ok(
  $$update public.customers set default_payment_terms_days = 15
     where id = '20000000-0000-0000-0000-0000000000d3'$$,
  '42501', 'Cliente anonimizado não pode ser editado.', 'cliente anonimizado não muda de condição');

select * from finish();
rollback;
