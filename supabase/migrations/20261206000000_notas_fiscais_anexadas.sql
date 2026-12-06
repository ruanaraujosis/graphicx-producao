-- =============================================================================
-- Notas fiscais anexadas aos pedidos (Etapa C de docs/fases/shopee-brasil-e-nfe.md)
--   A gráfica emite a NF-e no emissor que já usa e anexa o XML autorizado ao pedido.
--   O GraphicX confere o XML, guarda em bucket privado e envia à Shopee
--   (v2.order.upload_invoice_doc), que só libera a etiqueta com a nota.
--   O GraphicX não emite nota: isso é a Etapa D (Fase 6).
-- =============================================================================

create table public.order_invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  access_key text not null check (access_key ~ '^[0-9]{44}$'),
  number integer not null check (number > 0),
  series integer not null check (series >= 0),
  issued_at timestamptz not null,
  total numeric(12, 2) not null check (total >= 0),
  issuer_document text not null check (issuer_document ~ '^[0-9]{14}$'),
  -- <organization_id>/<order_id>/<chave>.xml no bucket "notas-fiscais"
  storage_path text not null check (char_length(storage_path) <= 300),
  status text not null default 'anexada'
    check (status in ('anexada', 'enviando', 'enviada', 'erro')),
  sent_at timestamptz,
  error text check (error is null or char_length(error) <= 500),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.order_invoices is
  'NF-e emitida fora do GraphicX e anexada ao pedido (XML autorizado), com a situação do envio à Shopee.';
comment on column public.order_invoices.status is
  'anexada: XML guardado; enviando: na fila para a Shopee; enviada: a Shopee recebeu; erro: ver a coluna error.';

-- Uma nota por pedido (anexar de novo substitui) e uma chave por gráfica.
create unique index order_invoices_order_idx on public.order_invoices (order_id);
create unique index order_invoices_key_idx on public.order_invoices (organization_id, access_key);
create index order_invoices_org_idx on public.order_invoices (organization_id, status);

create trigger order_invoices_set_updated_at before update on public.order_invoices
  for each row execute function private.set_updated_at();
create trigger order_invoices_audit after insert or update or delete on public.order_invoices
  for each row execute function private.audit_row_change();

alter table public.order_invoices enable row level security;
create policy "Ler notas dos pedidos" on public.order_invoices for select to authenticated
  using ((select private.has_any_permission(organization_id,
    'nfe.ver', 'nfe.gerenciar', 'pedidos.ver', 'expedicao.ver')));
create policy "Anexar notas aos pedidos" on public.order_invoices for insert to authenticated
  with check (
    (select private.has_permission(organization_id, 'nfe.gerenciar'))
    and exists (
      select 1 from public.orders o
      where o.id = order_id and o.organization_id = order_invoices.organization_id
    )
  );
create policy "Substituir notas dos pedidos" on public.order_invoices for update to authenticated
  using ((select private.has_permission(organization_id, 'nfe.gerenciar')))
  with check (
    (select private.has_permission(organization_id, 'nfe.gerenciar'))
    and exists (
      select 1 from public.orders o
      where o.id = order_id and o.organization_id = order_invoices.organization_id
    )
  );
create policy "Remover notas dos pedidos" on public.order_invoices for delete to authenticated
  using ((select private.has_permission(organization_id, 'nfe.gerenciar')));

revoke all on public.order_invoices from anon;

-- -----------------------------------------------------------------------------
-- XML das notas: bucket privado (1 MB, limite da Shopee), pasta = gráfica
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notas-fiscais', 'notas-fiscais', false, 1048576, array['application/xml', 'text/xml'])
on conflict (id) do nothing;

create policy "Ler XML de notas da gráfica" on storage.objects for select to authenticated
  using (
    bucket_id = 'notas-fiscais'
    and (select private.has_any_permission(((storage.foldername(name))[1])::uuid,
      'nfe.ver', 'nfe.gerenciar', 'pedidos.ver', 'expedicao.ver'))
  );
create policy "Enviar XML de notas da gráfica" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'notas-fiscais'
    and (select private.has_permission(((storage.foldername(name))[1])::uuid, 'nfe.gerenciar'))
  );
create policy "Substituir XML de notas da gráfica" on storage.objects for update to authenticated
  using (
    bucket_id = 'notas-fiscais'
    and (select private.has_permission(((storage.foldername(name))[1])::uuid, 'nfe.gerenciar'))
  );
create policy "Apagar XML de notas da gráfica" on storage.objects for delete to authenticated
  using (
    bucket_id = 'notas-fiscais'
    and (select private.has_permission(((storage.foldername(name))[1])::uuid, 'nfe.gerenciar'))
  );
