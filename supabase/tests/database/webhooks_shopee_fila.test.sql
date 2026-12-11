-- Fila de webhooks: entregas presas voltam para a fila; trava de renovação do token da Shopee.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000f1', 'grafica-wf', 'Gráfica WF');
insert into public.webhook_endpoints (id, organization_id, url, events)
values ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1',
        'https://exemplo.com/gancho', '{pedido.criado}');
insert into public.webhook_secrets (endpoint_id, organization_id, secret)
values ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1',
        'whsec_' || repeat('b', 40));

-- Presa há 20 minutos com 2 tentativas; outra presa com 8 tentativas; uma recente.
insert into public.webhook_deliveries
  (organization_id, endpoint_id, event, payload, status, attempts, run_after, claimed_at)
values
  ('10000000-0000-0000-0000-0000000000f1', '50000000-0000-0000-0000-0000000000f1',
   'pedido.criado', '{"n":1}', 'processando', 2, now() - interval '1 hour', now() - interval '20 minutes'),
  ('10000000-0000-0000-0000-0000000000f1', '50000000-0000-0000-0000-0000000000f1',
   'pedido.criado', '{"n":2}', 'processando', 8, now() - interval '1 hour', now() - interval '20 minutes'),
  ('10000000-0000-0000-0000-0000000000f1', '50000000-0000-0000-0000-0000000000f1',
   'pedido.criado', '{"n":3}', 'processando', 1, now() - interval '1 hour', now() - interval '1 minute');

create temp table pegas on commit drop as select * from public.webhook_claim(10);

select is((select count(*)::int from pegas), 1, 'a entrega presa volta e é pega de novo');
select is((select payload ->> 'n' from pegas), '1', 'é a presa com poucas tentativas');
select is((select status from public.webhook_deliveries where payload ->> 'n' = '2'), 'erro',
  'presa na 8ª tentativa vira erro');
select is((select status from public.webhook_deliveries where payload ->> 'n' = '3'), 'processando',
  'a entrega recente continua com quem a pegou');
select ok((select claimed_at > now() - interval '1 minute' from public.webhook_deliveries
  where payload ->> 'n' = '1'), 'claim grava a hora em que pegou');

-- Trava de renovação: só uma por vez.
insert into public.marketplace_shops (id, organization_id, marketplace, external_shop_id, name)
values ('20000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1',
        'shopee', '987654', 'Loja WF');
select ok(public.marketplace_refresh_lock('20000000-0000-0000-0000-0000000000f1'), 'a primeira renovação pega a trava');
select ok(not public.marketplace_refresh_lock('20000000-0000-0000-0000-0000000000f1'), 'a segunda espera');

select lives_ok($$ select public.marketplace_refresh_unlock('20000000-0000-0000-0000-0000000000f1') $$,
  'libera a trava');
select ok(public.marketplace_refresh_lock('20000000-0000-0000-0000-0000000000f1'), 'liberada, pega de novo');
select ok(not has_function_privilege('authenticated', 'public.marketplace_refresh_lock(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.webhook_claim(integer)', 'execute'),
  'o app logado não chama a fila nem a trava');

select * from finish();
rollback;
