-- Orçamentos: validade padrão, envio da proposta, link do cliente, aceite e ajuste.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'aten@orc.local'),
  ('00000000-0000-0000-0000-0000000000e2', 'design@orc.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000e1', 'aten.orc', 'Atendimento'),
  ('00000000-0000-0000-0000-0000000000e2', 'design.orc', 'Designer');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000e1', 'grafica-orc', 'Gráfica Orçamento');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000e1', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000e1' and r.name = 'Atendimento';
-- Designer vê pedidos, mas não gerencia.
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000e2', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000e1' and r.name = 'Designer';

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated","aal":"aal1"}';
set local role authenticated;

insert into public.orders (id, organization_id, status, customer_name)
values ('20000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1',
        'orcamento', 'Cliente Orçamento');

select is(
  (select quote_valid_until from public.orders where id = '20000000-0000-0000-0000-0000000000e1'),
  (now() at time zone 'America/Sao_Paulo')::date + 15,
  'orçamento novo nasce com 15 dias de validade');

select throws_ok(
  $$ select public.send_quote('20000000-0000-0000-0000-0000000000e1') $$,
  '22023', null, 'proposta sem itens não é enviada');

insert into public.order_items (organization_id, order_id, description, quantity, unit_price)
values ('10000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e1',
        'Banner 1x1', 2, 50);

select throws_ok(
  $$ insert into public.quote_versions (organization_id, order_id, version, snapshot, total, valid_until, fingerprint)
     values ('10000000-0000-0000-0000-0000000000e1', '20000000-0000-0000-0000-0000000000e1', 9, '{}', 0, current_date, 'x') $$,
  '42501', null, 'a equipe não grava versão direto');

-- A função roda num comando à parte: um select não enxerga o que a própria função grava.
create temp table envio1 on commit drop as
select public.send_quote('20000000-0000-0000-0000-0000000000e1') as r;

select is((select (r ->> 'version')::int from envio1), 1, 'primeira proposta é a versão 1');
select is(
  (select (snapshot ->> 'total')::numeric from public.quote_versions
    where order_id = '20000000-0000-0000-0000-0000000000e1' and version = 1),
  100.00::numeric, 'a versão guarda o total');
select ok(
  (select quote_sent_at is not null from public.orders where id = '20000000-0000-0000-0000-0000000000e1'),
  'o pedido registra o envio');

select ok(not has_function_privilege('authenticated', 'public.respond_quote(text, text, text, text, inet, text)', 'execute'),
  'usuário logado não responde pelo cliente');
select ok(not has_function_privilege('anon', 'public.quote_link_view(text)', 'execute'),
  'visitante não lê o link direto');

-- Designer: lê, mas não envia.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated","aal":"aal1"}';
select throws_ok(
  $$ select public.send_quote('20000000-0000-0000-0000-0000000000e1') $$,
  '42501', null, 'sem pedidos.gerenciar não envia proposta');
select is((select count(*)::int from public.quote_links), 0, 'quem só vê pedidos não lê o token do link');

-- Servidor (chave secreta).
reset role;
select is(public.quote_link_view((select r ->> 'token' from envio1)) ->> 'state', 'aberta',
  'link recém-enviado está aberto');
select is(public.quote_link_view('token-que-nao-existe-aaaaaaaaaaaaaaaa'), null, 'link inexistente não devolve nada');

update public.order_items set unit_price = 60 where order_id = '20000000-0000-0000-0000-0000000000e1';
select is(public.quote_link_view((select r ->> 'token' from envio1)) ->> 'state', 'revisando',
  'editar o orçamento trava o link');
select throws_ok(
  format($$ select public.respond_quote(%L, 'aceita', null, 'Maria', null, null) $$, (select r ->> 'token' from envio1)),
  '23514', null, 'link em revisão não aceita');

-- Reenvio: versão 2; o link antigo fica substituído.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated","aal":"aal1"}';
create temp table envio2 on commit drop as
select public.send_quote('20000000-0000-0000-0000-0000000000e1') as r;
select is(public.quote_link_view((select r ->> 'token' from envio1)) ->> 'state', 'substituida',
  'link antigo fica substituído');

select throws_ok(
  format($$ select public.respond_quote(%L, 'ajuste', '  ', 'Maria', null, null) $$, (select r ->> 'token' from envio2)),
  '22023', null, 'pedir ajuste exige comentário');

select is(
  public.respond_quote((select r ->> 'token' from envio2), 'ajuste', 'Trocar a cor do fundo', 'Maria', '10.0.0.1', 'teste'),
  'aberta', 'pedir ajuste mantém a proposta aberta');

select is(
  public.respond_quote((select r ->> 'token' from envio2), 'aceita', null, 'Maria', '10.0.0.1', 'teste'),
  'aceita', 'cliente aceita a proposta');
select is((select status::text from public.orders where id = '20000000-0000-0000-0000-0000000000e1'),
  'aguardando_arte', 'aceite leva o pedido que precisa de arte para Aguardando arte');
select is(
  (select array_agg(type::text order by id) from public.order_events
    where order_id = '20000000-0000-0000-0000-0000000000e1'
      and type in ('proposta_enviada', 'proposta_aceita', 'proposta_ajuste')),
  array['proposta_enviada', 'proposta_enviada', 'proposta_ajuste', 'proposta_aceita'],
  'histórico registra envios e respostas');

select * from finish();
rollback;
