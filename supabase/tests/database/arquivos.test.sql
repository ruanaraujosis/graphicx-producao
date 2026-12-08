-- Arquivos da gráfica: pastas, metadados, vínculos e permissões.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'admin@arq.local'),
  ('00000000-0000-0000-0000-0000000000c2', 'fin@arq.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000c1', 'ana.arq', 'Ana'),
  ('00000000-0000-0000-0000-0000000000c2', 'fabio.arq', 'Fábio');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000c1', 'grafica-arq', 'Gráfica Arq'),
  ('10000000-0000-0000-0000-0000000000c2', 'grafica-outra', 'Gráfica Outra');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000c1', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000c1' and r.is_admin;
-- O perfil Financeiro não tem arquivos.
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000c2', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000c1' and r.name = 'Financeiro';

insert into public.customers (id, organization_id, name) values
  ('20000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c2', 'Cliente de outra');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated","aal":"aal2"}';
set local role authenticated;

select lives_ok(
  $$ insert into public.file_folders (id, organization_id, name)
     values ('40000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'Logos') $$,
  'quem gerencia arquivos cria pasta');

select lives_ok(
  $$ insert into public.file_assets (id, organization_id, folder_id, name, storage_path, mime_type, size_bytes, tags)
     values ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
             '40000000-0000-0000-0000-0000000000c1', 'logo.pdf',
             '10000000-0000-0000-0000-0000000000c1/abc-logo.pdf', 'application/pdf', 1000, '{logo}') $$,
  'quem gerencia arquivos registra um arquivo');

select throws_ok(
  $$ insert into public.file_assets (organization_id, name, storage_path, size_bytes)
     values ('10000000-0000-0000-0000-0000000000c1', 'x.pdf',
             '10000000-0000-0000-0000-0000000000c2/x.pdf', 10) $$,
  '23514', null, 'o arquivo precisa estar na pasta da própria gráfica');

select throws_ok(
  $$ insert into public.file_assets (organization_id, name, storage_path, size_bytes, customer_id)
     values ('10000000-0000-0000-0000-0000000000c1', 'y.pdf',
             '10000000-0000-0000-0000-0000000000c1/y.pdf', 10, '20000000-0000-0000-0000-0000000000c2') $$,
  '23514', null, 'não vincula cliente de outra gráfica');

select throws_ok(
  $$ insert into public.file_assets (organization_id, name, storage_path, size_bytes)
     values ('10000000-0000-0000-0000-0000000000c1', 'grande.zip',
             '10000000-0000-0000-0000-0000000000c1/grande.zip', 52428801) $$,
  '23514', null, 'arquivo acima de 50 MB é recusado');

select is((select total_bytes from public.file_storage_usage('10000000-0000-0000-0000-0000000000c1')),
  1000::bigint, 'mostra o espaço usado');

select throws_ok($$ select * from public.platform_file_usage() $$,
  '42501', null, 'só o SuperAdmin vê o uso por gráfica');

delete from public.file_folders where id = '40000000-0000-0000-0000-0000000000c1';
select is((select folder_id from public.file_assets where id = '50000000-0000-0000-0000-0000000000c1'),
  null, 'apagar a pasta mantém o arquivo, sem pasta');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000c2","role":"authenticated","aal":"aal2"}';
select is((select count(*)::int from public.file_assets), 0, 'sem a permissão, não vê os arquivos');
select throws_ok(
  $$ insert into public.file_folders (organization_id, name)
     values ('10000000-0000-0000-0000-0000000000c1', 'Minha') $$,
  '42501', null, 'sem a permissão, não cria pasta');

reset role;
select * from finish();
rollback;
