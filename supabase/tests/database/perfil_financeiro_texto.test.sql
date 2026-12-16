-- Perfil Financeiro padrão: descrição sem sugerir emissão de nota pelo sistema.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(2);

insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000d1', 'grafica-texto-fin', 'Gráfica Texto');

select is(
  (select description from public.organization_roles
    where organization_id = '10000000-0000-0000-0000-0000000000d1' and name = 'Financeiro'),
  'Contas a receber e a pagar, notas emitidas fora do sistema e relatórios.',
  'gráfica nova recebe o texto novo do perfil Financeiro');
select is(
  (select count(*) from public.organization_roles
    where organization_id = '10000000-0000-0000-0000-0000000000d1' and description ~* 'NF-e'),
  0::bigint, 'nenhum perfil padrão fala em NF-e');

select * from finish();
rollback;
