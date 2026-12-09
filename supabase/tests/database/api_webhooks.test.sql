-- API v1 e webhooks: chaves, permissões, fila de entregas e criação de pedido.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'admin@api.local'),
  ('00000000-0000-0000-0000-0000000000d2', 'aten@api.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000d1', 'ana.api', 'Ana'),
  ('00000000-0000-0000-0000-0000000000d2', 'beto.api', 'Beto');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000d1', 'grafica-api', 'Gráfica API');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000d1', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000d1' and r.is_admin;
-- Atendimento gerencia pedidos, mas não integrações.
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000d2', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000d1' and r.name = 'Atendimento';

insert into public.products (id, organization_id, name) values
  ('30000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', 'Cartão de visita');
insert into public.product_variants (id, organization_id, product_id, sku, name, base_price) values
  ('31000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1',
   '30000000-0000-0000-0000-0000000000d1', 'CV-100', '100 un', 45);

select ok('integracoes.gerenciar' = any (private.valid_permissions()), 'permissão Integrações existe');
select ok('integracoes.gerenciar' = any (private.sensitive_permissions()), 'Integrações é permissão sensível');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated","aal":"aal2"}';
set local role authenticated;

select lives_ok(
  $$ insert into public.api_keys (id, organization_id, name, prefix, key_hash, scopes)
     values ('40000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', 'Site',
             'gx_abcd1234', repeat('a', 64), '{pedidos.ler,pedidos.criar}') $$,
  'o administrador cria chave de API');

select throws_ok(
  $$ insert into public.api_keys (organization_id, name, prefix, key_hash, scopes)
     values ('10000000-0000-0000-0000-0000000000d1', 'X', 'gx_abcd9999', repeat('b', 64), '{tudo}') $$,
  '23514', null, 'escopo desconhecido é recusado');

update public.api_keys set revoked_at = now() where id = '40000000-0000-0000-0000-0000000000d1';
select throws_ok(
  $$ update public.api_keys set revoked_at = null where id = '40000000-0000-0000-0000-0000000000d1' $$,
  '23514', null, 'revogar é definitivo');

select lives_ok(
  $$ insert into public.webhook_endpoints (id, organization_id, url, events)
     values ('50000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1',
             'https://exemplo.com/gancho', '{pedido.criado,pedido.etapa}') $$,
  'o administrador cadastra webhook');

select throws_ok(
  $$ insert into public.webhook_endpoints (organization_id, url, events)
     values ('10000000-0000-0000-0000-0000000000d1', 'http://exemplo.com', '{pedido.criado}') $$,
  '23514', null, 'webhook só com https');

select throws_ok($$ select * from public.webhook_secrets $$,
  '42501', null, 'o segredo do webhook não é lido pelo app');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated","aal":"aal2"}';
select is((select count(*)::int from public.webhook_endpoints), 0, 'sem a permissão, não vê os webhooks');

reset role;
insert into public.webhook_secrets (endpoint_id, organization_id, secret)
values ('50000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1',
        'whsec_' || repeat('a', 40));

-- A função roda num comando à parte: um select não enxerga o que a própria função grava.
create temp table pedido_api on commit drop as
select public.api_create_order(
  '10000000-0000-0000-0000-0000000000d1', '{"cliente_nome":"Cliente API"}',
  '[{"sku":"CV-100","quantidade":2,"unit_price":1}]', 'pedido-1') as id;

select is(
  (select total from public.orders where id = (select id from pedido_api)),
  90.00::numeric, 'pedido pela API usa o preço do cadastro');

set constraints all immediate;
select is((select count(*)::int from public.webhook_deliveries where event = 'pedido.criado'),
  1, 'pedido criado entra na fila do webhook');

select * from finish();
rollback;
