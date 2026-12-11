-- Auditoria do link da proposta: visitas não geram linhas; revogação gera.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'aten@audlink.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000f1', 'aten.audlink', 'Atendimento');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000f1', 'grafica-audlink', 'Gráfica Auditoria Link');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000f1', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000f1' and r.name = 'Atendimento';

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000f1","role":"authenticated","aal":"aal1"}';
set local role authenticated;

insert into public.orders (id, organization_id, status, customer_name)
values ('20000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1',
        'orcamento', 'Cliente Auditoria');
insert into public.order_items (organization_id, order_id, description, quantity, unit_price)
values ('10000000-0000-0000-0000-0000000000f1', '20000000-0000-0000-0000-0000000000f1',
        'Adesivo', 1, 30);

create temp table envio on commit drop as
select public.send_quote('20000000-0000-0000-0000-0000000000f1') as r;

reset role;

create temp table antes on commit drop as
select count(*) as n from public.audit_log where table_name = 'quote_links';

-- Três visitas do cliente ao link (cada uma grava last_access_at).
do $$
begin
  for i in 1..3 loop
    perform public.quote_link_view((select r ->> 'token' from envio));
  end loop;
end;
$$;

select isnt(
  (select last_access_at from public.quote_links where token = (select r ->> 'token' from envio)),
  null, 'a visita registra o último acesso no link');

select is(
  (select count(*) from public.audit_log where table_name = 'quote_links'),
  (select n from antes), 'visitas ao link não geram linhas de auditoria');

-- Reenviar revoga o link anterior: isso continua auditado.
set local role authenticated;
create temp table envio2 on commit drop as
select public.send_quote('20000000-0000-0000-0000-0000000000f1') as r;
reset role;

select cmp_ok(
  (select count(*) from public.audit_log where table_name = 'quote_links'),
  '>', (select n from antes), 'criar e revogar link continua auditado');

select * from finish();
rollback;
