-- Equipe: quem gerencia a equipe (sem ser admin) não altera quem tem mais poder que ele,
-- nem edita perfis com permissões que ele não tem.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'admin@eh.local'),
  ('00000000-0000-0000-0000-0000000000d2', 'gerente@eh.local'),
  ('00000000-0000-0000-0000-0000000000d3', 'fin@eh.local'),
  ('00000000-0000-0000-0000-0000000000d4', 'aten@eh.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000d1', 'admin.eh', 'Admin'),
  ('00000000-0000-0000-0000-0000000000d2', 'gerente.eh', 'Gerente'),
  ('00000000-0000-0000-0000-0000000000d3', 'fin.eh', 'Financeiro'),
  ('00000000-0000-0000-0000-0000000000d4', 'aten.eh', 'Atendimento');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000d1', 'grafica-eh', 'Gráfica EH');

-- Gerente: tudo do Atendimento mais equipe.gerenciar (sem financeiro).
insert into public.organization_roles (id, organization_id, name, description, permissions)
select '70000000-0000-0000-0000-0000000000d1', organization_id, 'Gerente', 'Teste',
       permissions || array['equipe.gerenciar']
from public.organization_roles
where organization_id = '10000000-0000-0000-0000-0000000000d1' and name = 'Atendimento';

insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
from public.organization_roles r
join (values ('00000000-0000-0000-0000-0000000000d1'::uuid, 'Administrador'),
             ('00000000-0000-0000-0000-0000000000d2'::uuid, 'Gerente'),
             ('00000000-0000-0000-0000-0000000000d3'::uuid, 'Financeiro'),
             ('00000000-0000-0000-0000-0000000000d4'::uuid, 'Atendimento')) as u (id, role)
  on u.role = r.name
where r.organization_id = '10000000-0000-0000-0000-0000000000d1';

-- Como o Gerente.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d2","role":"authenticated","aal":"aal2"}';
set local role authenticated;

select throws_ok(
  $$ update public.organization_members set active = false
     where organization_id = '10000000-0000-0000-0000-0000000000d1'
       and user_id = '00000000-0000-0000-0000-0000000000d1' $$,
  '42501', null, 'Gerente não desativa o Administrador');
select throws_ok(
  $$ update public.organization_members
     set role_id = '70000000-0000-0000-0000-0000000000d1'
     where organization_id = '10000000-0000-0000-0000-0000000000d1'
       and user_id = '00000000-0000-0000-0000-0000000000d1' $$,
  '42501', null, 'Gerente não rebaixa o Administrador');
select throws_ok(
  $$ update public.organization_members set active = false
     where organization_id = '10000000-0000-0000-0000-0000000000d1'
       and user_id = '00000000-0000-0000-0000-0000000000d3' $$,
  '42501', null, 'Gerente não desativa quem tem permissões que ele não tem (Financeiro)');
select lives_ok(
  $$ update public.organization_members set active = false
     where organization_id = '10000000-0000-0000-0000-0000000000d1'
       and user_id = '00000000-0000-0000-0000-0000000000d4' $$,
  'Gerente desativa quem tem permissões contidas nas suas (Atendimento)');
select throws_ok(
  $$ update public.organization_roles set permissions = '{pedidos.ver}'
     where organization_id = '10000000-0000-0000-0000-0000000000d1' and name = 'Financeiro' $$,
  '42501', null, 'Gerente não edita um perfil com permissões que ele não tem');
select throws_ok(
  $$ delete from public.organization_roles
     where organization_id = '10000000-0000-0000-0000-0000000000d1' and name = 'Financeiro' $$,
  '42501', null, 'Gerente não exclui um perfil com permissões que ele não tem');
reset role;

-- Como o Administrador.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select lives_ok(
  $$ update public.organization_members set active = false
     where organization_id = '10000000-0000-0000-0000-0000000000d1'
       and user_id = '00000000-0000-0000-0000-0000000000d3' $$,
  'Administrador desativa o Financeiro');
reset role;

select is(
  (select active from public.organization_members
   where organization_id = '10000000-0000-0000-0000-0000000000d1'
     and user_id = '00000000-0000-0000-0000-0000000000d1'),
  true, 'o Administrador continua ativo');

select * from finish();
rollback;
