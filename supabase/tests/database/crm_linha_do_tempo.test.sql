-- CRM, PR 3: anotações do cliente (customer_notes), linha do tempo e LGPD.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);

-- Gráfica A: Atendimento (CRM), Administrador, Só pedidos (gerencia), Só TV.
-- Gráfica B: Administrador.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'atendimento@notas.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'admin@notas.local'),
  ('00000000-0000-0000-0000-0000000000c3', 'pedidos@notas.local'),
  ('00000000-0000-0000-0000-0000000000c4', 'outra@notas.local'),
  ('00000000-0000-0000-0000-0000000000c5', 'tv@notas.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000c1', 'bia.notas', 'Bia'),
  ('00000000-0000-0000-0000-0000000000c2', 'ana.notas', 'Ana'),
  ('00000000-0000-0000-0000-0000000000c3', 'pia.notas', 'Pia'),
  ('00000000-0000-0000-0000-0000000000c4', 'otto.notas', 'Otto'),
  ('00000000-0000-0000-0000-0000000000c5', 'tito.notas', 'Tito');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000c1', 'grafica-notas-a', 'Gráfica Notas A'),
  ('10000000-0000-0000-0000-0000000000c2', 'grafica-notas-b', 'Gráfica Notas B');
insert into public.organization_roles (organization_id, name, description, permissions)
values ('10000000-0000-0000-0000-0000000000c1', 'Só TV', 'Teste', array['configuracoes.ver']),
       ('10000000-0000-0000-0000-0000000000c1', 'Só pedidos', 'Teste', array['pedidos.ver', 'pedidos.gerenciar']);
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
  from public.organization_roles r
  join (values
    ('00000000-0000-0000-0000-0000000000c1'::uuid, '10000000-0000-0000-0000-0000000000c1'::uuid, 'Atendimento'),
    ('00000000-0000-0000-0000-0000000000c2'::uuid, '10000000-0000-0000-0000-0000000000c1'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000c3'::uuid, '10000000-0000-0000-0000-0000000000c1'::uuid, 'Só pedidos'),
    ('00000000-0000-0000-0000-0000000000c4'::uuid, '10000000-0000-0000-0000-0000000000c2'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000c5'::uuid, '10000000-0000-0000-0000-0000000000c1'::uuid, 'Só TV')
  ) as u (id, org, role_name) on u.org = r.organization_id and u.role_name = r.name;

insert into public.customers (id, organization_id, name) values
  ('20000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'Carla Notas'),
  ('20000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c1', 'Diego Notas'),
  ('20000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000c2', 'Cliente de Outra');
insert into public.customer_contacts (id, organization_id, customer_id, name) values
  ('30000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
   '20000000-0000-0000-0000-0000000000c1', 'Rui Compras'),
  ('30000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c1',
   '20000000-0000-0000-0000-0000000000c2', 'Contato do Diego');
-- Um orçamento da Carla (gera o evento "criado") e um consentimento.
insert into public.orders (id, organization_id, status, customer_name, customer_id)
values ('40000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
        'orcamento', 'Carla Notas', '20000000-0000-0000-0000-0000000000c1');
insert into public.customer_consents (organization_id, customer_id, channel, granted, source)
values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c1',
        'whatsapp', true, 'balcao');
-- Anotações de base (a equipe não escolhe o id): uma da Bia, citando o contato, e uma da Pia.
insert into public.customer_notes (id, organization_id, customer_id, contact_id, body, author_id)
values ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
        '20000000-0000-0000-0000-0000000000c1', '30000000-0000-0000-0000-0000000000c1',
        'Prefere retirar no balcão', '00000000-0000-0000-0000-0000000000c1'),
       ('50000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000c1',
        '20000000-0000-0000-0000-0000000000c1', null,
        'Pediu orçamento de banner', '00000000-0000-0000-0000-0000000000c3');

-- Atendimento anota -------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated","aal":"aal1"}';
set local role authenticated;

select lives_ok(
  $$insert into public.customer_notes (organization_id, customer_id, contact_id, body)
    values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c1',
            '30000000-0000-0000-0000-0000000000c1', 'Ligar depois das 14h')$$,
  'Atendimento anota sobre o cliente, citando o contato');
select is(
  (select author_id from public.customer_notes where body = 'Ligar depois das 14h'),
  '00000000-0000-0000-0000-0000000000c1'::uuid,
  'o autor é quem gravou');
select throws_ok(
  $$insert into public.customer_notes (organization_id, customer_id, body, author_id)
    values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c1',
            'Em nome de outra pessoa', '00000000-0000-0000-0000-0000000000c2')$$,
  '42501', null, 'ninguém grava anotação em nome de outra pessoa');
select throws_ok(
  $$insert into public.customer_notes (organization_id, customer_id, body, channel)
    values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c1',
            'Pelo canal', 'whatsapp')$$,
  '42501', null, 'o canal fica reservado (Fase 14)');
select throws_ok(
  $$insert into public.customer_notes (organization_id, customer_id, contact_id, body)
    values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c1',
            '30000000-0000-0000-0000-0000000000c2', 'Contato de outro cliente')$$,
  '23514', 'Contato não encontrado.', 'o contato precisa ser do próprio cliente');
select throws_ok(
  $$insert into public.customer_notes (organization_id, customer_id, body)
    values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c1', '   ')$$,
  '23514', null, 'anotação em branco é recusada');
select throws_ok(
  $$insert into public.customer_notes (organization_id, customer_id, body)
    values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c3',
            'Cliente de outra gráfica')$$,
  '23514', 'Cliente não encontrado.', 'cliente de outra gráfica não recebe anotação');

select lives_ok(
  $$update public.customer_notes set body = 'Prefere retirar no balcão, à tarde'
     where id = '50000000-0000-0000-0000-0000000000c1'$$,
  'o autor edita a própria anotação');
select throws_ok(
  $$update public.customer_notes set customer_id = '20000000-0000-0000-0000-0000000000c2'
     where id = '50000000-0000-0000-0000-0000000000c1'$$,
  '42501', null, 'a anotação não muda de cliente');
select is(
  (select count(*)::integer from public.customer_notes
    where id = '50000000-0000-0000-0000-0000000000c1'
      and body = 'Prefere retirar no balcão, à tarde'),
  1, 'a edição ficou gravada');

-- Só pedidos anota, mas não edita a dos outros nem apaga ---------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated","aal":"aal1"}';
select lives_ok(
  $$insert into public.customer_notes (organization_id, customer_id, body)
    values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c1',
            'Quer amostra de papel')$$,
  'quem gerencia pedidos também anota');
update public.customer_notes set body = 'Trocado por outra pessoa'
 where id = '50000000-0000-0000-0000-0000000000c1';
delete from public.customer_notes where id = '50000000-0000-0000-0000-0000000000c1';

-- Administrador não edita a anotação de outra pessoa, mas apaga --------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated","aal":"aal2"}';
update public.customer_notes set body = 'Trocado pelo admin'
 where id = '50000000-0000-0000-0000-0000000000c1';
select is(
  (select body from public.customer_notes where id = '50000000-0000-0000-0000-0000000000c1'),
  'Prefere retirar no balcão, à tarde',
  'só o autor edita: as tentativas de Só pedidos e do Administrador não mudam nada');

-- Linha do tempo ---------------------------------------------------------------------
select is(
  (select array_agg(kind order by kind) from public.customer_timeline('20000000-0000-0000-0000-0000000000c1')),
  array['anotacao', 'anotacao', 'anotacao', 'anotacao', 'consentimento', 'pedido'],
  'a linha do tempo junta pedido, anotações e consentimento');
select is(
  (select array_agg(edited order by edited) from public.customer_timeline('20000000-0000-0000-0000-0000000000c1')
    where kind = 'anotacao'),
  array[false, false, false, true],
  'só a anotação cujo texto mudou aparece como editada');
select is(
  (select count(*)::integer from public.customer_timeline('20000000-0000-0000-0000-0000000000c1', null, null, 2)),
  2, 'a linha do tempo respeita o limite');
select is(
  (select count(*)::integer
     from public.customer_timeline('20000000-0000-0000-0000-0000000000c1',
            (select at from public.customer_timeline('20000000-0000-0000-0000-0000000000c1', null, null, 2)
              order by at, key limit 1),
            (select key from public.customer_timeline('20000000-0000-0000-0000-0000000000c1', null, null, 2)
              order by at, key limit 1))),
  4, 'a próxima página traz o resto, sem repetir');

select lives_ok(
  $$delete from public.customer_notes where id = '50000000-0000-0000-0000-0000000000c3'$$,
  'quem gerencia o CRM apaga anotação');
reset role;
select is(
  (select count(*)::integer from public.customer_notes where id = '50000000-0000-0000-0000-0000000000c3'),
  0, 'a anotação apagada saiu');
set local role authenticated;

-- Quem não vê clientes, e a outra gráfica ------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c5","role":"authenticated","aal":"aal1"}';
select is((select count(*)::integer from public.customer_notes), 0,
  'perfil sem clientes não lê anotações');
select is(
  (select count(*)::integer from public.customer_timeline('20000000-0000-0000-0000-0000000000c1')),
  0, 'perfil sem clientes recebe a linha do tempo vazia');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c4","role":"authenticated","aal":"aal1"}';
select is((select count(*)::integer from public.customer_notes), 0,
  'a outra gráfica não lê as anotações');
select throws_ok(
  $$insert into public.customer_notes (organization_id, customer_id, body)
    values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c1', 'Intrusa')$$,
  '42501', null, 'a outra gráfica não anota');

-- LGPD: anonimizar apaga as anotações e o texto delas na auditoria ------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated","aal":"aal2"}';
select lives_ok(
  $$select public.anonymize_customer('20000000-0000-0000-0000-0000000000c1')$$,
  'Administrador anonimiza o cliente');
select throws_ok(
  $$insert into public.customer_notes (organization_id, customer_id, body)
    values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c1', 'Depois')$$,
  '23514', 'Cliente não encontrado.', 'cliente anonimizado não recebe anotação');
reset role;

select is(
  (select count(*)::integer from public.customer_notes
    where customer_id = '20000000-0000-0000-0000-0000000000c1'),
  0, 'as anotações do cliente anonimizado saíram');
select is(
  (select count(*)::integer from public.audit_log
    where table_name = 'customer_notes'
      and (old_data ? 'body' or new_data ? 'body' or old_data ? 'contact_id' or new_data ? 'contact_id')
      and (coalesce(new_data, old_data) ->> 'customer_id') = '20000000-0000-0000-0000-0000000000c1'),
  0, 'a auditoria das anotações não guarda mais o texto');

select * from finish();
rollback;
