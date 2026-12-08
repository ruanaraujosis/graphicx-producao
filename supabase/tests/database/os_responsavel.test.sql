-- OS no estilo ERP: responsável por etapa, anexos no comentário e alterações da OS.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b7', 'admin@resp.local'),
  ('00000000-0000-0000-0000-0000000000b8', 'fora@resp.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000b7', 'rita.admin', 'Rita'),
  ('00000000-0000-0000-0000-0000000000b8', 'otto.fora', 'Otto');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000b7', 'grafica-resp', 'Gráfica Resp');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000b7', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000b7' and r.is_admin;

insert into public.orders (id, organization_id, customer_name, status, channel) values
  ('30000000-0000-0000-0000-0000000000b7', '10000000-0000-0000-0000-0000000000b7', 'Ana',
   'aprovado', 'balcao');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b7","role":"authenticated","aal":"aal2"}';
set local role authenticated;

select lives_ok(
  $$ select public.set_order_assignee('30000000-0000-0000-0000-0000000000b7',
                                      '00000000-0000-0000-0000-0000000000b7') $$,
  'quem gerencia a OS designa o responsável');
select is(
  (select count(*)::int from public.order_events
    where order_id = '30000000-0000-0000-0000-0000000000b7' and type = 'responsavel'),
  1, 'a designação vai para a linha do tempo');

select throws_ok(
  $$ select public.set_order_assignee('30000000-0000-0000-0000-0000000000b7',
                                      '00000000-0000-0000-0000-0000000000b8') $$,
  '23514', null, 'o responsável precisa ser da gráfica');

-- A troca de etapa no app passa por função própria; aqui direto, como superusuário.
reset role;
update public.orders set status = 'em_impressao' where id = '30000000-0000-0000-0000-0000000000b7';
set local role authenticated;
select is((select assignee_id from public.orders where id = '30000000-0000-0000-0000-0000000000b7'),
  '00000000-0000-0000-0000-0000000000b7'::uuid, 'o responsável continua ao mudar de etapa');

select throws_ok(
  $$ insert into public.order_events (organization_id, order_id, type, message, actor_id, attachment_path)
     values ('10000000-0000-0000-0000-0000000000b7', '30000000-0000-0000-0000-0000000000b7',
             'comentario', 'veja', '00000000-0000-0000-0000-0000000000b7', 'outra/pasta/arquivo.pdf') $$,
  '42501', null, 'anexo fora da pasta da OS é recusado');

select ok(
  (select count(*) from public.order_audit('30000000-0000-0000-0000-0000000000b7')) >= 2,
  'quem administra vê as alterações da OS');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000b8","role":"authenticated","aal":"aal2"}';
select throws_ok(
  $$ select * from public.order_audit('30000000-0000-0000-0000-0000000000b7') $$,
  '42501', null, 'quem não é da gráfica não vê as alterações');

reset role;
select * from finish();
rollback;
