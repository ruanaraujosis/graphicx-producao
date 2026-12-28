-- CRM, PR 7: classificação RFV (customer_scores), leitura na ficha e filtro dos segmentos.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

-- Gráfica A: Atendimento (CRM, sem financeiro), Administrador (vê o financeiro) e Só
-- cadastros. Gráfica B: Administrador.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'atendimento@rfv.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'outra@rfv.local'),
  ('00000000-0000-0000-0000-0000000000c3', 'cadastros@rfv.local'),
  ('00000000-0000-0000-0000-0000000000c4', 'admin@rfv.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000c1', 'bia.rfv', 'Bia'),
  ('00000000-0000-0000-0000-0000000000c2', 'otto.rfv', 'Otto'),
  ('00000000-0000-0000-0000-0000000000c3', 'caio.rfv', 'Caio'),
  ('00000000-0000-0000-0000-0000000000c4', 'ana.rfv', 'Ana Admin');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000c1', 'grafica-rfv-a', 'Gráfica RFV A'),
  ('10000000-0000-0000-0000-0000000000c2', 'grafica-rfv-b', 'Gráfica RFV B');
insert into public.organization_roles (organization_id, name, description, permissions)
values ('10000000-0000-0000-0000-0000000000c1', 'Só cadastros', 'Teste', array['cadastros.ver']);
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
  from public.organization_roles r
  join (values
    ('00000000-0000-0000-0000-0000000000c1'::uuid, '10000000-0000-0000-0000-0000000000c1'::uuid, 'Atendimento'),
    ('00000000-0000-0000-0000-0000000000c2'::uuid, '10000000-0000-0000-0000-0000000000c2'::uuid, 'Administrador'),
    ('00000000-0000-0000-0000-0000000000c3'::uuid, '10000000-0000-0000-0000-0000000000c1'::uuid, 'Só cadastros'),
    ('00000000-0000-0000-0000-0000000000c4'::uuid, '10000000-0000-0000-0000-0000000000c1'::uuid, 'Administrador')
  ) as u (id, org, role_name) on u.org = r.organization_id and u.role_name = r.name;

-- Clientes da gráfica A (compras nos últimos 12 meses, a não ser o Fábio):
--   Amanda: 4 pedidos, o último há 5 dias, R$ 4.000  -> campeã
--   Bruno:  1 pedido há 300 dias, R$ 50              -> perdido
--   Célia:  3 pedidos, o último há 250 dias, R$ 3.000 -> em risco
--   Davi:   1 pedido há 3 dias, R$ 100               -> promissor
--   Eva:    2 pedidos, o último há 100 dias, R$ 1.000 -> fiel
--   Fábio:  1 pedido há 400 dias                     -> sem nota
insert into public.customers (id, organization_id, name) values
  ('20000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'Amanda RFV'),
  ('20000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c1', 'Bruno RFV'),
  ('20000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000c1', 'Célia RFV'),
  ('20000000-0000-0000-0000-0000000000c4', '10000000-0000-0000-0000-0000000000c1', 'Davi RFV'),
  ('20000000-0000-0000-0000-0000000000c5', '10000000-0000-0000-0000-0000000000c1', 'Eva RFV'),
  ('20000000-0000-0000-0000-0000000000c6', '10000000-0000-0000-0000-0000000000c1', 'Fábio RFV');
insert into public.orders (organization_id, status, customer_name, customer_id, total, confirmed_at)
select '10000000-0000-0000-0000-0000000000c1', 'novo', c.name, c.id, p.total, now() - p.ago * interval '1 day'
  from (values
    ('20000000-0000-0000-0000-0000000000c1'::uuid, 5, 1000), ('20000000-0000-0000-0000-0000000000c1'::uuid, 30, 1000),
    ('20000000-0000-0000-0000-0000000000c1'::uuid, 60, 1000), ('20000000-0000-0000-0000-0000000000c1'::uuid, 90, 1000),
    ('20000000-0000-0000-0000-0000000000c2'::uuid, 300, 50),
    ('20000000-0000-0000-0000-0000000000c3'::uuid, 250, 1000), ('20000000-0000-0000-0000-0000000000c3'::uuid, 280, 1000),
    ('20000000-0000-0000-0000-0000000000c3'::uuid, 300, 1000),
    ('20000000-0000-0000-0000-0000000000c4'::uuid, 3, 100),
    ('20000000-0000-0000-0000-0000000000c5'::uuid, 100, 500), ('20000000-0000-0000-0000-0000000000c5'::uuid, 150, 500),
    ('20000000-0000-0000-0000-0000000000c6'::uuid, 400, 500)
  ) as p (customer_id, ago, total)
  join public.customers c on c.id = p.customer_id;
-- Célia teve R$ 2.550 devolvidos (fica com R$ 450, abaixo da Eva).
insert into public.order_returns (organization_id, order_id, kind, reason, refund_amount, refund_via, idempotency_key)
select o.organization_id, o.id, 'devolucao', 'Defeito', 850, 'nenhum', gen_random_uuid()
  from public.orders o where o.customer_id = '20000000-0000-0000-0000-0000000000c3';
-- Gráfica B: um cliente que gasta muito não mexe nas faixas da A.
insert into public.customers (id, organization_id, name) values
  ('20000000-0000-0000-0000-0000000000c9', '10000000-0000-0000-0000-0000000000c2', 'Zeca RFV');
insert into public.orders (organization_id, status, customer_name, customer_id, total, confirmed_at) values
  ('10000000-0000-0000-0000-0000000000c2', 'novo', 'Zeca RFV', '20000000-0000-0000-0000-0000000000c9', 100000, now() - interval '1 day');
-- Orçamento e cancelado não contam.
insert into public.orders (organization_id, status, customer_name, customer_id, total, confirmed_at) values
  ('10000000-0000-0000-0000-0000000000c1', 'orcamento', 'Bruno RFV', '20000000-0000-0000-0000-0000000000c2', 9000, now()),
  ('10000000-0000-0000-0000-0000000000c1', 'cancelado', 'Bruno RFV', '20000000-0000-0000-0000-0000000000c2', 9000, now());

-- Cálculo ------------------------------------------------------------------------------
select is(private.crm_compute_rfv(), 6, 'a rotina classifica quem comprou nos últimos 12 meses, nas duas gráficas');
select results_eq(
  $$select c.name, s.label from public.customer_scores s
      join public.customers c on c.id = s.customer_id
     where s.organization_id = '10000000-0000-0000-0000-0000000000c1' order by c.name$$,
  $$values ('Amanda RFV'::text, 'campeao'::text), ('Bruno RFV', 'perdido'), ('Célia RFV', 'em_risco'),
           ('Davi RFV', 'promissor'), ('Eva RFV', 'fiel')$$,
  'cada cliente recebe o rótulo pelas notas');
select results_eq(
  $$select recency_score, frequency_score, monetary_score from public.customer_scores
     where customer_id = '20000000-0000-0000-0000-0000000000c1'$$,
  $$values (4::smallint, 5::smallint, 5::smallint)$$,
  'notas de 1 a 5 pela posição dentro da gráfica');
select is((select count(*)::integer from public.customer_scores
            where customer_id = '20000000-0000-0000-0000-0000000000c6'), 0,
  'quem não comprou nos últimos 12 meses fica sem nota');
select results_eq(
  $$select monetary_score from public.customer_scores
     where customer_id in ('20000000-0000-0000-0000-0000000000c3', '20000000-0000-0000-0000-0000000000c5')
     order by customer_id$$,
  $$values (3::smallint), (4::smallint)$$,
  'a devolução sai do valor: Célia fica abaixo da Eva');
select results_eq(
  $$select recency_score, frequency_score, monetary_score, label from public.customer_scores
     where customer_id = '20000000-0000-0000-0000-0000000000c9'$$,
  $$values (3::smallint, 3::smallint, 3::smallint, 'fiel'::text)$$,
  'cada gráfica tem as próprias faixas: cliente único fica no meio');
select is(private.crm_compute_rfv(), 6, 'recalcular não duplica');

-- Acesso -------------------------------------------------------------------------------
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is((select count(*)::integer from public.customer_scores), 5, 'quem vê o CRM lê o rótulo');
select throws_ok(
  $$select monetary_score from public.customer_scores$$,
  '42501', null, 'a nota de valor não sai direto da tabela');
select results_eq(
  $$select recency_score, frequency_score, monetary_score, label
      from public.customer_rfv('20000000-0000-0000-0000-0000000000c1')$$,
  $$values (4::smallint, 5::smallint, null::smallint, 'campeao'::text)$$,
  'sem o financeiro, a ficha mostra o rótulo sem a nota de valor');
select throws_ok(
  $$insert into public.customer_scores
      (organization_id, customer_id, recency_score, frequency_score, monetary_score, label)
    values ('10000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-0000000000c6', 5, 5, 5, 'campeao')$$,
  '42501', null, 'ninguém grava a classificação pela tela');
select results_eq(
  $$select name from public.segment_preview('10000000-0000-0000-0000-0000000000c1', '{"rfv_label":"campeao"}')$$,
  $$values ('Amanda RFV'::text)$$,
  'o segmento filtra pelo rótulo');
select results_eq(
  $$select name from public.segment_preview('10000000-0000-0000-0000-0000000000c1', '{"rfv_label":"sem_compras"}')$$,
  $$values ('Fábio RFV'::text)$$,
  'e por quem está sem nota');
select is(private.valid_segment_filters('{"rfv_label":"vip"}'), false, 'rótulo desconhecido é recusado');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c4","role":"authenticated","aal":"aal2"}';
select is((select monetary_score from public.customer_rfv('20000000-0000-0000-0000-0000000000c1')),
  5::smallint, 'quem vê o financeiro recebe a nota de valor');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c3","role":"authenticated","aal":"aal1"}';
select is((select count(*)::integer from public.customer_scores), 0,
  'quem só vê o cadastro não lê a classificação');
select is((select count(*)::integer from public.customer_rfv('20000000-0000-0000-0000-0000000000c1')), 0,
  'nem pela função');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated","aal":"aal2"}';
select is((select count(*)::integer from public.customer_rfv('20000000-0000-0000-0000-0000000000c1')), 0,
  'outra gráfica não vê a classificação');

reset role;
select is((select count(*)::integer from public.customer_scores
            where customer_id = '20000000-0000-0000-0000-0000000000c1'), 1, 'a nota existe antes de anonimizar');
update public.customers set anonymized_at = now(), name = 'Cliente anonimizado'
 where id = '20000000-0000-0000-0000-0000000000c1';
select is((select count(*)::integer from public.customer_scores
            where customer_id = '20000000-0000-0000-0000-0000000000c1'), 0,
  'anonimizar apaga a classificação do cliente');

select * from finish();
rollback;
