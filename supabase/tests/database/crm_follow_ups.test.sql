-- CRM, PR 4: follow-ups (customer_tasks), regras (crm_settings), modelos (message_templates),
-- rotina diária, linha do tempo e LGPD.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(32);

-- Gráfica A: Atendimento (gerencia o CRM), Administrador, Pia e Vito (só pedidos), Só TV.
-- Gráfica B: Administrador.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'atendimento@follow.local'),
  ('00000000-0000-0000-0000-0000000000b2', 'admin@follow.local'),
  ('00000000-0000-0000-0000-0000000000b3', 'pia@follow.local'),
  ('00000000-0000-0000-0000-0000000000b4', 'outra@follow.local'),
  ('00000000-0000-0000-0000-0000000000b5', 'vito@follow.local'),
  ('00000000-0000-0000-0000-0000000000b6', 'tv@follow.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000b1', 'bia.follow', 'Bia'),
  ('00000000-0000-0000-0000-0000000000b2', 'ana.follow', 'Ana'),
  ('00000000-0000-0000-0000-0000000000b3', 'pia.follow', 'Pia'),
  ('00000000-0000-0000-0000-0000000000b4', 'otto.follow', 'Otto'),
  ('00000000-0000-0000-0000-0000000000b5', 'vito.follow', 'Vito'),
  ('00000000-0000-0000-0000-0000000000b6', 'tito.follow', 'Tito');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000b1', 'grafica-follow-a', 'Gráfica Follow A'),
  ('10000000-0000-0000-0000-0000000000b2', 'grafica-follow-b', 'Gráfica Follow B');
insert into public.organization_roles (organization_id, name, description, permissions)
values ('10000000-0000-0000-0000-0000000000b1', 'Só TV', 'Teste', array['configuracoes.ver']),
       ('10000000-0000-0000-0000-0000000000b1', 'Só pedidos', 'Teste', array['pedidos.ver', 'pedidos.gerenciar']);
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
  from public.organization_roles r
  join (values
    ('00000000-0000-0000-0000-0000000000b1'::uuid, '10000000-0000-0000-0000-0000000000b1'::uuid, 'Atendimento'),
    ('00000000-0000-0000-0000-0000000000b2'::uuid, '10000000-0000-0000-0000-0000000000b1'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000b3'::uuid, '10000000-0000-0000-0000-0000000000b1'::uuid, 'Só pedidos'),
    ('00000000-0000-0000-0000-0000000000b4'::uuid, '10000000-0000-0000-0000-0000000000b2'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000b5'::uuid, '10000000-0000-0000-0000-0000000000b1'::uuid, 'Só pedidos'),
    ('00000000-0000-0000-0000-0000000000b6'::uuid, '10000000-0000-0000-0000-0000000000b1'::uuid, 'Só TV')
  ) as u (id, org, role_name) on u.org = r.organization_id and u.role_name = r.name;

-- Carla (carteira da Pia, com WhatsApp), Diego, Edu (sumido) e uma cliente da outra gráfica.
insert into public.customers (id, organization_id, name, whatsapp, owner_id) values
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1',
   'Carla Follow', '62988880001', '00000000-0000-0000-0000-0000000000b3'),
  ('20000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b1',
   'Diego Follow', '62988880002', null),
  ('20000000-0000-0000-0000-0000000000b4', '10000000-0000-0000-0000-0000000000b1',
   'Edu Sumido', null, null),
  ('20000000-0000-0000-0000-0000000000b3', '10000000-0000-0000-0000-0000000000b2',
   'Cliente de Outra', null, null);
insert into public.customer_contacts (id, organization_id, customer_id, name) values
  ('30000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b1',
   '20000000-0000-0000-0000-0000000000b2', 'Contato do Diego');

-- Orçamento da Carla vencendo em 2 dias (vendedor Vito), pedido do Diego entregue há 7 dias
-- (vendedor Vito) e a última compra do Edu há 100 dias (sem vendedor).
insert into public.orders (id, organization_id, status, customer_name, customer_id, seller_id, quote_valid_until)
values ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', 'orcamento',
        'Carla Follow', '20000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b5',
        (now() at time zone 'America/Sao_Paulo')::date + 2);
insert into public.orders (id, organization_id, status, customer_name, customer_id, seller_id, delivered_at)
values ('40000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-0000000000b1', 'entregue',
        'Diego Follow', '20000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b5',
        now() - interval '7 days');
insert into public.orders (id, organization_id, status, customer_name, customer_id, confirmed_at, delivered_at)
values ('40000000-0000-0000-0000-0000000000b4', '10000000-0000-0000-0000-0000000000b1', 'entregue',
        'Edu Sumido', '20000000-0000-0000-0000-0000000000b4', now() - interval '100 days',
        now() - interval '100 days');

-- Rotina -----------------------------------------------------------------------------
select is(private.crm_generate_follow_ups(), 3, 'a rotina sugere orçamento vencendo, pós-entrega e cliente sumido');
select is(
  (select row(assigned_to, kind)::text from public.customer_tasks
    where order_id = '40000000-0000-0000-0000-0000000000b1' and source = 'orcamento_vencendo'),
  row('00000000-0000-0000-0000-0000000000b3'::uuid, 'whatsapp')::text,
  'o orçamento vai para o responsável pela carteira, por WhatsApp');
select is(
  (select assigned_to from public.customer_tasks
    where order_id = '40000000-0000-0000-0000-0000000000b2' and source = 'pos_entrega'),
  '00000000-0000-0000-0000-0000000000b5'::uuid,
  'sem responsável pela carteira, o pós-entrega vai para o vendedor do pedido');
select is(
  (select row(assigned_to, kind)::text from public.customer_tasks
    where customer_id = '20000000-0000-0000-0000-0000000000b4' and source = 'cliente_inativo'),
  row(null::uuid, 'ligar')::text,
  'cliente sumido sem responsável nem vendedor vai para a fila, por telefone');
select is(private.crm_generate_follow_ups(), 0, 'rodar de novo não duplica');

-- Quem vê o quê -------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b5","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is((select count(*)::integer from public.customer_tasks), 2,
  'Vito vê o dele e a fila da equipe, não o da Pia');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated","aal":"aal1"}';
select is((select count(*)::integer from public.customer_tasks), 3,
  'quem gerencia o CRM vê todos');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b6","role":"authenticated","aal":"aal1"}';
select is((select count(*)::integer from public.customer_tasks), 0, 'perfil sem clientes não vê follow-ups');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b4","role":"authenticated","aal":"aal2"}';
select is((select count(*)::integer from public.customer_tasks), 0, 'a outra gráfica não vê os follow-ups');
select throws_ok(
  $$insert into public.customer_tasks (organization_id, customer_id, title, due_at)
    values ('10000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000b2', 'Intrusa', now())$$,
  '42501', null, 'a outra gráfica não cria follow-up');

-- Follow-up manual e responsável -----------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b5","role":"authenticated","aal":"aal1"}';
select lives_ok(
  $$insert into public.customer_tasks (organization_id, customer_id, title, due_at, assigned_to)
    values ('10000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000b2',
            'Mandar amostras', now(), '00000000-0000-0000-0000-0000000000b5')$$,
  'Vito cria um follow-up para si');
select throws_ok(
  $$insert into public.customer_tasks (organization_id, customer_id, title, due_at, assigned_to)
    values ('10000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000b2',
            'Para a Pia', now(), '00000000-0000-0000-0000-0000000000b3')$$,
  '42501', null, 'quem não gerencia o CRM não cria follow-up para outra pessoa');
select throws_ok(
  $$insert into public.customer_tasks (organization_id, customer_id, title, due_at, source)
    values ('10000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000b2',
            'Falso automático', now(), 'pos_entrega')$$,
  '42501', null, 'ninguém cria sugestão automática à mão');
select throws_ok(
  $$insert into public.customer_tasks (organization_id, customer_id, contact_id, title, due_at)
    values ('10000000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-0000000000b1',
            '30000000-0000-0000-0000-0000000000b2', 'Contato errado', now())$$,
  '23514', 'Contato não encontrado.', 'o contato precisa ser do próprio cliente');
select lives_ok(
  $$update public.customer_tasks set assigned_to = '00000000-0000-0000-0000-0000000000b5'
     where customer_id = '20000000-0000-0000-0000-0000000000b4' and source = 'cliente_inativo'$$,
  'Vito assume um follow-up da fila');
select throws_ok(
  $$update public.customer_tasks set assigned_to = '00000000-0000-0000-0000-0000000000b3'
     where customer_id = '20000000-0000-0000-0000-0000000000b4' and source = 'cliente_inativo'$$,
  '42501', null, 'Vito não passa o follow-up para a Pia');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated","aal":"aal1"}';
select lives_ok(
  $$update public.customer_tasks set assigned_to = '00000000-0000-0000-0000-0000000000b3'
     where order_id = '40000000-0000-0000-0000-0000000000b2'$$,
  'quem gerencia o CRM passa o follow-up para outra pessoa');
select throws_ok(
  $$update public.customer_tasks set assigned_to = '00000000-0000-0000-0000-0000000000b4'
     where order_id = '40000000-0000-0000-0000-0000000000b2'$$,
  '23514', 'O responsável precisa ser da equipe da gráfica.', 'o responsável é da equipe da gráfica');
select lives_ok(
  $$update public.customer_tasks set assigned_to = '00000000-0000-0000-0000-0000000000b3'
     where title = 'Mandar amostras'$$,
  'quem gerencia o CRM passa para a Pia o follow-up que o Vito criou');

-- Quem criou e passou para outra pessoa não retoma -------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b5","role":"authenticated","aal":"aal1"}';
update public.customer_tasks set assigned_to = '00000000-0000-0000-0000-0000000000b5'
 where title = 'Mandar amostras';
update public.customer_tasks set assigned_to = null where title = 'Mandar amostras';
select is(
  (select assigned_to from public.customer_tasks where title = 'Mandar amostras'),
  '00000000-0000-0000-0000-0000000000b3'::uuid,
  'o Vito ainda vê o follow-up que criou, mas não o tira da Pia');

-- Concluir e linha do tempo ---------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b3","role":"authenticated","aal":"aal1"}';
update public.customer_tasks set status = 'feita'
 where order_id = '40000000-0000-0000-0000-0000000000b1';
select is(
  (select row(completed_by, completed_at is not null)::text from public.customer_tasks
    where order_id = '40000000-0000-0000-0000-0000000000b1'),
  row('00000000-0000-0000-0000-0000000000b3'::uuid, true)::text,
  'concluir grava quem e quando');
select is(
  (select count(*)::integer from public.customer_timeline('20000000-0000-0000-0000-0000000000b1')
    where kind = 'followup'),
  1, 'o follow-up concluído entra na linha do tempo');
update public.customer_tasks set status = 'aberta'
 where order_id = '40000000-0000-0000-0000-0000000000b1';
select is(
  (select completed_at from public.customer_tasks where order_id = '40000000-0000-0000-0000-0000000000b1'),
  null::timestamptz, 'reabrir limpa a conclusão');

-- Regras e modelos --------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b5","role":"authenticated","aal":"aal1"}';
select throws_ok(
  $$insert into public.crm_settings (organization_id, quote_expiring_enabled)
    values ('10000000-0000-0000-0000-0000000000b1', false)$$,
  '42501', null, 'quem não gerencia o CRM não muda as regras');
select throws_ok(
  $$insert into public.message_templates (organization_id, name, body)
    values ('10000000-0000-0000-0000-0000000000b1', 'Meu modelo', 'Oi')$$,
  '42501', null, 'quem não gerencia o CRM não cria modelo');
select is(
  (select count(*)::integer from public.message_templates
    where organization_id = '10000000-0000-0000-0000-0000000000b1'),
  3, 'a gráfica nova já vem com 3 modelos prontos');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated","aal":"aal1"}';
select throws_ok(
  $$insert into public.message_templates (organization_id, name, body)
    values ('10000000-0000-0000-0000-0000000000b1', 'Com variável errada', 'Oi {nome}')$$,
  '23514', null, 'modelo só aceita as variáveis conhecidas');
select lives_ok(
  $$insert into public.crm_settings (organization_id, quote_expiring_enabled)
    values ('10000000-0000-0000-0000-0000000000b1', false)$$,
  'quem gerencia o CRM desliga uma regra');
reset role;
-- A rotina roda sem usuário (como no pg_cron).
set local "request.jwt.claims" to '';

insert into public.orders (id, organization_id, status, customer_name, customer_id, quote_valid_until)
values ('40000000-0000-0000-0000-0000000000b5', '10000000-0000-0000-0000-0000000000b1', 'orcamento',
        'Diego Follow', '20000000-0000-0000-0000-0000000000b2',
        (now() at time zone 'America/Sao_Paulo')::date + 1);
select is(private.crm_generate_follow_ups(), 0, 'regra desligada não gera sugestão');

-- LGPD ------------------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b2","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select lives_ok(
  $$select public.anonymize_customer('20000000-0000-0000-0000-0000000000b2')$$,
  'Administrador anonimiza o Diego');
reset role;
select is(
  (select count(*)::integer from public.customer_tasks
    where customer_id = '20000000-0000-0000-0000-0000000000b2'),
  0, 'os follow-ups do cliente anonimizado saíram');
select is(
  (select count(*)::integer from public.audit_log
    where table_name = 'customer_tasks'
      and (old_data ? 'title' or new_data ? 'title' or old_data ? 'notes' or new_data ? 'notes')
      and (coalesce(new_data, old_data) ->> 'customer_id') = '20000000-0000-0000-0000-0000000000b2'),
  0, 'a auditoria dos follow-ups não guarda mais os textos');

select * from finish();
rollback;
