-- Artes em tempo real: tabelas no Realtime e estado do link só pela chave do servidor.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

select ok(
  (select count(*) = 3 from pg_publication_tables
   where pubname = 'supabase_realtime' and schemaname = 'public'
     and tablename in ('art_files', 'art_versions', 'art_reviews')),
  'tabelas de arte publicadas no Realtime');

select ok(not has_function_privilege('anon', 'public.art_link_state(text)', 'execute'),
  'visitante não chama o estado do link direto');
select ok(not has_function_privilege('authenticated', 'public.art_link_state(text)', 'execute'),
  'usuário logado também não');
select ok(has_function_privilege('service_role', 'public.art_link_state(text)', 'execute'),
  'o servidor chama');
select is(public.art_link_state('token-que-nao-existe'), null, 'link inexistente não devolve nada');

select * from finish();
rollback;
