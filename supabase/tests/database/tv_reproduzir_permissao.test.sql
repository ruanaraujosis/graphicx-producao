-- "Reproduzir na TV": só quem configura a gráfica ou gerencia a produção.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'admin@tvcast.local'),
  ('00000000-0000-0000-0000-0000000000e2', 'vendas@tvcast.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000e1', 'ana.tvcast', 'Ana'),
  ('00000000-0000-0000-0000-0000000000e2', 'beto.tvcast', 'Beto');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000e1', 'grafica-tvcast', 'Gráfica TV Cast');
insert into public.organization_roles (id, organization_id, name, permissions) values
  ('90000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1', 'Só pedidos',
   array['pedidos.gerenciar']);
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000e1', r.id
  from public.organization_roles r
 where r.organization_id = '10000000-0000-0000-0000-0000000000e1' and r.is_admin;
insert into public.organization_members (organization_id, user_id, role_id) values
  ('10000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000e2',
   '90000000-0000-0000-0000-0000000000e1');
insert into public.tv_devices (id, organization_id, name)
values ('80000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1', 'TV balcão');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select throws_ok(
  $$ select public.tv_cast('80000000-0000-0000-0000-0000000000e1', 'board') $$,
  '42501', null, 'quem só gerencia pedidos não troca a tela da TV');
reset role;

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select lives_ok(
  $$ select public.tv_cast('80000000-0000-0000-0000-0000000000e1', 'board') $$,
  'quem configura a gráfica reproduz na TV');
reset role;
select is(
  (select cast_screen from public.tv_devices where id = '80000000-0000-0000-0000-0000000000e1'),
  'board', 'TV fixada na tela escolhida');

select * from finish();
rollback;
