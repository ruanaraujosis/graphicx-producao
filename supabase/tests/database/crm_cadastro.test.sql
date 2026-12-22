-- CRM, PR 1: contatos, consentimentos, etiquetas, responsável, indicação e LGPD.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(31);

-- Gráfica A: Atendimento (gerencia vendas → CRM), um perfil só de TV (sem clientes) e
-- Administrador. Gráfica B: Administrador de outra gráfica.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'atendimento@crm.local'),
  ('00000000-0000-0000-0000-0000000000e2', 'designer@crm.local'),
  ('00000000-0000-0000-0000-0000000000e3', 'admin@crm.local'),
  ('00000000-0000-0000-0000-0000000000e4', 'outra@crm.local'),
  ('00000000-0000-0000-0000-0000000000e5', 'pedidos@crm.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000e1', 'bia.crm', 'Bia'),
  ('00000000-0000-0000-0000-0000000000e2', 'davi.crm', 'Davi'),
  ('00000000-0000-0000-0000-0000000000e3', 'ana.crm', 'Ana'),
  ('00000000-0000-0000-0000-0000000000e4', 'otto.crm', 'Otto'),
  ('00000000-0000-0000-0000-0000000000e5', 'pia.crm', 'Pia');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000e1', 'grafica-crm-a', 'Gráfica CRM A'),
  ('10000000-0000-0000-0000-0000000000e2', 'grafica-crm-b', 'Gráfica CRM B');
insert into public.organization_roles (organization_id, name, description, permissions)
values ('10000000-0000-0000-0000-0000000000e1', 'Só TV', 'Teste sem clientes', array['configuracoes.ver']),
       ('10000000-0000-0000-0000-0000000000e1', 'Só pedidos', 'Teste de pedidos', array['pedidos.gerenciar']);
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
  from public.organization_roles r
  join (values
    ('00000000-0000-0000-0000-0000000000e1'::uuid, '10000000-0000-0000-0000-0000000000e1'::uuid, 'Atendimento'),
    ('00000000-0000-0000-0000-0000000000e2'::uuid, '10000000-0000-0000-0000-0000000000e1'::uuid, 'Só TV'),
    ('00000000-0000-0000-0000-0000000000e3'::uuid, '10000000-0000-0000-0000-0000000000e1'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000e4'::uuid, '10000000-0000-0000-0000-0000000000e2'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000e5'::uuid, '10000000-0000-0000-0000-0000000000e1'::uuid, 'Só pedidos')
  ) as u (id, org, role_name) on u.org = r.organization_id and u.role_name = r.name;

insert into public.customers (id, organization_id, name, whatsapp) values
  ('20000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1',
   'Carla Cliente', '62988880001'),
  ('20000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-0000000000e1',
   'Diego Indicado', null),
  ('20000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-0000000000e2',
   'Cliente de Outra', null);

-- Permissão e perfis ---------------------------------------------------------------
select ok('crm.gerenciar' = any (private.valid_permissions()), 'crm.gerenciar existe no catálogo');
select ok(
  (select permissions @> array['crm.ver', 'crm.gerenciar'] from public.organization_roles
    where organization_id = '10000000-0000-0000-0000-0000000000e1' and name = 'Atendimento'),
  'o perfil Atendimento de uma gráfica nova já vem com o CRM');
select ok(
  not (select permissions && array['crm.ver', 'crm.gerenciar'] from public.organization_roles
        where organization_id = '10000000-0000-0000-0000-0000000000e1' and name = 'Designer'),
  'o Designer não recebe o CRM');

-- Atendimento: contatos e consentimento ------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated","aal":"aal1"}';
set local role authenticated;

select lives_ok(
  $$insert into public.customer_contacts (id, organization_id, customer_id, name, role, whatsapp, is_primary)
    values ('30000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1',
            '20000000-0000-0000-0000-0000000000e1', 'Rui Compras', 'compras', '62977770001', true)$$,
  'Atendimento cadastra contato');
select throws_ok(
  $$insert into public.customer_contacts (organization_id, customer_id, name, is_primary)
    values ('10000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e1',
            'Sol Financeiro', true)$$,
  '23505', null, 'só um contato principal por cliente');
select throws_ok(
  $$insert into public.customer_contacts (organization_id, customer_id, name)
    values ('10000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e3', 'Intruso')$$,
  '23514', 'Cliente não encontrado.', 'contato não aponta para cliente de outra gráfica');

select lives_ok(
  $$insert into public.customer_consents (organization_id, customer_id, contact_id, channel, granted, source, recorded_by, recorded_at)
    values ('10000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e1',
            '30000000-0000-0000-0000-0000000000e1', 'whatsapp', true, 'balcao',
            '00000000-0000-0000-0000-0000000000e3', '2020-01-01')$$,
  'Atendimento registra consentimento');
select is(
  (select row(recorded_by, recorded_at > now() - interval '1 minute')::text
     from public.customer_consents where customer_id = '20000000-0000-0000-0000-0000000000e1'),
  row('00000000-0000-0000-0000-0000000000e1'::uuid, true)::text,
  'quem gravou e quando vêm do servidor, não do pedido');
select throws_ok(
  $$update public.customer_consents set granted = false
     where customer_id = '20000000-0000-0000-0000-0000000000e1'$$,
  '42501', null, 'consentimento não pode ser alterado');
select throws_ok(
  $$delete from public.customer_consents where customer_id = '20000000-0000-0000-0000-0000000000e1'$$,
  '42501', null, 'consentimento não pode ser apagado');

insert into public.customer_consents (organization_id, customer_id, channel, granted, source)
values ('10000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e1',
        'whatsapp', false, 'whatsapp');
select is(
  (select granted from public.customer_consent_status
    where customer_id = '20000000-0000-0000-0000-0000000000e1' and channel = 'whatsapp'),
  false, 'a situação atual é o último registro do canal');
select throws_ok(
  $$delete from public.customer_contacts where id = '30000000-0000-0000-0000-0000000000e1'$$,
  '23503', null, 'contato que respondeu sobre ofertas não é apagado (prova do consentimento)');

-- Etiquetas, responsável e indicação ----------------------------------------------------
select lives_ok(
  $$update public.customers
       set tags = array['vip', 'agência'], owner_id = '00000000-0000-0000-0000-0000000000e1',
           referred_by_customer_id = null
     where id = '20000000-0000-0000-0000-0000000000e1'$$,
  'etiquetas e responsável da equipe');
update public.customers set referred_by_customer_id = '20000000-0000-0000-0000-0000000000e1'
 where id = '20000000-0000-0000-0000-0000000000e2';
select throws_ok(
  $$update public.customers set tags = array[' com espaço']
     where id = '20000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'Cada etiqueta precisa ter de 1 a 30 caracteres.', 'etiqueta inválida é recusada');
select throws_ok(
  $$update public.customers set owner_id = '00000000-0000-0000-0000-0000000000e4'
     where id = '20000000-0000-0000-0000-0000000000e1'$$,
  '42501', 'O responsável precisa ser da equipe da gráfica.', 'responsável de outra gráfica é recusado');
select throws_ok(
  $$update public.customers set referred_by_customer_id = '20000000-0000-0000-0000-0000000000e3'
     where id = '20000000-0000-0000-0000-0000000000e1'$$,
  '23514', 'Cliente que indicou não encontrado.', 'indicação por cliente de outra gráfica é recusada');
select throws_ok(
  $$update public.customers set referred_by_customer_id = id
     where id = '20000000-0000-0000-0000-0000000000e1'$$,
  '23514', null, 'cliente não indica a si mesmo');
reset role;

-- Só pedidos: edita o cliente, mas não etiquetas nem responsável ---------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e5","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select lives_ok(
  $$update public.customers set notes = 'Prefere retirar' where id = '20000000-0000-0000-0000-0000000000e2'$$,
  'quem gerencia pedidos edita o cadastro');
select throws_ok(
  $$update public.customers set owner_id = '00000000-0000-0000-0000-0000000000e5'
     where id = '20000000-0000-0000-0000-0000000000e2'$$,
  '42501', null, 'mas não reatribui a carteira');
select throws_ok(
  $$insert into public.customers (organization_id, name, tags)
    values ('10000000-0000-0000-0000-0000000000e1', 'Nova Cliente', array['vip'])$$,
  '42501', null, 'nem cria cliente com etiquetas');
reset role;

-- Perfil sem cadastro, pedidos nem CRM ---------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is_empty($$select 1 from public.customer_contacts$$, 'sem permissão de clientes não lê contatos');
select is_empty($$select 1 from public.customer_consent_status$$, 'nem consentimentos');
select throws_ok(
  $$insert into public.customer_contacts (organization_id, customer_id, name)
    values ('10000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e1', 'Teste')$$,
  '42501', null, 'nem cadastra contato');
reset role;

-- Outra gráfica ------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e4","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is_empty(
  $$select id from public.customer_contacts union all select id from public.customer_consents$$,
  'outra gráfica não vê contatos nem consentimentos');
select throws_ok(
  $$insert into public.customer_contacts (organization_id, customer_id, name)
    values ('10000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e1', 'Intruso')$$,
  '42501', null, 'outra gráfica não grava contato na gráfica A');
select throws_ok(
  $$insert into public.customer_consents (organization_id, customer_id, channel, granted, source)
    values ('10000000-0000-0000-0000-0000000000e2', '20000000-0000-0000-0000-0000000000e1',
            'email', true, 'outro')$$,
  '23514', 'Cliente não encontrado.', 'nem registra consentimento em cliente da gráfica A');
reset role;

-- LGPD ------------------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e3","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select lives_ok(
  $$select public.anonymize_customer('20000000-0000-0000-0000-0000000000e1')$$,
  'Administrador anonimiza o cliente');
reset role;

select is(
  (select count(*)::int from public.customer_contacts c
    where c.customer_id = '20000000-0000-0000-0000-0000000000e1')
  + (select count(*)::int from public.customer_consents k
      where k.customer_id = '20000000-0000-0000-0000-0000000000e1'),
  0, 'contatos e consentimentos do titular saem');
select is(
  (select row(tags, referred_by_customer_id)::text from public.customers
    where id = '20000000-0000-0000-0000-0000000000e1'),
  row('{}'::text[], null::uuid)::text, 'etiquetas e indicação do titular são limpas');
select is(
  (select referred_by_customer_id from public.customers
    where id = '20000000-0000-0000-0000-0000000000e2'),
  null, 'quem o titular indicou perde o vínculo');
select is_empty(
  $$select 1 from public.audit_log
     where table_name = 'customer_contacts'
       and (old_data ? 'name' or new_data ? 'name' or old_data ? 'whatsapp' or new_data ? 'whatsapp')
       and coalesce(new_data, old_data) ->> 'customer_id' = '20000000-0000-0000-0000-0000000000e1'$$,
  'a auditoria dos contatos fica sem nome e telefone');

select * from finish();
rollback;
