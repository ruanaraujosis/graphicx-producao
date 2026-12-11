-- Correções de permissão da auditoria de 2026-12: venda rápida removida, SuperAdmin fora
-- da auditoria das gráficas, visitas ao link de arte sem auditoria, endereço de webhook
-- checado no banco e baixa pela ficha só com estoque.gerenciar.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'aten@bp.local'),
  ('00000000-0000-0000-0000-0000000000e2', 'prod@bp.local'),
  ('00000000-0000-0000-0000-0000000000e3', 'super@bp.local'),
  ('00000000-0000-0000-0000-0000000000e4', 'admin@bp.local');
insert into public.profiles (id, username, full_name) values
  ('00000000-0000-0000-0000-0000000000e1', 'aten.bp', 'Atendimento'),
  ('00000000-0000-0000-0000-0000000000e2', 'prod.bp', 'Produção'),
  ('00000000-0000-0000-0000-0000000000e3', 'super.bp', 'Super'),
  ('00000000-0000-0000-0000-0000000000e4', 'admin.bp', 'Admin');
insert into public.organizations (id, slug, name) values
  ('10000000-0000-0000-0000-0000000000e1', 'grafica-bp', 'Gráfica BP');
insert into public.organization_members (organization_id, user_id, role_id)
select r.organization_id, u.id, r.id
from public.organization_roles r
join (values ('00000000-0000-0000-0000-0000000000e1'::uuid, 'Atendimento'),
             ('00000000-0000-0000-0000-0000000000e2'::uuid, 'Produção'),
             ('00000000-0000-0000-0000-0000000000e4'::uuid, 'Administrador')) as u (id, role)
  on u.role = r.name
where r.organization_id = '10000000-0000-0000-0000-0000000000e1';
insert into public.platform_admins (user_id) values ('00000000-0000-0000-0000-0000000000e3');

-- 1. Venda rápida antiga não existe mais.
select hasnt_function('public', 'quick_sale', 'a venda rápida antiga foi removida');

-- Dados da gráfica: um pedido e um link de arte.
insert into public.orders (id, organization_id, status, customer_name)
values ('20000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1',
        'orcamento', 'Cliente BP');
insert into public.art_links (id, organization_id, order_id)
values ('30000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1',
        '20000000-0000-0000-0000-0000000000e1');

-- 2. Auditoria: o SuperAdmin não lê os dados operacionais da gráfica.
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e3","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select is(
  (select count(*)::int from public.audit_log
   where organization_id = '10000000-0000-0000-0000-0000000000e1' and table_name = 'orders'),
  0, 'SuperAdmin não lê a auditoria de pedidos da gráfica');
select ok(
  (select count(*) from public.audit_log
   where organization_id = '10000000-0000-0000-0000-0000000000e1' and table_name = 'organizations') > 0,
  'SuperAdmin continua lendo a auditoria do cadastro da gráfica');
reset role;

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e4","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select ok(
  (select count(*) from public.audit_log
   where organization_id = '10000000-0000-0000-0000-0000000000e1' and table_name = 'orders') > 0,
  'o admin da gráfica continua lendo a auditoria dos pedidos');
reset role;

-- 3. Visitas ao link de arte não geram auditoria; revogar gera.
create temp table antes on commit drop as
select count(*) as n from public.audit_log where table_name = 'art_links';
do $$
declare
  v_token text := (select token from public.art_links where id = '30000000-0000-0000-0000-0000000000e1');
begin
  for i in 1..3 loop
    perform public.resolve_art_link(v_token);
  end loop;
end;
$$;
select is(
  (select count(*) from public.audit_log where table_name = 'art_links'),
  (select n from antes), 'visitas ao link de arte não geram linhas de auditoria');
update public.art_links set revoked_at = now() where id = '30000000-0000-0000-0000-0000000000e1';
select is(
  (select count(*) from public.audit_log where table_name = 'art_links'),
  (select n from antes) + 1, 'revogar o link continua auditado');

-- 4. Endereço de webhook: gravado pelo admin (papel authenticated, como pelo PostgREST).
set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e4","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select throws_ok(
  $$ insert into public.webhook_endpoints (organization_id, url, events)
     values ('10000000-0000-0000-0000-0000000000e1', 'https://localhost./x', '{pedido.criado}') $$,
  '23514', null, 'webhook para localhost é recusado');
select throws_ok(
  $$ insert into public.webhook_endpoints (organization_id, url, events)
     values ('10000000-0000-0000-0000-0000000000e1', 'https://127.0.0.1.nip.io/x', '{pedido.criado}') $$,
  '23514', null, 'webhook para nip.io é recusado');
select throws_ok(
  $$ insert into public.webhook_endpoints (organization_id, url, events)
     values ('10000000-0000-0000-0000-0000000000e1', 'https://0x7f.1/x', '{pedido.criado}') $$,
  '23514', null, 'webhook para IP em hexadecimal é recusado');
select throws_ok(
  $$ insert into public.webhook_endpoints (organization_id, url, events)
     values ('10000000-0000-0000-0000-0000000000e1', 'https://127.0.0.1\.x.com/', '{pedido.criado}') $$,
  '23514', null, 'webhook com barra invertida no host é recusado');
select lives_ok(
  $$ insert into public.webhook_endpoints (organization_id, url, events)
     values ('10000000-0000-0000-0000-0000000000e1', 'https://exemplo.com.br/gancho?e=a@b', '{pedido.criado}') $$,
  'webhook para endereço público é aceito');
reset role;

-- 5. Baixa pela ficha técnica: quem só gerencia pedidos não baixa estoque.
insert into public.products (id, organization_id, name)
values ('40000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1', 'Cartão BP');
insert into public.product_variants (id, organization_id, product_id, sku, name)
values ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1',
        '40000000-0000-0000-0000-0000000000e1', 'BP-1', 'Padrão');
insert into public.materials (id, organization_id, name, unit)
values ('60000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000e1', 'Papel BP', 'folha');
insert into public.bom_items (organization_id, variant_id, material_id, quantity)
values ('10000000-0000-0000-0000-0000000000e1', '50000000-0000-0000-0000-0000000000e1',
        '60000000-0000-0000-0000-0000000000e1', 1);

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e1","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select throws_ok(
  $$ select public.consume_bom('50000000-0000-0000-0000-0000000000e1', 1) $$,
  '42501', null, 'Atendimento (pedidos.gerenciar) não dá baixa pela ficha');
reset role;

set local "request.jwt.claims" to
  '{"sub":"00000000-0000-0000-0000-0000000000e2","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select is(
  public.consume_bom('50000000-0000-0000-0000-0000000000e1', 2), 1,
  'Produção (estoque.gerenciar) dá baixa pela ficha');
reset role;

select * from finish();
rollback;
