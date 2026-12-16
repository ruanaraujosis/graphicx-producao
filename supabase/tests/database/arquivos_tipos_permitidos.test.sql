-- Bucket "arquivos" aceita só os tipos dos formatos da tela de Arquivos.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

select ok(
  (select 'application/pdf' = any (allowed_mime_types) from storage.buckets where id = 'arquivos'),
  'PDF aceito');
select ok(
  (select not ('text/html' = any (allowed_mime_types)) from storage.buckets where id = 'arquivos'),
  'HTML recusado');
select is(
  (select file_size_limit from storage.buckets where id = 'arquivos'),
  52428800::bigint, 'limite de 50 MB mantido');

select * from finish();
rollback;
