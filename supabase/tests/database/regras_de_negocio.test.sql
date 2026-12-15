-- Regras de negócio da revisão de dezembro: teto de desconto em todo pedido,
-- cancelamento com pedidos.cancelar, token do link só para quem gerencia,
-- observação interna e "já recebido" só com financeiro.gerenciar.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(21);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000ab1', 'atendimento@rn.local'),
  ('00000000-0000-0000-0000-000000000ab2', 'admin@rn.local'),
  ('00000000-0000-0000-0000-000000000ab3', 'producao@rn.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-000000000ab1', 'ana.rn', 'Ana'),
  ('00000000-0000-0000-0000-000000000ab2', 'gil.rn', 'Gil'),
  ('00000000-0000-0000-0000-000000000ab3', 'pio.rn', 'Pio');
insert into public.organizations (id, slug, name)
values ('10000000-0000-0000-0000-000000000ab1', 'grafica-rn', 'Gráfica RN');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
from (values
  ('00000000-0000-0000-0000-000000000ab1'::uuid, 'Atendimento'),
  ('00000000-0000-0000-0000-000000000ab2'::uuid, 'Administrador'),
  ('00000000-0000-0000-0000-000000000ab3'::uuid, 'Produção')
) as u (id, role)
join public.organization_roles r
  on r.organization_id = '10000000-0000-0000-0000-000000000ab1' and r.name = u.role;

insert into public.products (id, organization_id, name, fulfillment) values
  ('30000000-0000-0000-0000-000000000ab1', '10000000-0000-0000-0000-000000000ab1', 'Caneca RN', 'pronta_entrega');
insert into public.product_variants (id, organization_id, product_id, sku, name, base_price) values
  ('40000000-0000-0000-0000-000000000ab1', '10000000-0000-0000-0000-000000000ab1',
   '30000000-0000-0000-0000-000000000ab1', 'CAN-RN', 'Branca', 10);
insert into public.stock_movements (organization_id, variant_id, type, quantity)
values ('10000000-0000-0000-0000-000000000ab1', '40000000-0000-0000-0000-000000000ab1', 'entrada', 100);

-- O gatilho do teto roda no fim da transação; aqui, a cada comando.
set constraints orders_discount_ceiling immediate;

-- ---------------------------------------------------------------------------
-- Teto de desconto no pedido e no orçamento (limites padrão 15% / 30%).
-- ---------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-000000000ab1","role":"authenticated","aal":"aal1"}';
set local role authenticated;

select throws_ok(
  $$ select public.create_order('10000000-0000-0000-0000-000000000ab1', 'orcamento',
       '{"customer_name":"Cliente X","discount":20}', '[{"description":"Banner","quantity":1,"unit_price":100}]') $$,
  '42501', null, 'orçamento com 20% sem liberação é recusado');

select public.create_order('10000000-0000-0000-0000-000000000ab1', 'novo',
  '{"customer_name":"Bia","discount":10,"notes":"Entregar na portaria","internal_notes":"Cliente atrasa pagamento"}',
  '[{"description":"Banner","quantity":1,"unit_price":100}]') as p10 \gset

select throws_ok(
  format($$ select public.update_order(%L, '{"customer_name":"Bia","discount":40}',
       '[{"description":"Banner","quantity":1,"unit_price":100}]') $$, :'p10'),
  '42501', null, 'acima do limite do gerente é sempre recusado');
select throws_ok(
  format($$ update public.orders set discount = 25 where id = %L $$, :'p10'),
  '42501', null, 'update direto na tabela também respeita o teto');
select throws_ok(
  format($$ update public.order_items set unit_price = 50 where order_id = %L $$, :'p10'),
  '42501', null, 'baratear os itens para subir o percentual também é recusado');
select throws_ok(
  format($$ update public.orders set channel = 'shopee', discount = 90 where id = %L $$, :'p10'),
  '42501', null, 'trocar o canal para Shopee não escapa do teto');
reset role;

-- Liberação vencida não vale.
insert into public.discount_authorizations (id, organization_id, authorized_by, max_percent, created_at, expires_at)
values ('70000000-0000-0000-0000-000000000ab2', '10000000-0000-0000-0000-000000000ab1',
        '00000000-0000-0000-0000-000000000ab2', 25, now() - interval '10 minutes', now() - interval '6 minutes');
set local role authenticated;
select throws_ok(
  $$ select public.create_order('10000000-0000-0000-0000-000000000ab1', 'novo',
       '{"customer_name":"Cliente X","discount":20}', '[{"description":"Banner","quantity":1,"unit_price":100}]',
       '70000000-0000-0000-0000-000000000ab2') $$,
  '42501', null, 'liberação vencida é recusada');
reset role;

-- Pedido antigo, de antes do teto, com 20% sem liberação: editar sem subir passa.
set local "request.jwt.claims" to '{}';
update public.orders set discount = 20, discount_percent = 0 where id = :'p10';
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-000000000ab1","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select lives_ok(
  format($$ select public.update_order(%L, '{"customer_name":"Bia Souza","discount":20}',
       '[{"description":"Banner","quantity":1,"unit_price":100}]') $$, :'p10'),
  'pedido antigo: editar mantendo o desconto não pede liberação');
select throws_ok(
  format($$ select public.update_order(%L, '{"customer_name":"Bia Souza","discount":22}',
       '[{"description":"Banner","quantity":1,"unit_price":100}]') $$, :'p10'),
  '42501', null, 'pedido antigo: subir o desconto pede liberação');
reset role;

select results_eq(
  format($$ select notes, internal_notes from public.orders where id = %L $$, :'p10'),
  $$ values (null::text, 'Cliente atrasa pagamento'::text) $$,
  'observação interna gravada separada da observação impressa (e mantida na edição)');

-- Gerente libera 25%.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-000000000ab2","role":"authenticated","aal":"aal2"}';
set local role authenticated;
insert into public.discount_authorizations (id, organization_id, max_percent)
values ('70000000-0000-0000-0000-000000000ab1', '10000000-0000-0000-0000-000000000ab1', 25);
reset role;

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-000000000ab1","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select public.create_order('10000000-0000-0000-0000-000000000ab1', 'orcamento',
  '{"customer_name":"Caio","discount":20}', '[{"description":"Banner","quantity":1,"unit_price":100}]',
  '70000000-0000-0000-0000-000000000ab1') as q20 \gset
select lives_ok(
  format($$ select public.update_order(%L, '{"customer_name":"Caio Lima","discount":20}',
       '[{"description":"Banner","quantity":1,"unit_price":100}]') $$, :'q20'),
  'editar o orçamento sem subir o desconto não pede nova liberação');
reset role;

select results_eq(
  format($$ select discount_percent, discount_authorized_by from public.orders where id = %L $$, :'q20'),
  $$ values (20.00::numeric, '00000000-0000-0000-0000-000000000ab2'::uuid) $$,
  'orçamento com 20% guarda quem liberou');
select is(
  (select count(*)::int from public.order_events where order_id = :'q20' and type = 'desconto_autorizado'),
  1, 'histórico registra a liberação uma vez');

-- ---------------------------------------------------------------------------
-- Cancelar exige pedidos.cancelar (orçamento recusado não).
-- ---------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-000000000ab1","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select throws_ok(
  format($$ select public.change_order_status(%L, 'cancelado', 'Cliente desistiu') $$, :'p10'),
  '42501', null, 'sem pedidos.cancelar não cancela pedido');
select throws_ok(
  format($$ select public.change_order_status(%L, 'orcamento') $$, :'p10'),
  '42501', null, 'voltar o pedido para orçamento também exige pedidos.cancelar');
select lives_ok(
  format($$ select public.change_order_status(%L, 'cancelado', 'Cliente recusou') $$, :'q20'),
  'orçamento recusado pode ser cancelado por quem gerencia pedidos');
reset role;
-- O gatilho vale também dentro de funções security definer (aqui, como superusuário
-- com as credenciais da Atendimento).
select throws_ok(
  format($$ update public.orders set status = 'cancelado', cancel_reason = 'x' where id = %L $$, :'p10'),
  '42501', 'Sem permissão para cancelar ou reabrir pedidos.', 'o gatilho barra quem não tem pedidos.cancelar');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-000000000ab2","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select lives_ok(
  format($$ select public.change_order_status(%L, 'cancelado', 'Cliente desistiu') $$, :'p10'),
  'com pedidos.cancelar, cancela');
reset role;

-- ---------------------------------------------------------------------------
-- Token do link do cliente só para quem gerencia.
-- ---------------------------------------------------------------------------
insert into public.art_links (organization_id, order_id, created_by)
values ('10000000-0000-0000-0000-000000000ab1', :'q20', '00000000-0000-0000-0000-000000000ab2');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-000000000ab3","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is((select count(*)::int from public.art_links), 0, 'quem só vê pedidos não lê o token da arte');
reset role;

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-000000000ab1","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is((select count(*)::int from public.art_links), 1, 'quem gerencia pedidos lê o link');
reset role;

select ok(
  (select qual like '%pedidos.gerenciar%' and qual not like '%pedidos.ver%'
     from pg_policies where tablename = 'quote_links' and policyname = 'Ler links da proposta'),
  'token da proposta só com pedidos.gerenciar');

-- ---------------------------------------------------------------------------
-- "Já recebido" na venda só dá baixa com financeiro.gerenciar.
-- ---------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-000000000ab2","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select public.create_sale('10000000-0000-0000-0000-000000000ab1', '{"customer_name":"Duda"}',
  '[{"variant_id":"40000000-0000-0000-0000-000000000ab1","description":"Caneca","quantity":2}]',
  true) as venda_adm \gset
reset role;
select is((select status from public.receivables where order_id = :'venda_adm'), 'recebido',
  'com financeiro.gerenciar, a venda paga dá baixa na conta');

select * from finish();
rollback;
