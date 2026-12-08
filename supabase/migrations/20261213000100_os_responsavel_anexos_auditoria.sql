-- =============================================================================
-- OS no estilo ERP
--   * Responsável por etapa: cada etapa da OS tem o seu responsável. Ao mudar
--     de etapa o responsável fica em aberto até alguém assumir; toda troca vai
--     para a linha do tempo.
--   * Anexos nos comentários da linha do tempo (bucket "artes", pasta "anexos").
--   * Alterações campo a campo da OS e dos itens (a partir de audit_log), para
--     quem administra a gráfica.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Responsável
-- -----------------------------------------------------------------------------
alter table public.orders
  add column if not exists assignee_id uuid references auth.users (id) on delete set null;

comment on column public.orders.assignee_id is
  'Responsável pela etapa atual da OS. Volta a nulo quando a OS muda de etapa.';

create index if not exists orders_assignee_idx on public.orders (organization_id, assignee_id)
  where assignee_id is not null;

alter table public.order_events
  add column if not exists subject_id uuid references auth.users (id) on delete set null,
  add column if not exists attachment_path text
    check (attachment_path is null or char_length(attachment_path) <= 400),
  add column if not exists attachment_name text
    check (attachment_name is null or char_length(attachment_name) <= 255),
  add column if not exists attachment_size integer
    check (attachment_size is null or attachment_size between 0 and 52428800);

comment on column public.order_events.subject_id is 'Pessoa designada (eventos "responsavel").';
comment on column public.order_events.attachment_path is 'Anexo do comentário no bucket "artes".';

-- Etapa nova começa sem responsável; o responsável precisa ser da gráfica.
create or replace function private.orders_assignee_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status
     and new.assignee_id is not distinct from old.assignee_id then
    new.assignee_id := null;
  end if;
  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and not exists (select 1 from public.organization_members m
                     where m.organization_id = new.organization_id
                       and m.user_id = new.assignee_id) then
    raise exception 'O responsável precisa ser da equipe da gráfica.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists orders_assignee_guard on public.orders;
create trigger orders_assignee_guard
  before insert or update of status, assignee_id on public.orders
  for each row execute function private.orders_assignee_guard();

-- Linha do tempo: quem assumiu ou foi designado (a limpeza automática não gera evento).
create or replace function private.orders_assignee_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assignee_id is distinct from old.assignee_id
     and not (new.assignee_id is null and new.status is distinct from old.status) then
    insert into public.order_events
      (organization_id, order_id, type, to_status, subject_id, actor_id)
    values
      (new.organization_id, new.id, 'responsavel', new.status, new.assignee_id, (select auth.uid()));
  end if;
  return null;
end;
$$;

drop trigger if exists orders_assignee_event on public.orders;
create trigger orders_assignee_event
  after update of assignee_id on public.orders
  for each row execute function private.orders_assignee_event();

-- Designar (ou assumir) o responsável: qualquer um que gerencie uma etapa da OS.
create or replace function public.set_order_assignee(p_order uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.orders where id = p_order;
  if v_org is null or not private.has_any_permission(v_org,
      'pedidos.gerenciar', 'artes.gerenciar', 'pcp.gerenciar', 'expedicao.gerenciar') then
    raise exception 'Sem permissão para mudar o responsável.' using errcode = '42501';
  end if;
  update public.orders set assignee_id = p_user where id = p_order;
end;
$$;

revoke all on function public.set_order_assignee(uuid, uuid) from public, anon;
grant execute on function public.set_order_assignee(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Anexos nos comentários
-- -----------------------------------------------------------------------------
drop policy if exists "Comentar" on public.order_events;
create policy "Comentar" on public.order_events for insert to authenticated
  with check (
    type = 'comentario'
    and actor_id = (select auth.uid())
    and from_status is null and to_status is null and actor_label is null and subject_id is null
    and (attachment_path is null
         or attachment_path like organization_id::text || '/' || order_id::text || '/anexos/%')
    and (select private.has_any_permission(organization_id,
      'pedidos.gerenciar', 'artes.gerenciar', 'pcp.gerenciar', 'expedicao.gerenciar'))
  );

create policy "Enviar anexos da OS" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'artes'
    and (storage.foldername(name))[3] = 'anexos'
    and (select private.has_any_permission(((storage.foldername(name))[1])::uuid,
      'pedidos.gerenciar', 'artes.gerenciar', 'pcp.gerenciar', 'expedicao.gerenciar'))
  );

-- -----------------------------------------------------------------------------
-- Alterações campo a campo da OS (quem administra a gráfica)
-- -----------------------------------------------------------------------------
create index if not exists audit_log_order_items_idx on public.audit_log
  (organization_id, ((coalesce(new_data, old_data) ->> 'order_id')))
  where table_name = 'order_items';

create or replace function public.order_audit(p_order uuid)
returns table (
  id bigint,
  table_name text,
  action text,
  changed_fields text[],
  old_data jsonb,
  new_data jsonb,
  actor_id uuid,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select o.organization_id into v_org from public.orders o where o.id = p_order;
  if v_org is null or not private.is_org_admin(v_org) then
    raise exception 'Só quem administra a gráfica vê as alterações.' using errcode = '42501';
  end if;
  return query
    select a.id, a.table_name, a.action, a.changed_fields, a.old_data, a.new_data, a.actor_id, a.created_at
    from public.audit_log a
    where a.organization_id = v_org
      and ((a.table_name = 'orders' and a.record_id = p_order::text)
        or (a.table_name = 'order_items'
            and (coalesce(a.new_data, a.old_data) ->> 'order_id') = p_order::text))
    order by a.created_at desc, a.id desc
    limit 300;
end;
$$;

revoke all on function public.order_audit(uuid) from public, anon;
grant execute on function public.order_audit(uuid) to authenticated;
