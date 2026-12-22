-- =============================================================================
-- CRM, onda A, PR 1: cadastro ampliado do cliente (docs/fases/crm-plano.md)
--   Decisões do usuário em 2026-12-21:
--   * Permissão nova crm (ver/gerenciar); perfis que gerenciam vendas recebem as duas.
--   * Vários contatos por cliente (customer_contacts).
--   * Consentimento de comunicação por canal, com histórico só de inclusão (customer_consents),
--     como prova para a LGPD; a situação atual é o último registro de cada canal.
--   * Etiquetas (text[], como nos arquivos da 10.1), responsável pela carteira e indicação.
--   * A anonimização da LGPD passa a limpar contatos, consentimentos, etiquetas e indicação.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Permissão nova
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
    'crm.ver', 'crm.gerenciar',
    'lgpd.gerenciar',
    'financeiro.ver', 'financeiro.gerenciar',
    'nfe.ver', 'nfe.gerenciar',
    'marketing.ver', 'marketing.gerenciar',
    'relatorios.ver',
    'arquivos.ver', 'arquivos.gerenciar',
    'integracoes.gerenciar',
    'equipe.ver', 'equipe.gerenciar',
    'configuracoes.ver', 'configuracoes.gerenciar'
  ]::text[]
$$;

-- Quem gerencia vendas passa a cuidar do relacionamento. O Administrador já tem tudo.
update public.organization_roles
   set permissions = array_append(permissions, 'crm.ver')
 where not is_admin
   and 'vendas.gerenciar' = any (permissions)
   and not ('crm.ver' = any (permissions));

update public.organization_roles
   set permissions = array_append(permissions, 'crm.gerenciar')
 where not is_admin
   and 'vendas.gerenciar' = any (permissions)
   and not ('crm.gerenciar' = any (permissions));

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
    (org, 'Atendimento', 'Pedidos, vendas, clientes, orçamentos, artes e relacionamento.',
      array['pedidos.gerenciar', 'vendas.gerenciar', 'artes.gerenciar', 'cadastros.gerenciar',
            'crm.ver', 'crm.gerenciar', 'arquivos.gerenciar', 'pcp.ver', 'estoque.ver',
            'expedicao.ver'],
      false, false),
    (org, 'Designer', 'Fila de artes, upload de provas e histórico de versões.',
      array['artes.gerenciar', 'arquivos.gerenciar', 'pedidos.ver', 'pcp.ver'], false, false),
    (org, 'Produção', 'Painel PCP, apontamento de etapas e consumo de insumos.',
      array['pcp.gerenciar', 'estoque.gerenciar', 'arquivos.ver', 'pedidos.ver'], false, false),
    (org, 'Expedição', 'Separação, etiquetas, despacho e rastreio.',
      array['expedicao.gerenciar', 'arquivos.ver', 'pedidos.ver', 'pcp.ver'], false, false),
    (org, 'Financeiro', 'Contas a receber e a pagar, notas emitidas fora do sistema e relatórios.',
      array['financeiro.gerenciar', 'nfe.gerenciar', 'relatorios.ver', 'pedidos.ver'], false, true)
  on conflict do nothing;
end;
$$;

revoke all on function private.seed_default_roles(uuid) from public;

-- Clientes: o CRM também lê e edita o cadastro.
drop policy "Ler clientes" on public.customers;
drop policy "Cadastrar clientes" on public.customers;
drop policy "Editar clientes" on public.customers;
create policy "Ler clientes" on public.customers for select to authenticated
  using ((select private.has_any_permission(organization_id, 'cadastros.ver', 'pedidos.ver', 'crm.ver')));
create policy "Cadastrar clientes" on public.customers for insert to authenticated
  with check ((select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar')));
create policy "Editar clientes" on public.customers for update to authenticated
  using ((select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar')))
  with check ((select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar')));

-- -----------------------------------------------------------------------------
-- Cliente: etiquetas, responsável e indicação
-- -----------------------------------------------------------------------------
alter table public.customers
  add column tags text[] not null default '{}'
    check (cardinality(tags) <= 10 and array_position(tags, null) is null),
  add column owner_id uuid references public.profiles (id) on delete set null,
  add column referred_by_customer_id uuid references public.customers (id) on delete set null,
  add constraint customers_not_self_referred check (referred_by_customer_id <> id);

comment on column public.customers.tags is 'Etiquetas livres do cliente (até 10), para filtros e segmentos.';
comment on column public.customers.owner_id is 'Responsável pela carteira: recebe os follow-ups sugeridos.';
comment on column public.customers.referred_by_customer_id is 'Cliente que indicou este.';

create index customers_tags_idx on public.customers using gin (tags);
create index customers_owner_idx on public.customers (owner_id) where owner_id is not null;
create index customers_referred_by_idx on public.customers (referred_by_customer_id)
  where referred_by_customer_id is not null;

-- Etiqueta sem espaços nas pontas, de 1 a 30 caracteres; responsável da equipe; quem indicou
-- é cliente da mesma gráfica e não anonimizado. Etiquetas e responsável são do CRM ou do
-- cadastro: quem só gerencia pedidos não reatribui a carteira (nem pelo PostgREST).
create or replace function private.customers_check_crm()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and new.anonymized_at is null
     and (case when tg_op = 'INSERT'
               then cardinality(new.tags) > 0 or new.owner_id is not null
               else new.tags is distinct from old.tags or new.owner_id is distinct from old.owner_id
          end)
     and not private.has_any_permission(new.organization_id, 'crm.gerenciar', 'cadastros.gerenciar') then
    raise exception 'Só quem gerencia o CRM ou o cadastro muda etiquetas e responsável.'
      using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.anonymized_at is not null
     and (new.tags is distinct from old.tags or new.owner_id is distinct from old.owner_id
          or new.referred_by_customer_id is distinct from old.referred_by_customer_id) then
    raise exception 'Cliente anonimizado não pode ser editado.' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(new.tags) t where t <> btrim(t) or char_length(t) not between 1 and 30) then
    raise exception 'Cada etiqueta precisa ter de 1 a 30 caracteres.' using errcode = '23514';
  end if;
  if new.owner_id is not null
     and (tg_op = 'INSERT' or new.owner_id is distinct from old.owner_id)
     and not exists (
       select 1 from public.organization_members m
        where m.organization_id = new.organization_id and m.user_id = new.owner_id
     ) then
    raise exception 'O responsável precisa ser da equipe da gráfica.' using errcode = '42501';
  end if;
  if new.referred_by_customer_id is not null
     and (tg_op = 'INSERT' or new.referred_by_customer_id is distinct from old.referred_by_customer_id)
     and not exists (
       select 1 from public.customers c
        where c.id = new.referred_by_customer_id and c.organization_id = new.organization_id
          and c.anonymized_at is null
     ) then
    raise exception 'Cliente que indicou não encontrado.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger customers_check_crm
  before insert or update of tags, owner_id, referred_by_customer_id on public.customers
  for each row execute function private.customers_check_crm();

-- -----------------------------------------------------------------------------
-- Contatos do cliente
-- -----------------------------------------------------------------------------
create table public.customer_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  role text check (role is null or char_length(role) <= 60),
  email text check (email is null or (email like '%_@_%' and char_length(email) <= 160)),
  phone text check (phone is null or phone ~ '^[0-9]{10,13}$'),
  whatsapp text check (whatsapp is null or whatsapp ~ '^[0-9]{10,13}$'),
  is_primary boolean not null default false,
  notes text check (notes is null or char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.customer_contacts is
  'Pessoas de contato do cliente (compras, financeiro...). Dados pessoais: limpos na anonimização.';

create index customer_contacts_customer_idx on public.customer_contacts (customer_id);
create index customer_contacts_org_idx on public.customer_contacts (organization_id);
create unique index customer_contacts_primary_idx on public.customer_contacts (customer_id)
  where is_primary;

create or replace function private.customer_contacts_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
       select 1 from public.customers c
        where c.id = new.customer_id and c.organization_id = new.organization_id
          and c.anonymized_at is null
        for share of c) then
    raise exception 'Cliente não encontrado.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.customer_id is distinct from old.customer_id then
    raise exception 'O contato não muda de cliente.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger customer_contacts_check
  before insert or update on public.customer_contacts
  for each row execute function private.customer_contacts_check();
create trigger customer_contacts_set_updated_at before update on public.customer_contacts
  for each row execute function private.set_updated_at();
create trigger customer_contacts_audit after insert or update or delete on public.customer_contacts
  for each row execute function private.audit_row_change();

alter table public.customer_contacts enable row level security;
create policy "Ler contatos de clientes" on public.customer_contacts for select to authenticated
  using ((select private.has_any_permission(organization_id, 'cadastros.ver', 'pedidos.ver', 'crm.ver')));
create policy "Cadastrar contatos de clientes" on public.customer_contacts for insert to authenticated
  with check ((select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar')));
create policy "Editar contatos de clientes" on public.customer_contacts for update to authenticated
  using ((select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar')))
  with check ((select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar')));
create policy "Apagar contatos de clientes" on public.customer_contacts for delete to authenticated
  using ((select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar')));

revoke all on public.customer_contacts from anon;

-- -----------------------------------------------------------------------------
-- Consentimento de comunicação (histórico só de inclusão)
-- -----------------------------------------------------------------------------
create type public.consent_channel as enum ('whatsapp', 'email', 'sms');
create type public.consent_source as enum ('balcao', 'formulario', 'whatsapp', 'importacao', 'outro');

create table public.customer_consents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  -- restrict: apagar o contato não pode reescrever a prova (a anonimização apaga antes).
  contact_id uuid references public.customer_contacts (id) on delete restrict,
  channel public.consent_channel not null,
  granted boolean not null,
  source public.consent_source not null,
  recorded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  recorded_at timestamptz not null default clock_timestamp(),
  -- Desempate estável entre registros do mesmo instante.
  seq bigint generated always as identity
);

comment on table public.customer_consents is
  'Prova do consentimento para ofertas por canal (LGPD). Só inclusão: a situação atual é o último registro.';

create index customer_consents_customer_idx
  on public.customer_consents (customer_id, channel, recorded_at desc, seq desc);
create index customer_consents_org_idx on public.customer_consents (organization_id);
create index customer_consents_recorded_by_idx on public.customer_consents (recorded_by)
  where recorded_by is not null;
create index customer_consents_contact_idx on public.customer_consents (contact_id)
  where contact_id is not null;

-- Quem grava e quando vêm do servidor; contato do mesmo cliente.
create or replace function private.customer_consents_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
       select 1 from public.customers c
        where c.id = new.customer_id and c.organization_id = new.organization_id
          and c.anonymized_at is null
        for share of c) then
    raise exception 'Cliente não encontrado.' using errcode = '23514';
  end if;
  if new.contact_id is not null and not exists (
       select 1 from public.customer_contacts k
        where k.id = new.contact_id and k.customer_id = new.customer_id) then
    raise exception 'Contato não encontrado.' using errcode = '23514';
  end if;
  new.recorded_by := auth.uid();
  new.recorded_at := clock_timestamp();
  return new;
end;
$$;

create trigger customer_consents_check
  before insert on public.customer_consents
  for each row execute function private.customer_consents_check();
create trigger customer_consents_audit after insert or update or delete on public.customer_consents
  for each row execute function private.audit_row_change();

alter table public.customer_consents enable row level security;
create policy "Ler consentimentos de clientes" on public.customer_consents for select to authenticated
  using ((select private.has_any_permission(organization_id, 'cadastros.ver', 'pedidos.ver', 'crm.ver')));
create policy "Registrar consentimento de cliente" on public.customer_consents for insert to authenticated
  with check ((select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar')));
-- Sem update nem delete de propósito: o histórico é a prova do consentimento.

revoke all on public.customer_consents from anon;
revoke update, delete, truncate on public.customer_consents from authenticated;

-- Situação atual por cliente e canal (respeita o RLS de quem consulta).
create view public.customer_consent_status
with (security_invoker = true)
as
select distinct on (customer_id, channel)
       organization_id, customer_id, channel, granted, source, recorded_by, recorded_at
  from public.customer_consents
 order by customer_id, channel, recorded_at desc, seq desc;

comment on view public.customer_consent_status is
  'Último registro de consentimento de cada cliente por canal.';

revoke all on public.customer_consent_status from anon;
grant select on public.customer_consent_status to authenticated;

-- -----------------------------------------------------------------------------
-- LGPD: anonimização cobre também o CRM
-- -----------------------------------------------------------------------------
drop function if exists public.anonymize_customer(uuid);

create function public.anonymize_customer(p_customer uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_name text;
  v_pattern text;
  v_orders text[];
  v_receivables text[];
  v_payables text[];
  v_versions text[];
  v_responses text[];
  v_files text[];
  v_contacts text[];
  v_consents text[];
  v_paths text[];
  c_name constant text := 'Cliente anonimizado';
  c_customer_keys constant text[] := array[
    'name', 'legal_name', 'document', 'email', 'phone', 'whatsapp',
    'cep', 'street', 'number', 'complement', 'district', 'city', 'state', 'notes', 'tags',
    'referred_by_customer_id'
  ];
  c_order_keys constant text[] := array['customer_name', 'customer_phone', 'notes', 'internal_notes'];
  c_account_keys constant text[] := array['customer_name', 'description', 'notes'];
  c_contact_keys constant text[] := array['name', 'role', 'email', 'phone', 'whatsapp', 'notes'];
begin
  select organization_id, btrim(name) into v_org, v_name
    from public.customers where id = p_customer for update;
  if v_org is null or not private.has_permission(v_org, 'lgpd.gerenciar') then
    raise exception 'Cliente não encontrado.' using errcode = '42501';
  end if;

  -- Pedido em andamento ainda precisa de nome e contato para produzir e entregar.
  if exists (
    select 1 from public.orders
     where customer_id = p_customer and status not in ('orcamento', 'entregue', 'vendido', 'cancelado')
  ) then
    raise exception 'O cliente tem pedidos em andamento. Conclua ou cancele antes de anonimizar.'
      using errcode = 'P0001';
  end if;

  -- Nome do cliente como expressão literal (sem curingas), em palavras inteiras e só com
  -- nome e sobrenome, para não trocar palavras comuns nem nomes de outras pessoas.
  if char_length(coalesce(v_name, '')) >= 5 and v_name ~ '\s' and v_name <> c_name then
    v_pattern := '\m' || regexp_replace(v_name, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g') || '\M';
  end if;

  select coalesce(array_agg(id::text), '{}') into v_orders
    from public.orders where customer_id = p_customer;

  -- CRM: contatos e consentimentos saem (sem o titular identificável, a prova não tem uso).
  with removed as (
    delete from public.customer_consents where customer_id = p_customer returning id
  )
  select coalesce(array_agg(id::text), '{}') into v_consents from removed;

  with removed as (
    delete from public.customer_contacts where customer_id = p_customer returning id
  )
  select coalesce(array_agg(id::text), '{}') into v_contacts from removed;

  -- Quem foi indicado por este cliente perde o vínculo (a indicação identifica o titular).
  update public.customers
     set referred_by_customer_id = null
   where referred_by_customer_id = p_customer;

  update public.customers
     set name = c_name, legal_name = null, document = null, email = null, phone = null,
         whatsapp = null, cep = null, street = null, number = null, complement = null,
         district = null, city = null, state = null, notes = null, tags = '{}',
         referred_by_customer_id = null, active = false, anonymized_at = now()
   where id = p_customer;

  update public.orders
     set customer_name = c_name, customer_phone = null, notes = null, internal_notes = null
   where id = any (v_orders::uuid[]);

  -- Nome digitado na aprovação da arte. Data, IP e navegador continuam como prova da aprovação.
  update public.art_reviews
     set reviewer_name = null
   where order_id = any (v_orders::uuid[]) and reviewer_name is not null;

  -- Propostas: nome no retrato enviado e identificação de quem respondeu pelo link.
  with changed as (
    update public.quote_versions
       set snapshot = jsonb_set(snapshot, '{cliente}', to_jsonb(c_name))
     where order_id = any (v_orders::uuid[]) and snapshot ? 'cliente'
    returning id
  )
  select coalesce(array_agg(id::text), '{}') into v_versions from changed;

  with changed as (
    update public.quote_responses
       set responder_name = c_name, ip = null, user_agent = null, comment = null
     where order_id = any (v_orders::uuid[])
    returning id
  )
  select coalesce(array_agg(id::text), '{}') into v_responses from changed;

  -- Contas a receber: as dos pedidos e as avulsas lançadas com o nome do cliente.
  with changed as (
    update public.receivables
       set customer_name = case when customer_name is null then null else c_name end,
           description = case when v_pattern is null then description
                              else left(regexp_replace(description, v_pattern, c_name, 'gi'), 200) end,
           notes = case when v_pattern is null or notes is null then notes
                        else left(regexp_replace(notes, v_pattern, c_name, 'gi'), 1000) end
     where organization_id = v_org
       and (order_id = any (v_orders::uuid[])
            or (order_id is null and v_pattern is not null
                and lower(btrim(customer_name)) = lower(v_name)))
    returning id
  )
  select coalesce(array_agg(id::text), '{}') into v_receivables from changed;

  -- Contas a pagar com o nome do cliente na descrição ou na observação (ex.: estornos).
  if v_pattern is not null then
    with changed as (
      update public.payables
         set description = left(regexp_replace(description, v_pattern, c_name, 'gi'), 200),
             notes = case when notes is null then null
                          else left(regexp_replace(notes, v_pattern, c_name, 'gi'), 1000) end
       where organization_id = v_org
         and (description ~* v_pattern or coalesce(notes, '') ~* v_pattern)
      returning id
    )
    select coalesce(array_agg(id::text), '{}') into v_payables from changed;
  else
    v_payables := '{}';
  end if;

  -- Arquivos: os só do cliente saem (a aplicação apaga do Storage); os que também são de
  -- um pedido ou produto ficam com a gráfica, sem o vínculo com o cliente.
  update public.file_assets
     set customer_id = null
   where customer_id = p_customer and (order_id is not null or product_id is not null);

  with removed as (
    delete from public.file_assets
     where customer_id = p_customer
    returning id, storage_path
  )
  select coalesce(array_agg(id::text), '{}'), coalesce(array_agg(storage_path), '{}')
    into v_files, v_paths
    from removed;

  -- Por último, para limpar também as linhas que as alterações acima acabaram de gravar.
  update public.audit_log
     set old_data = old_data - c_customer_keys, new_data = new_data - c_customer_keys
   where table_name = 'customers' and record_id = p_customer::text;
  update public.audit_log
     set old_data = old_data - 'referred_by_customer_id',
         new_data = new_data - 'referred_by_customer_id'
   where table_name = 'customers' and organization_id = v_org
     and p_customer::text in (old_data ->> 'referred_by_customer_id',
                              new_data ->> 'referred_by_customer_id');
  update public.audit_log
     set old_data = old_data - c_order_keys, new_data = new_data - c_order_keys
   where table_name = 'orders' and record_id = any (v_orders);
  update public.audit_log
     set old_data = old_data - 'reviewer_name', new_data = new_data - 'reviewer_name'
   where table_name = 'art_reviews' and organization_id = v_org
     and (coalesce(new_data, old_data) ->> 'order_id') = any (v_orders);
  update public.audit_log
     set old_data = old_data - c_account_keys, new_data = new_data - c_account_keys
   where table_name = 'receivables' and organization_id = v_org
     and (record_id = any (v_receivables)
          or (coalesce(new_data, old_data) ->> 'order_id') = any (v_orders));
  update public.audit_log
     set old_data = old_data - c_account_keys, new_data = new_data - c_account_keys
   where table_name = 'payables' and organization_id = v_org and record_id = any (v_payables);
  update public.audit_log
     set old_data = old_data #- '{snapshot,cliente}', new_data = new_data #- '{snapshot,cliente}'
   where table_name = 'quote_versions' and organization_id = v_org and record_id = any (v_versions);
  update public.audit_log
     set old_data = old_data - array['responder_name', 'ip', 'user_agent', 'comment'],
         new_data = new_data - array['responder_name', 'ip', 'user_agent', 'comment']
   where table_name = 'quote_responses' and organization_id = v_org and record_id = any (v_responses);
  update public.audit_log
     set old_data = old_data - array['name', 'storage_path'],
         new_data = new_data - array['name', 'storage_path']
   where table_name = 'file_assets' and organization_id = v_org and record_id = any (v_files);
  update public.audit_log
     set old_data = old_data - c_contact_keys, new_data = new_data - c_contact_keys
   where table_name = 'customer_contacts' and organization_id = v_org
     and (record_id = any (v_contacts)
          or (coalesce(new_data, old_data) ->> 'customer_id') = p_customer::text);
  update public.audit_log
     set old_data = old_data - 'contact_id', new_data = new_data - 'contact_id'
   where table_name = 'customer_consents' and organization_id = v_org
     and record_id = any (v_consents);

  return v_paths;
end;
$$;

comment on function public.anonymize_customer(uuid) is
  'LGPD: remove os dados pessoais do cliente (cadastro, contatos, consentimentos, pedidos, propostas, contas, arquivos e auditoria). Devolve os caminhos dos arquivos removidos.';

revoke all on function public.anonymize_customer(uuid) from public, anon;
grant execute on function public.anonymize_customer(uuid) to authenticated;
