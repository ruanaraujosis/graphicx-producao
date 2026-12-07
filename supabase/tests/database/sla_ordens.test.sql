-- SLA das ordens de serviço: conclusão (finished_at) e relatório de desempenho.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a7', 'admin@sla.local'),
  ('00000000-0000-0000-0000-0000000000a8', 'fora@sla.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000a7', 'sara.admin', 'Sara'),
  ('00000000-0000-0000-0000-0000000000a8', 'fabio.fora', 'Fábio');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000a7', 'grafica-sla', 'Gráfica SLA');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, '00000000-0000-0000-0000-0000000000a7', r.id
from public.organization_roles r
where r.organization_id = '10000000-0000-0000-0000-0000000000a7' and r.is_admin;

-- Uma OS no prazo (prazo daqui a 2 dias) e outra já vencida.
insert into public.orders (id, organization_id, customer_name, status, channel, created_by,
                           confirmed_at, due_date) values
  ('30000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-0000000000a7', 'Ana',
   'acabamento', 'balcao', '00000000-0000-0000-0000-0000000000a7', now() - interval '1 day',
   (now() at time zone 'America/Sao_Paulo')::date + 2),
  ('30000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-0000000000a7', 'Bia',
   'acabamento', 'balcao', '00000000-0000-0000-0000-0000000000a7', now() - interval '5 days',
   (now() at time zone 'America/Sao_Paulo')::date - 2);

select is((select finished_at from public.orders where id = '30000000-0000-0000-0000-0000000000a7'),
  null, 'OS em produção não está concluída');

update public.orders set status = 'expedicao'
where id in ('30000000-0000-0000-0000-0000000000a7', '30000000-0000-0000-0000-0000000000a8');
select isnt((select finished_at from public.orders where id = '30000000-0000-0000-0000-0000000000a7'),
  null, 'chegar em Expedição conclui a OS');

update public.orders set status = 'acabamento' where id = '30000000-0000-0000-0000-0000000000a7';
select is((select finished_at from public.orders where id = '30000000-0000-0000-0000-0000000000a7'),
  null, 'voltar de etapa desfaz a conclusão');
update public.orders set status = 'expedicao' where id = '30000000-0000-0000-0000-0000000000a7';

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a7","role":"authenticated","aal":"aal2"}';
set local role authenticated;

select is(
  ((select public.sla_report('10000000-0000-0000-0000-0000000000a7',
     (now() at time zone 'America/Sao_Paulo')::date - 1,
     (now() at time zone 'America/Sao_Paulo')::date) -> 'summary')
   - 'avg_lead_hours' - 'avg_delay_hours' - 'avg_sla_pct'),
  '{"finished": 2, "with_deadline": 2, "on_time": 1, "late": 1}'::jsonb,
  'relatório conta concluídas no prazo e com atraso');

select is(
  (select jsonb_array_length(public.sla_report('10000000-0000-0000-0000-0000000000a7',
     (now() at time zone 'America/Sao_Paulo')::date - 1,
     (now() at time zone 'America/Sao_Paulo')::date) -> 'late_orders')),
  1, 'lista a OS atrasada');

select throws_ok(
  $$ select public.sla_report('10000000-0000-0000-0000-0000000000a7', '2026-12-10', '2026-12-01') $$,
  '22023', null, 'período invertido é recusado');

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000a8","role":"authenticated","aal":"aal2"}';
select throws_ok(
  $$ select public.sla_report('10000000-0000-0000-0000-0000000000a7', '2026-12-01', '2026-12-10') $$,
  '42501', null, 'quem não é da gráfica não vê o relatório');

reset role;
select * from finish();
rollback;
