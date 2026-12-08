-- =============================================================================
-- Arquivos da gráfica (Fase 10.1 de docs/fases/fases-8-a-11-evolucao.md)
--   Decisões do usuário em 2026-12-08: pastas livres + etiquetas, até 50 MB por
--   arquivo, uso de espaço visível sem bloquear e vínculo opcional com cliente,
--   pedido ou produto (com bloco "Arquivos" em cada um).
--   O backup por gráfica guarda só os metadados (file_assets), como nas artes.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Permissão nova: arquivos.ver / arquivos.gerenciar
-- -----------------------------------------------------------------------------
create or replace function private.valid_permissions()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'pedidos.ver', 'pedidos.gerenciar', 'pedidos.alterar_preco', 'pedidos.cancelar',
    'vendas.ver', 'vendas.gerenciar', 'vendas.autorizar',
    'artes.ver', 'artes.gerenciar',
    'pcp.ver', 'pcp.gerenciar',
    'estoque.ver', 'estoque.gerenciar',
    'expedicao.ver', 'expedicao.gerenciar',
    'cadastros.ver', 'cadastros.gerenciar',
    'lgpd.gerenciar',
    'financeiro.ver', 'financeiro.gerenciar',
    'nfe.ver', 'nfe.gerenciar',
    'marketing.ver', 'marketing.gerenciar',
    'relatorios.ver',
    'arquivos.ver', 'arquivos.gerenciar',
    'equipe.ver', 'equipe.gerenciar',
    'configuracoes.ver', 'configuracoes.gerenciar'
  ]::text[]
$$;

-- Quem já envia artes, atende pedidos ou cuida de cadastros passa a gerenciar arquivos;
-- produção e expedição só consultam. O Administrador já tem tudo.
update public.organization_roles
   set permissions = array_append(permissions, 'arquivos.gerenciar')
 where not is_admin
   and permissions && array['artes.gerenciar', 'pedidos.gerenciar', 'cadastros.gerenciar']
   and not ('arquivos.gerenciar' = any (permissions));

update public.organization_roles
   set permissions = array_append(permissions, 'arquivos.ver')
 where not is_admin
   and permissions && array['pcp.gerenciar', 'expedicao.gerenciar']
   and not (permissions && array['arquivos.ver', 'arquivos.gerenciar']);

create or replace function private.seed_default_roles(org uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_roles (organization_id, name, description, permissions, is_admin, require_mfa)
  values
    (org, 'Administrador', 'Acesso total à gráfica, equipe, perfis e configurações.',
      private.valid_permissions(), true, true),
    (org, 'Atendimento', 'Pedidos, vendas, clientes, orçamentos e artes.',
      array['pedidos.gerenciar', 'vendas.gerenciar', 'artes.gerenciar', 'cadastros.gerenciar',
            'arquivos.gerenciar', 'pcp.ver', 'estoque.ver', 'expedicao.ver'],
      false, false),
    (org, 'Designer', 'Fila de artes, upload de provas e histórico de versões.',
      array['artes.gerenciar', 'arquivos.gerenciar', 'pedidos.ver', 'pcp.ver'], false, false),
    (org, 'Produção', 'Painel PCP, apontamento de etapas e consumo de insumos.',
      array['pcp.gerenciar', 'estoque.gerenciar', 'arquivos.ver', 'pedidos.ver'], false, false),
    (org, 'Expedição', 'Separação, etiquetas, despacho e rastreio.',
      array['expedicao.gerenciar', 'arquivos.ver', 'pedidos.ver', 'pcp.ver'], false, false),
    (org, 'Financeiro', 'Contas a receber e a pagar, NF-e e relatórios.',
      array['financeiro.gerenciar', 'nfe.gerenciar', 'relatorios.ver', 'pedidos.ver'], false, true)
  on conflict do nothing;
end;
$$;

revoke all on function private.seed_default_roles(uuid) from public;

-- -----------------------------------------------------------------------------
-- Pastas (livres, um nível)
-- -----------------------------------------------------------------------------
create table public.file_folders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.file_folders is 'Pastas criadas pela gráfica para organizar os arquivos.';

create unique index file_folders_name_idx on public.file_folders (organization_id, lower(btrim(name)));

create trigger file_folders_set_updated_at before update on public.file_folders
  for each row execute function private.set_updated_at();
create trigger file_folders_audit after insert or update or delete on public.file_folders
  for each row execute function private.audit_row_change();

alter table public.file_folders enable row level security;
create policy "Ler pastas de arquivos" on public.file_folders for select to authenticated
  using ((select private.has_permission(organization_id, 'arquivos.ver')));
create policy "Criar pastas de arquivos" on public.file_folders for insert to authenticated
  with check ((select private.has_permission(organization_id, 'arquivos.gerenciar')));
create policy "Renomear pastas de arquivos" on public.file_folders for update to authenticated
  using ((select private.has_permission(organization_id, 'arquivos.gerenciar')))
  with check ((select private.has_permission(organization_id, 'arquivos.gerenciar')));
create policy "Apagar pastas de arquivos" on public.file_folders for delete to authenticated
  using ((select private.has_permission(organization_id, 'arquivos.gerenciar')));

revoke all on public.file_folders from anon;

-- -----------------------------------------------------------------------------
-- Arquivos (metadados; o conteúdo fica no bucket privado "arquivos")
-- -----------------------------------------------------------------------------
create table public.file_assets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- Apagar a pasta não apaga os arquivos: eles voltam para "Sem pasta".
  folder_id uuid references public.file_folders (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  -- <organization_id>/<aleatório>-<nome seguro> no bucket "arquivos"
  storage_path text not null unique check (char_length(storage_path) <= 300),
  mime_type text check (mime_type is null or char_length(mime_type) <= 120),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  tags text[] not null default '{}'
    check (cardinality(tags) <= 10 and array_position(tags, null) is null),
  customer_id uuid references public.customers (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  uploaded_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint file_assets_path_in_org check (storage_path like organization_id::text || '/%')
);

comment on table public.file_assets is
  'Arquivos da gráfica: nome, tipo, tamanho, pasta, etiquetas e vínculo opcional com cliente, pedido ou produto.';

create index file_assets_org_idx on public.file_assets (organization_id, created_at desc);
create index file_assets_folder_idx on public.file_assets (folder_id);
create index file_assets_customer_idx on public.file_assets (customer_id);
create index file_assets_order_idx on public.file_assets (order_id);
create index file_assets_product_idx on public.file_assets (product_id);
create index file_assets_tags_idx on public.file_assets using gin (tags);

-- Pasta e vínculos precisam ser da mesma gráfica.
create or replace function private.file_assets_check_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.folder_id is not null and not exists (
       select 1 from public.file_folders f
        where f.id = new.folder_id and f.organization_id = new.organization_id) then
    raise exception 'Pasta não encontrada.' using errcode = '23514';
  end if;
  if new.customer_id is not null and not exists (
       select 1 from public.customers c
        where c.id = new.customer_id and c.organization_id = new.organization_id) then
    raise exception 'Cliente não encontrado.' using errcode = '23514';
  end if;
  if new.order_id is not null and not exists (
       select 1 from public.orders o
        where o.id = new.order_id and o.organization_id = new.organization_id) then
    raise exception 'Pedido não encontrado.' using errcode = '23514';
  end if;
  if new.product_id is not null and not exists (
       select 1 from public.products p
        where p.id = new.product_id and p.organization_id = new.organization_id) then
    raise exception 'Produto não encontrado.' using errcode = '23514';
  end if;
  -- O caminho no Storage não muda depois do envio.
  if tg_op = 'UPDATE' and new.storage_path is distinct from old.storage_path then
    raise exception 'O caminho do arquivo não pode mudar.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger file_assets_check_links
  before insert or update on public.file_assets
  for each row execute function private.file_assets_check_links();
create trigger file_assets_set_updated_at before update on public.file_assets
  for each row execute function private.set_updated_at();
create trigger file_assets_audit after insert or update or delete on public.file_assets
  for each row execute function private.audit_row_change();

alter table public.file_assets enable row level security;
create policy "Ler arquivos da gráfica" on public.file_assets for select to authenticated
  using ((select private.has_permission(organization_id, 'arquivos.ver')));
create policy "Enviar arquivos da gráfica" on public.file_assets for insert to authenticated
  with check ((select private.has_permission(organization_id, 'arquivos.gerenciar')));
create policy "Editar arquivos da gráfica" on public.file_assets for update to authenticated
  using ((select private.has_permission(organization_id, 'arquivos.gerenciar')))
  with check ((select private.has_permission(organization_id, 'arquivos.gerenciar')));
create policy "Apagar arquivos da gráfica" on public.file_assets for delete to authenticated
  using ((select private.has_permission(organization_id, 'arquivos.gerenciar')));

revoke all on public.file_assets from anon;

-- -----------------------------------------------------------------------------
-- Espaço usado
-- -----------------------------------------------------------------------------
create or replace function public.file_storage_usage(p_org uuid)
returns table (total_bytes bigint, file_count integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(size_bytes), 0)::bigint, count(*)::integer
    from public.file_assets
   where organization_id = p_org
$$;

comment on function public.file_storage_usage(uuid) is
  'Espaço usado pelos arquivos da gráfica (respeita o RLS: só quem vê os arquivos).';

-- O SuperAdmin vê só o total por gráfica, nunca os arquivos.
create or replace function public.platform_file_usage()
returns table (organization_id uuid, total_bytes bigint, file_count integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  return query
    select f.organization_id, sum(f.size_bytes)::bigint, count(*)::integer
      from public.file_assets f
     group by f.organization_id;
end;
$$;

revoke all on function public.platform_file_usage() from public, anon;
grant execute on function public.platform_file_usage() to authenticated;
revoke all on function public.file_storage_usage(uuid) from public, anon;
grant execute on function public.file_storage_usage(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Bucket privado (50 MB por arquivo), pasta = gráfica
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('arquivos', 'arquivos', false, 52428800)
on conflict (id) do nothing;

create policy "Ler arquivos da gráfica" on storage.objects for select to authenticated
  using (
    bucket_id = 'arquivos'
    and (select private.has_permission(((storage.foldername(name))[1])::uuid, 'arquivos.ver'))
  );
create policy "Enviar arquivos da gráfica" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'arquivos'
    and (select private.has_permission(((storage.foldername(name))[1])::uuid, 'arquivos.gerenciar'))
  );
create policy "Apagar arquivos da gráfica" on storage.objects for delete to authenticated
  using (
    bucket_id = 'arquivos'
    and (select private.has_permission(((storage.foldername(name))[1])::uuid, 'arquivos.gerenciar'))
  );
