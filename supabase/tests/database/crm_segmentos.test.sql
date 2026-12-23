-- CRM, PR 5: segmentos (customer_segments), prévia e exportação com auditoria.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

-- Gráfica A: Atendimento (gerencia o CRM, sem financeiro), Administrador (tudo), Só pedidos,
-- Só ver o CRM. Gráfica B: Administrador.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'atendimento@segmento.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'admin@segmento.local'),
  ('00000000-0000-0000-0000-0000000000a3', 'pedidos@segmento.local'),
  ('00000000-0000-0000-0000-0000000000a4', 'outra@segmento.local'),
  ('00000000-0000-0000-0000-0000000000a5', 'crmver@segmento.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'bia.segmento', 'Bia'),
  ('00000000-0000-0000-0000-0000000000a2', 'ana.segmento', 'Ana'),
  ('00000000-0000-0000-0000-0000000000a3', 'pia.segmento', 'Pia'),
  ('00000000-0000-0000-0000-0000000000a4', 'otto.segmento', 'Otto'),
  ('00000000-0000-0000-0000-0000000000a5', 'vera.segmento', 'Vera');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000a1', 'grafica-segmento-a', 'Gráfica Segmento A'),
  ('10000000-0000-0000-0000-0000000000a2', 'grafica-segmento-b', 'Gráfica Segmento B');
insert into public.organization_roles (organization_id, name, description, permissions)
values ('10000000-0000-0000-0000-0000000000a1', 'Só pedidos', 'Teste', array['pedidos.ver', 'pedidos.gerenciar']),
       ('10000000-0000-0000-0000-0000000000a1', 'Só ver CRM', 'Teste', array['crm.ver']);
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
  from public.organization_roles r
  join (values
    ('00000000-0000-0000-0000-0000000000a1'::uuid, '10000000-0000-0000-0000-0000000000a1'::uuid, 'Atendimento'),
    ('00000000-0000-0000-0000-0000000000a2'::uuid, '10000000-0000-0000-0000-0000000000a1'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000a3'::uuid, '10000000-0000-0000-0000-0000000000a1'::uuid, 'Só pedidos'),
    ('00000000-0000-0000-0000-0000000000a4'::uuid, '10000000-0000-0000-0000-0000000000a2'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000a5'::uuid, '10000000-0000-0000-0000-0000000000a1'::uuid, 'Só ver CRM')
  ) as u (id, org, role_name) on u.org = r.organization_id and u.role_name = r.name;

-- Carla: VIP de Goiânia, carteira da Bia, comprou R$ 500 há 100 dias, aceita WhatsApp.
-- Diego: de Anápolis, sem compras, recusou WhatsApp. Gabi: sem registro de consentimento.
-- Edu: inativo. Mais um anonimizado.
insert into public.customers (id, organization_id, name, city, tags, owner_id, whatsapp, active) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'Carla Segmento',
   'Goiânia', array['vip'], '00000000-0000-0000-0000-0000000000a1', '62988880001', true),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-0000000000a1', 'Diego Segmento',
   'Anápolis', '{}', null, '62988880002', true),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-0000000000a1', 'Gabi Segmento',
   null, '{}', null, '62988880005', true),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-0000000000a1', 'Edu Inativo',
   'Goiânia', array['vip'], null, null, false);
insert into public.customers (id, organization_id, name, anonymized_at) values
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-0000000000a1', 'Cliente anonimizado', now());
insert into public.customer_consents (organization_id, customer_id, channel, granted, source) values
  ('10000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 'whatsapp', true, 'balcao'),
  ('10000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a2', 'whatsapp', false, 'balcao');
insert into public.orders (id, organization_id, status, customer_name, customer_id, confirmed_at)
values ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'novo',
        'Carla Segmento', '20000000-0000-0000-0000-0000000000a1', now() - interval '100 days');
insert into public.order_items (organization_id, order_id, description, quantity, unit_price)
values ('10000000-0000-0000-0000-0000000000a1', '40000000-0000-0000-0000-0000000000a1', 'Banner', 1, 500);

-- Filtros -----------------------------------------------------------------------------
select ok(private.valid_segment_filters('{"tags":["vip"],"inactive_days_min":90}'), 'filtros conhecidos passam');
select ok(not private.valid_segment_filters('{"senha":"x"}'), 'chave desconhecida é recusada');
select ok(not private.valid_segment_filters('{"first_purchase_from":"2026-02-30"}'), 'data inexistente é recusada');
select ok(not private.valid_segment_filters('{"consent_channel":"whatsapp"}'), 'canal sem situação é recusado');
select ok(not private.valid_segment_filters('{"total_min":500,"total_max":100}'), 'faixa de valor invertida é recusada');

-- Segmentos salvos ------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select throws_ok(
  $$insert into public.customer_segments (organization_id, name, filters)
    values ('10000000-0000-0000-0000-0000000000a1', 'Errado', '{"senha":"x"}')$$,
  '23514', null, 'segmento com filtro desconhecido é recusado');
select lives_ok(
  $$insert into public.customer_segments (organization_id, name, filters)
    values ('10000000-0000-0000-0000-0000000000a1', 'VIPs sumidos', '{"tags":["vip"],"inactive_days_min":90}')$$,
  'quem gerencia o CRM salva um segmento');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a3","role":"authenticated","aal":"aal1"}';
select throws_ok(
  $$insert into public.customer_segments (organization_id, name, filters)
    values ('10000000-0000-0000-0000-0000000000a1', 'Meu', '{}')$$,
  '42501', null, 'quem não tem o CRM não salva segmento');
select is((select count(*)::integer from public.customer_segments), 0, 'quem não tem o CRM não vê segmentos');
select throws_ok(
  $$select * from public.segment_preview('10000000-0000-0000-0000-0000000000a1', '{}')$$,
  '42501', null, 'quem não tem o CRM não vê a prévia');

-- Prévia ------------------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","aal":"aal1"}';
select is(
  (select max(total_count)::integer from public.segment_preview('10000000-0000-0000-0000-0000000000a1', '{}')),
  3, 'sem filtro: clientes ativos, sem os inativos nem os anonimizados');
select is(
  (select max(total_count)::integer
     from public.segment_preview('10000000-0000-0000-0000-0000000000a1', '{"include_inactive":true}')),
  4, 'com os inativos');
select is(
  (select array_agg(name) from public.segment_preview('10000000-0000-0000-0000-0000000000a1',
     '{"inactive_days_min":90}')),
  array['Carla Segmento'], 'dias sem comprar');
select is(
  (select array_agg(name) from public.segment_preview('10000000-0000-0000-0000-0000000000a1', '{"tags":["vip"]}')),
  array['Carla Segmento'], 'etiqueta');
select is(
  (select array_agg(name) from public.segment_preview('10000000-0000-0000-0000-0000000000a1', '{"city":" goiânia "}')),
  array['Carla Segmento'], 'cidade, sem diferença de maiúsculas e espaços');
select is(
  (select array_agg(name) from public.segment_preview('10000000-0000-0000-0000-0000000000a1', '{"owner":"nenhum"}')),
  array['Diego Segmento', 'Gabi Segmento'], 'sem responsável pela carteira');
select is(
  (select array_agg(name) from public.segment_preview('10000000-0000-0000-0000-0000000000a1',
     '{"consent_channel":"whatsapp","consent_status":"recusa"}')),
  array['Diego Segmento'], 'quem recusou WhatsApp');
select is(
  (select count(*)::integer from public.segment_preview('10000000-0000-0000-0000-0000000000a1',
     '{"consent_channel":"email","consent_status":"sem_registro"}')),
  3, 'sem registro de e-mail');
select is(
  (select total_bought from public.segment_preview('10000000-0000-0000-0000-0000000000a1', '{"tags":["vip"]}')),
  null::numeric, 'sem o financeiro, o valor comprado não aparece');
select throws_ok(
  $$select * from public.segment_preview('10000000-0000-0000-0000-0000000000a1', '{"total_min":100}')$$,
  '42501', null, 'sem o financeiro, não filtra por valor comprado');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a2","role":"authenticated","aal":"aal2"}';
select is(
  (select array_agg(name || ':' || (total_bought = 500)::text)
     from public.segment_preview('10000000-0000-0000-0000-0000000000a1', '{"total_min":400}')),
  array['Carla Segmento:true'], 'com o financeiro, filtra e mostra o valor comprado');

-- Exportação --------------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a5","role":"authenticated","aal":"aal1"}';
select throws_ok(
  $$select * from public.segment_export('10000000-0000-0000-0000-0000000000a1', '{}', 'whatsapp')$$,
  '42501', null, 'quem só vê o CRM não exporta');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated","aal":"aal1"}';
select is(
  (select array_agg(e ->> 'name')
     from jsonb_array_elements(public.segment_export('10000000-0000-0000-0000-0000000000a1', '{}', 'whatsapp')) e),
  array['Carla Segmento'], 'por padrão, só quem aceitou ofertas no canal');
select is(
  (select array_agg(e ->> 'name')
     from jsonb_array_elements(
       public.segment_export('10000000-0000-0000-0000-0000000000a1', '{}', 'whatsapp', false)) e),
  array['Carla Segmento', 'Gabi Segmento'], 'desmarcando, entra quem nunca respondeu, nunca quem recusou');
select is(
  (select e - 'last_purchase_at'
     from jsonb_array_elements(public.segment_export('10000000-0000-0000-0000-0000000000a1',
       '{"tags":["vip"]}', 'whatsapp')) e),
  jsonb_build_object('name', 'Carla Segmento', 'contact', '62988880001', 'city', 'Goiânia',
    'state', null, 'tags', jsonb_build_array('vip'), 'orders_count', 1, 'total_bought', null,
    'consented', true),
  'só sai o contato do canal escolhido, sem valor para quem não vê o financeiro');
select throws_ok(
  $$select * from public.segment_export('10000000-0000-0000-0000-0000000000a1', '{}', 'fax')$$,
  '22023', null, 'canal desconhecido é recusado');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a4","role":"authenticated","aal":"aal2"}';
select throws_ok(
  $$select * from public.segment_preview('10000000-0000-0000-0000-0000000000a1', '{}')$$,
  '42501', null, 'a outra gráfica não vê a prévia');
select is((select count(*)::integer from public.customer_segments), 0, 'a outra gráfica não vê os segmentos');
reset role;

select is(
  (select count(*)::integer from public.audit_log
    where organization_id = '10000000-0000-0000-0000-0000000000a1' and action = 'EXPORT'
      and actor_id = '00000000-0000-0000-0000-0000000000a1'),
  3, 'cada exportação fica na auditoria');
select is(
  (select array_agg((new_data ->> 'linhas')::integer order by id) from public.audit_log
    where organization_id = '10000000-0000-0000-0000-0000000000a1' and action = 'EXPORT'),
  array[1, 2, 1], 'a auditoria guarda quantas linhas saíram');

select * from finish();
rollback;
