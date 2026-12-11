-- Correções de permissão do banco achadas na auditoria de 2026-12-11.

-- 1. Venda rápida antiga: substituída pela tela de venda (create_sale), mas a função
--    continuava executável por qualquer usuário logado, sem limite de desconto e sem a
--    liberação do gerente. Nada no app a chama mais.
drop function if exists public.quick_sale(uuid, jsonb, jsonb, boolean);

-- 2. Auditoria: o SuperAdmin não lê dados operacionais das gráficas. Ele vê só o que é
--    da plataforma (cadastro de gráficas, membros, perfis e ações sem gráfica).
drop policy if exists "Admin vê a auditoria da gráfica; plataforma vê tudo" on public.audit_log;
create policy "Admin vê a auditoria da gráfica; plataforma vê a da plataforma"
  on public.audit_log for select to authenticated
  using (
    (select private.is_org_admin(organization_id))
    or (
      (select private.is_platform_admin())
      and (
        organization_id is null
        or table_name in ('organizations', 'organization_members', 'organization_roles', 'platform_admins')
      )
    )
  );

-- 3. Link de arte: cada visita grava last_access_at; a auditoria registrava cada uma
--    (com o token). Agora só criação, revogação, mudança de prazo e exclusão.
drop trigger if exists art_links_audit on public.art_links;
create trigger art_links_audit
  after insert or delete or update of revoked_at, expires_at, token
  on public.art_links
  for each row execute function private.audit_row_change();

-- 4. Endereço de webhook: a tela já recusava endereços locais, mas o banco aceitava
--    qualquer https gravado direto pela API do Supabase. Mesma regra de parseWebhookUrl
--    (src/lib/api/rules.ts), sobre o endereço normalizado que o app grava: só nomes de
--    domínio com terminação alfabética (nenhum IP, em nenhuma notação), sem \, % ou
--    usuário no trecho do host, e sem endereços locais ou DNS curinga. A resolução do
--    DNS é conferida na entrega.
create or replace function private.webhook_url_ok(p_url text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    char_length(p_url) <= 500
      and p_url !~ '\s'
      and p_url ~ '^https://[a-z0-9.-]+(:[0-9]{1,5})?(/|$)'
      and substring(p_url from '^https://([a-z0-9.-]+)')
        ~ '^([a-z0-9-]+\.)+([a-z]{2,63}|xn--[a-z0-9-]+)$'
      and substring(p_url from '^https://([a-z0-9.-]+)')
        !~ '(^|\.)(localhost|local|internal|nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|traefik\.me|1u\.ms)$',
    false
  );
$$;

revoke all on function private.webhook_url_ok(text) from public, anon;
grant execute on function private.webhook_url_ok(text) to authenticated, service_role;

alter table public.webhook_endpoints
  drop constraint if exists webhook_endpoints_url_check;
alter table public.webhook_endpoints
  add constraint webhook_endpoints_url_check check (private.webhook_url_ok(url));

-- 5. Baixa pela ficha técnica: lançamento de estoque avulso é do estoque. Antes,
--    quem só gerenciava pedidos baixava qualquer insumo sem pedido de referência.
--    (A baixa dos pedidos continua automática pelo fluxo do pedido.)
create or replace function public.consume_bom(p_variant uuid, p_quantity numeric, p_reference text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_count integer := 0;
  v_item record;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantidade inválida.' using errcode = '22023';
  end if;

  select organization_id into v_org from public.product_variants where id = p_variant;
  if v_org is null then
    raise exception 'Variação não encontrada.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_org, 'estoque.gerenciar') then
    raise exception 'Sem permissão para dar baixa no estoque.' using errcode = '42501';
  end if;

  for v_item in
    select material_id, quantity, waste_pct from public.bom_items where variant_id = p_variant
  loop
    insert into public.stock_movements (organization_id, material_id, type, quantity, reason, reference, created_by)
    values (
      v_org,
      v_item.material_id,
      'consumo',
      round(p_quantity * v_item.quantity * (1 + v_item.waste_pct / 100), 3),
      'Baixa pela ficha técnica',
      p_reference,
      (select auth.uid())
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.consume_bom(uuid, numeric, text) from public, anon;
grant execute on function public.consume_bom(uuid, numeric, text) to authenticated;
