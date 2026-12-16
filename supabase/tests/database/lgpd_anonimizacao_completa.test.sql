-- LGPD: a anonimização cobre propostas, observações dos pedidos, contas avulsas e arquivos.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'admin@lgpd2.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000c1', 'ana.lgpd2', 'Ana');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000c1', 'grafica-lgpd-c', 'Gráfica LGPD C');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000c1', r.id
  from public.organization_roles r
 where r.organization_id = '10000000-0000-0000-0000-0000000000c1' and r.is_admin;

insert into public.customers (id, organization_id, name, whatsapp) values
  ('20000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
   'Joana Titular', '62988887777');
insert into public.orders (id, organization_id, customer_id, customer_name, status, notes, internal_notes) values
  ('30000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
   '20000000-0000-0000-0000-0000000000c1', 'Joana Titular', 'orcamento',
   'Entregar para Joana Titular', 'Joana Titular paga no Pix');

insert into public.quote_versions (id, organization_id, order_id, version, snapshot, total, valid_until, fingerprint) values
  ('40000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
   '30000000-0000-0000-0000-0000000000c1', 1,
   jsonb_build_object('cliente', 'Joana Titular', 'itens', '[]'::jsonb, 'total', 10),
   10, current_date + 10, 'x');
insert into public.quote_responses (organization_id, order_id, version_id, decision, responder_name, ip, user_agent, comment) values
  ('10000000-0000-0000-0000-0000000000c1', '30000000-0000-0000-0000-0000000000c1',
   '40000000-0000-0000-0000-0000000000c1', 'aceita', 'Joana Titular', '203.0.113.9', 'Navegador da Joana',
   'Me liga no 62988887777');

-- Outra gráfica com uma cliente de mesmo nome: nada dela pode mudar.
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000c2', 'grafica-lgpd-c2', 'Gráfica LGPD C2');
insert into public.receivables (id, organization_id, description, customer_name, gross, due_date) values
  ('50000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-0000000000c2',
   'Serviço avulso Joana Titular', 'Joana Titular', 40, current_date);

insert into public.receivables (id, organization_id, description, customer_name, gross, due_date, notes) values
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
   'Serviço avulso Joana Titular', 'Joana Titular', 50, current_date, 'Combinado com joana titular'),
  ('50000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c1',
   'Serviço avulso de outra pessoa', 'Pedro Outro', 30, current_date, null);
insert into public.payables (id, organization_id, description, amount, due_date, notes) values
  ('60000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
   'Estorno Joana Titular', 20, current_date, null),
  ('60000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c1',
   'Aluguel', 900, current_date, null);

insert into public.file_assets (id, organization_id, name, storage_path, size_bytes, customer_id, order_id) values
  ('70000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
   'documento-joana.pdf', '10000000-0000-0000-0000-0000000000c1/a-documento-joana.pdf', 100,
   '20000000-0000-0000-0000-0000000000c1', null),
  ('70000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c1',
   'arte-final.pdf', '10000000-0000-0000-0000-0000000000c1/b-arte-final.pdf', 100,
   '20000000-0000-0000-0000-0000000000c1', '30000000-0000-0000-0000-0000000000c1');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is(
  public.anonymize_customer('20000000-0000-0000-0000-0000000000c1'),
  array['10000000-0000-0000-0000-0000000000c1/a-documento-joana.pdf']::text[],
  'devolve os caminhos dos arquivos removidos para limpar o Storage');
reset role;

select is(
  (select row(customer_name, notes, internal_notes)::text
     from public.orders where id = '30000000-0000-0000-0000-0000000000c1'),
  row('Cliente anonimizado', null::text, null::text)::text,
  'pedido sem nome e sem observações');
select is(
  (select snapshot ->> 'cliente' from public.quote_versions
    where id = '40000000-0000-0000-0000-0000000000c1'),
  'Cliente anonimizado', 'versão da proposta sem o nome do cliente');
select is(
  (select row(responder_name, ip, user_agent, comment)::text from public.quote_responses
    where version_id = '40000000-0000-0000-0000-0000000000c1'),
  row('Cliente anonimizado', null::inet, null::text, null::text)::text,
  'resposta da proposta sem nome, IP, navegador e comentário');
select is(
  (select row(customer_name, description, notes)::text from public.receivables
    where id = '50000000-0000-0000-0000-0000000000c1'),
  row('Cliente anonimizado', 'Serviço avulso Cliente anonimizado', 'Combinado com Cliente anonimizado')::text,
  'conta a receber avulsa sem o nome do cliente');
select is(
  (select customer_name from public.receivables where id = '50000000-0000-0000-0000-0000000000c2'),
  'Pedro Outro', 'conta de outra pessoa não muda');
select is(
  (select row(customer_name, description)::text from public.receivables
    where id = '50000000-0000-0000-0000-0000000000c3'),
  row('Joana Titular', 'Serviço avulso Joana Titular')::text,
  'cliente de mesmo nome em outra gráfica não muda');
select is(
  (select description from public.payables where id = '60000000-0000-0000-0000-0000000000c1'),
  'Estorno Cliente anonimizado', 'conta a pagar sem o nome do cliente');
select is(
  (select description from public.payables where id = '60000000-0000-0000-0000-0000000000c2'),
  'Aluguel', 'outras contas a pagar não mudam');
select is(
  (select count(*) from public.file_assets where id = '70000000-0000-0000-0000-0000000000c1'),
  0::bigint, 'arquivo só do cliente removido');
select is(
  (select customer_id from public.file_assets where id = '70000000-0000-0000-0000-0000000000c2'),
  null::uuid, 'arquivo do pedido fica, sem o vínculo com o cliente');
select is(
  (select count(*) from public.audit_log
    where organization_id = '10000000-0000-0000-0000-0000000000c1'
      and (coalesce(old_data::text, '') || coalesce(new_data::text, '')) ~* 'Joana|62988887777|203\.0\.113\.9'),
  0::bigint, 'auditoria sem dados pessoais do cliente');
select cmp_ok(
  (select count(*) from public.audit_log
    where organization_id = '10000000-0000-0000-0000-0000000000c1' and table_name = 'quote_responses'),
  '>=', 2::bigint, 'trilha da proposta preservada (sem os dados pessoais)');

select * from finish();
rollback;
