-- CRM, PR 6: recompra prevista (customer_repurchase_forecasts) e a regra "recompra".
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(19);

-- Gráfica A: Atendimento (gerencia o CRM) e Só cadastros. Gráfica B: Administrador.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'atendimento@recompra.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'outra@recompra.local'),
  ('00000000-0000-0000-0000-0000000000b3', 'cadastros@recompra.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000b1', 'bia.recompra', 'Bia'),
  ('00000000-0000-0000-0000-0000000000b2', 'otto.recompra', 'Otto'),
  ('00000000-0000-0000-0000-0000000000b3', 'caio.recompra', 'Caio');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000b1', 'grafica-recompra-a', 'Gráfica Recompra A'),
  ('10000000-0000-0000-0000-0000000000b2', 'grafica-recompra-b', 'Gráfica Recompra B');
insert into public.organization_roles (organization_id, name, description, permissions)
values ('10000000-0000-0000-0000-0000000000b1', 'Só cadastros', 'Teste', array['cadastros.ver']);
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
  from public.organization_roles r
  join (values
    ('00000000-0000-0000-0000-0000000000b1'::uuid, '10000000-0000-0000-0000-0000000000b1'::uuid, 'Atendimento'),
    ('00000000-0000-0000-0000-0000000000b2'::uuid, '10000000-0000-0000-0000-0000000000b2'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000b3'::uuid, '10000000-0000-0000-0000-0000000000b1'::uuid, 'Só cadastros')
  ) as u (id, org, role_name) on u.org = r.organization_id and u.role_name = r.name;

-- Cartões e Banners, um produto de cada.
insert into public.product_categories (id, organization_id, name) values
  ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', 'Cartões'),
  ('30000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b1', 'Banners');
insert into public.products (id, organization_id, category_id, name) values
  ('31000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1',
   '30000000-0000-0000-0000-0000000000b1', 'Cartão de visita'),
  ('31000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b1',
   '30000000-0000-0000-0000-0000000000b2', 'Banner lona');
insert into public.product_variants (id, organization_id, product_id, sku, name) values
  ('32000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1',
   '31000000-0000-0000-0000-0000000000b1', 'CART-REC', 'Padrão'),
  ('32000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b1',
   '31000000-0000-0000-0000-0000000000b2', 'BAN-REC', 'Padrão');

-- Carla (carteira da Bia): cartões há 110 e há 60 dias (a cada 50, próxima há 10 dias),
-- banner uma vez. Diego: cartões duas vezes no mesmo dia, há 100 dias, e mais uma há 50
-- (2 compras a cada 50 dias; sem juntar o dia seriam 3 a cada 25). Gabi: cartões com 3 dias
-- de intervalo (curto demais).
insert into public.customers (id, organization_id, name, owner_id, whatsapp) values
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', 'Carla Recompra',
   '00000000-0000-0000-0000-0000000000b1', '62988880001'),
  ('20000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b1', 'Diego Recompra', null, null),
  ('20000000-0000-0000-0000-0000000000b3', '10000000-0000-0000-0000-0000000000b1', 'Gabi Recompra', null, null);
insert into public.orders (id, organization_id, status, customer_name, customer_id, confirmed_at) values
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', 'novo', 'Carla Recompra',
   '20000000-0000-0000-0000-0000000000b1', now() - interval '110 days'),
  ('40000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b1', 'novo', 'Carla Recompra',
   '20000000-0000-0000-0000-0000000000b1', now() - interval '60 days'),
  ('40000000-0000-0000-0000-0000000000b3', '10000000-0000-0000-0000-0000000000b1', 'novo', 'Diego Recompra',
   '20000000-0000-0000-0000-0000000000b2',
   (((now() at time zone 'America/Sao_Paulo')::date - 100) + time '10:00') at time zone 'America/Sao_Paulo'),
  ('40000000-0000-0000-0000-0000000000b4', '10000000-0000-0000-0000-0000000000b1', 'novo', 'Diego Recompra',
   '20000000-0000-0000-0000-0000000000b2',
   (((now() at time zone 'America/Sao_Paulo')::date - 100) + time '15:00') at time zone 'America/Sao_Paulo'),
  ('40000000-0000-0000-0000-0000000000b7', '10000000-0000-0000-0000-0000000000b1', 'novo', 'Diego Recompra',
   '20000000-0000-0000-0000-0000000000b2',
   (((now() at time zone 'America/Sao_Paulo')::date - 50) + time '10:00') at time zone 'America/Sao_Paulo'),
  ('40000000-0000-0000-0000-0000000000b5', '10000000-0000-0000-0000-0000000000b1', 'novo', 'Gabi Recompra',
   '20000000-0000-0000-0000-0000000000b3', now() - interval '40 days'),
  ('40000000-0000-0000-0000-0000000000b6', '10000000-0000-0000-0000-0000000000b1', 'novo', 'Gabi Recompra',
   '20000000-0000-0000-0000-0000000000b3', now() - interval '37 days');
insert into public.order_items (organization_id, order_id, variant_id, description, quantity, unit_price)
select '10000000-0000-0000-0000-0000000000b1', o.id, '32000000-0000-0000-0000-0000000000b1', 'Cartões', 1, 100
  from unnest(array['40000000-0000-0000-0000-0000000000b1', '40000000-0000-0000-0000-0000000000b2',
                    '40000000-0000-0000-0000-0000000000b3', '40000000-0000-0000-0000-0000000000b4',
                    '40000000-0000-0000-0000-0000000000b7',
                    '40000000-0000-0000-0000-0000000000b5', '40000000-0000-0000-0000-0000000000b6']::uuid[]) as o (id);
insert into public.order_items (organization_id, order_id, variant_id, description, quantity, unit_price)
values ('10000000-0000-0000-0000-0000000000b1', '40000000-0000-0000-0000-0000000000b2',
        '32000000-0000-0000-0000-0000000000b2', 'Banner', 1, 200);

-- Cálculo ------------------------------------------------------------------------------
select is(private.crm_compute_repurchase() >= 1, true, 'a rotina calcula as previsões');
select results_eq(
  $$select purchases, avg_interval_days,
           next_expected_on - (now() at time zone 'America/Sao_Paulo')::date
      from public.customer_repurchase_forecasts
     where customer_id = '20000000-0000-0000-0000-0000000000b1'$$,
  $$values (2, 50, -10)$$,
  'Carla: 2 compras de cartões a cada 50 dias, próxima prevista há 10 dias');
select is((select count(*)::integer from public.customer_repurchase_forecasts
            where category_id = '30000000-0000-0000-0000-0000000000b2'), 0,
  'uma compra só (banner) não gera previsão');
select results_eq(
  $$select purchases, avg_interval_days from public.customer_repurchase_forecasts
     where customer_id = '20000000-0000-0000-0000-0000000000b2'$$,
  $$values (2, 50)$$,
  'dois pedidos no mesmo dia contam como uma compra');
select is((select count(*)::integer from public.customer_repurchase_forecasts
            where customer_id = '20000000-0000-0000-0000-0000000000b3'), 0,
  'intervalo menor que 7 dias não gera previsão');

-- Follow-up ----------------------------------------------------------------------------
select is(private.crm_generate_repurchase_follow_ups(), 2, 'a regra sugere os follow-ups de Carla e Diego');
select results_eq(
  $$select source, assigned_to, kind, product_category_id, title like 'Recompra prevista: Cartões, por volta de %'
      from public.customer_tasks where customer_id = '20000000-0000-0000-0000-0000000000b1'$$,
  $$values ('recompra'::text, '00000000-0000-0000-0000-0000000000b1'::uuid, 'whatsapp'::text,
            '30000000-0000-0000-0000-0000000000b1'::uuid, true)$$,
  'o follow-up vai para a responsável, com a categoria e a data prevista');
select is(private.crm_generate_repurchase_follow_ups(), 0, 'não repete a sugestão aberta');
update public.customer_tasks set status = 'feita'
 where customer_id = '20000000-0000-0000-0000-0000000000b1' and source = 'recompra';
select is(private.crm_generate_repurchase_follow_ups(), 0, 'nem depois de concluída, no mesmo ciclo');

insert into public.crm_settings (organization_id, repurchase_enabled)
values ('10000000-0000-0000-0000-0000000000b1', false);
delete from public.customer_tasks where customer_id = '20000000-0000-0000-0000-0000000000b1';
select is(private.crm_generate_repurchase_follow_ups(), 0, 'com a regra desligada, nada é sugerido');

-- Acesso -------------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is((select count(*)::integer from public.customer_repurchase_forecasts), 2,
  'quem vê o CRM lê as previsões');
select throws_ok(
  $$insert into public.customer_repurchase_forecasts
      (organization_id, customer_id, category_id, purchases, avg_interval_days, last_purchase_on, next_expected_on)
    values ('10000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000b2',
            '30000000-0000-0000-0000-0000000000b1', 2, 30, current_date, current_date + 30)$$,
  '42501', null, 'ninguém grava previsão pela tela');
select throws_ok(
  $$insert into public.customer_tasks (organization_id, customer_id, product_category_id, title, due_at)
    values ('10000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000b2',
            '30000000-0000-0000-0000-0000000000b1', 'Forçado', now())$$,
  '42501', null, 'a categoria do follow-up é só da rotina');
select lives_ok(
  $$update public.crm_settings set repurchase_enabled = true, repurchase_days = 20
     where organization_id = '10000000-0000-0000-0000-0000000000b1'$$,
  'quem gerencia o CRM ajusta a regra');
select throws_ok(
  $$update public.crm_settings set repurchase_days = 61
     where organization_id = '10000000-0000-0000-0000-0000000000b1'$$,
  '23514', null, 'a antecedência tem limite');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b3","role":"authenticated","aal":"aal1"}';
select is((select count(*)::integer from public.customer_repurchase_forecasts), 0,
  'quem só vê o cadastro não lê o histórico de compra');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated","aal":"aal2"}';
select is((select count(*)::integer from public.customer_repurchase_forecasts), 0,
  'outra gráfica não vê a previsão');

reset role;
select is((select count(*)::integer from public.customer_repurchase_forecasts
            where customer_id = '20000000-0000-0000-0000-0000000000b1'), 1, 'a previsão existe antes de anonimizar');
update public.customers set anonymized_at = now(), name = 'Cliente anonimizado'
 where id = '20000000-0000-0000-0000-0000000000b1';
select is((select count(*)::integer from public.customer_repurchase_forecasts
            where customer_id = '20000000-0000-0000-0000-0000000000b1'), 0,
  'anonimizar apaga a previsão do cliente');

select * from finish();
rollback;
