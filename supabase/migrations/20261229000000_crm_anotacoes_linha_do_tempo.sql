-- =============================================================================
-- CRM, onda A, PR 3: anotações e linha do tempo do cliente (docs/fases/crm-plano.md)
--   * customer_notes: anotações da equipe sobre o cliente. Só o autor edita;
--     crm.gerenciar apaga. channel fica reservado para a Fase 14 (atendimento).
--   * customer_timeline: pedidos e mudanças de etapa, aprovações de arte, propostas,
--     devoluções, anotações e consentimentos, do mais novo ao mais antigo, 20 por vez.
--     Roda com as permissões de quem pede (security invoker): cada parte segue o RLS
--     da sua tabela.
--   * LGPD: anonimizar o cliente apaga as anotações e limpa o texto delas na auditoria.
-- =============================================================================

create table public.customer_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  contact_id uuid references public.customer_contacts (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  -- Reservado para a Fase 14 (conversas gravadas na ficha); a equipe não preenche.
  channel text check (channel is null or char_length(channel) <= 30),
  author_id uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Só quando o texto muda (apagar o contato citado não conta como edição).
  edited_at timestamptz
);

comment on table public.customer_notes is
  'Anotações da equipe sobre o cliente. Dados pessoais: apagadas na anonimização.';

create index customer_notes_customer_idx on public.customer_notes (customer_id, created_at desc);
create index customer_notes_org_idx on public.customer_notes (organization_id);
create index customer_notes_contact_idx on public.customer_notes (contact_id) where contact_id is not null;

-- Cliente da mesma gráfica e não anonimizado; contato do próprio cliente; autor é quem
-- grava, e a anotação não muda de cliente nem de autor.
create or replace function private.customer_notes_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Antes de procurar o cliente, para não revelar a quem é de fora se ele existe.
  if (select auth.uid()) is not null
     and (tg_op = 'INSERT' or new.body is distinct from old.body)
     and not private.has_any_permission(new.organization_id,
           'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar') then
    raise exception 'Sem permissão para anotar sobre clientes.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.author_id := coalesce((select auth.uid()), new.author_id);
    new.edited_at := null;
  elsif new.customer_id is distinct from old.customer_id
     or new.organization_id is distinct from old.organization_id
     -- O autor só vira nulo quando a pessoa sai do sistema (FK on delete set null).
     or (new.author_id is distinct from old.author_id and new.author_id is not null) then
    raise exception 'A anotação não muda de cliente nem de autor.' using errcode = '23514';
  elsif new.body is distinct from old.body then
    new.edited_at := now();
  end if;
  if not exists (
       select 1 from public.customers c
        where c.id = new.customer_id and c.organization_id = new.organization_id
          and c.anonymized_at is null
        for share of c) then
    raise exception 'Cliente não encontrado.' using errcode = '23514';
  end if;
  if new.contact_id is not null
     and (tg_op = 'INSERT' or new.contact_id is distinct from old.contact_id)
     and not exists (
       select 1 from public.customer_contacts k
        where k.id = new.contact_id and k.customer_id = new.customer_id
     ) then
    raise exception 'Contato não encontrado.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.customer_notes_check() from public, anon, authenticated;

create trigger customer_notes_check
  before insert or update on public.customer_notes
  for each row execute function private.customer_notes_check();
create trigger customer_notes_set_updated_at before update on public.customer_notes
  for each row execute function private.set_updated_at();
create trigger customer_notes_audit after insert or update or delete on public.customer_notes
  for each row execute function private.audit_row_change();

alter table public.customer_notes enable row level security;
create policy "Ler anotações de clientes" on public.customer_notes for select to authenticated
  using ((select private.has_any_permission(organization_id, 'cadastros.ver', 'pedidos.ver', 'crm.ver')));
create policy "Anotar sobre clientes" on public.customer_notes for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar'))
  );
create policy "Editar a própria anotação" on public.customer_notes for update to authenticated
  using (
    author_id = (select auth.uid())
    and (select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar'))
  )
  with check (
    author_id = (select auth.uid())
    and (select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar'))
  );
create policy "Apagar anotações de clientes" on public.customer_notes for delete to authenticated
  using ((select private.has_permission(organization_id, 'crm.gerenciar')));

-- Colunas que a equipe grava; autor, canal e datas ficam com o banco.
revoke all on public.customer_notes from anon;
revoke insert, update on public.customer_notes from authenticated;
grant insert (organization_id, customer_id, contact_id, body) on public.customer_notes to authenticated;
grant update (contact_id, body) on public.customer_notes to authenticated;

-- -----------------------------------------------------------------------------
-- LGPD: anonimizar o cliente apaga as anotações (texto livre sobre o titular)
-- -----------------------------------------------------------------------------
-- Fica num gatilho para valer em qualquer caminho que anonimize (hoje, anonymize_customer).
-- Roda quando anonymized_at é gravado; a auditoria das anotações perde texto e contato,
-- inclusive das linhas que este próprio apagar gera.
create or replace function private.customers_anonymize_notes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids text[];
begin
  with removed as (
    delete from public.customer_notes where customer_id = new.id returning id
  )
  select coalesce(array_agg(id::text), '{}') into v_ids from removed;

  update public.audit_log
     set old_data = old_data - array['body', 'contact_id'],
         new_data = new_data - array['body', 'contact_id']
   where table_name = 'customer_notes' and organization_id = new.organization_id
     and (record_id = any (v_ids)
          or (coalesce(new_data, old_data) ->> 'customer_id') = new.id::text);
  return null;
end;
$$;

revoke all on function private.customers_anonymize_notes() from public, anon, authenticated;

create trigger customers_anonymize_notes
  after update of anonymized_at on public.customers
  for each row when (old.anonymized_at is null and new.anonymized_at is not null)
  execute function private.customers_anonymize_notes();

-- -----------------------------------------------------------------------------
-- Linha do tempo da ficha
-- -----------------------------------------------------------------------------
-- Paginação por cursor: (p_before_at, p_before_key) é o último item já mostrado.
create or replace function public.customer_timeline(
  p_customer uuid,
  p_before_at timestamptz default null,
  p_before_key text default null,
  p_limit integer default 20
)
returns table (
  at timestamptz,
  key text,
  kind text,
  order_id uuid,
  order_number integer,
  order_status public.order_status,
  event_type text,
  from_status public.order_status,
  to_status public.order_status,
  message text,
  actor_id uuid,
  actor_label text,
  note_id uuid,
  contact_id uuid,
  consent_channel public.consent_channel,
  consent_granted boolean,
  edited boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with page as (
    select least(greatest(coalesce(p_limit, 20), 1), 50) as lim
  )
  select t.*
    from (
      -- Cada parte já aplica o cursor e o limite, para não ler o histórico inteiro.
      (select e.created_at, 'e' || lpad(e.id::text, 19, '0'), 'pedido',
              o.id, o.number, o.status, e.type::text, e.from_status, e.to_status,
              e.message, e.actor_id, e.actor_label,
              null::uuid, null::uuid, null::public.consent_channel, null::boolean, false
         from public.order_events e
         join public.orders o on o.id = e.order_id and o.organization_id = e.organization_id
        where o.customer_id = p_customer
          and e.type in ('criado', 'status', 'arte_aprovada', 'alteracao_pedida',
                         'proposta_enviada', 'proposta_aceita', 'proposta_ajuste', 'devolucao')
          and (p_before_at is null
               or (e.created_at, 'e' || lpad(e.id::text, 19, '0'))
                  < (p_before_at, coalesce(p_before_key, '')))
        order by 1 desc, 2 desc
        limit (select lim from page))
      union all
      (select n.created_at, 'n' || n.id::text, 'anotacao',
              null, null, null, null, null, null,
              n.body, n.author_id, null,
              n.id, n.contact_id, null, null, n.edited_at is not null
         from public.customer_notes n
        where n.customer_id = p_customer
          and (p_before_at is null
               or (n.created_at, 'n' || n.id::text) < (p_before_at, coalesce(p_before_key, '')))
        order by 1 desc, 2 desc
        limit (select lim from page))
      union all
      (select c.recorded_at, 'c' || lpad(c.seq::text, 19, '0'), 'consentimento',
              null, null, null, null, null, null,
              null, c.recorded_by, null,
              null, c.contact_id, c.channel, c.granted, false
         from public.customer_consents c
        where c.customer_id = p_customer
          and (p_before_at is null
               or (c.recorded_at, 'c' || lpad(c.seq::text, 19, '0'))
                  < (p_before_at, coalesce(p_before_key, '')))
        order by 1 desc, 2 desc
        limit (select lim from page))
    ) as t (at, key, kind, order_id, order_number, order_status, event_type, from_status,
            to_status, message, actor_id, actor_label, note_id, contact_id, consent_channel,
            consent_granted, edited)
   order by t.at desc, t.key desc
   limit (select lim from page)
$$;

comment on function public.customer_timeline(uuid, timestamptz, text, integer) is
  'Linha do tempo da ficha do cliente. Cada parte segue o RLS da sua tabela.';

revoke all on function public.customer_timeline(uuid, timestamptz, text, integer) from public, anon;
grant execute on function public.customer_timeline(uuid, timestamptz, text, integer) to authenticated;
