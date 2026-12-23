-- =============================================================================
-- CRM, onda A, PR 4: follow-ups, regras automáticas e modelos de mensagem
-- (docs/fases/crm-plano.md; decisões de 2026-12-21)
--   * customer_tasks: follow-ups do cliente. Cada pessoa vê os seus e a fila da equipe
--     (sem responsável); crm.gerenciar vê todos e passa para outra pessoa.
--   * crm_settings: regras ligadas e dias (orçamento vencendo 3 dias antes, pós-entrega
--     7 dias depois, cliente sem comprar há 90 dias; todas ligadas).
--   * message_templates: modelos de WhatsApp/e-mail com variáveis fechadas. Três prontos.
--   * Rotina diária (pg_cron) gera as sugestões sem duplicar.
--   * Linha do tempo passa a mostrar os follow-ups concluídos; anonimizar apaga os
--     follow-ups do cliente.
-- O WhatsApp só abre o wa.me com o texto pronto (nada é enviado pelo sistema).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Follow-ups
-- -----------------------------------------------------------------------------
create table public.customer_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  contact_id uuid references public.customer_contacts (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  kind text not null default 'ligar'
    check (kind in ('ligar', 'whatsapp', 'email', 'enviar_proposta', 'visita', 'outro')),
  title text not null check (char_length(btrim(title)) between 2 and 160),
  notes text check (notes is null or char_length(notes) <= 1000),
  -- Nulo = fila da equipe.
  assigned_to uuid references public.profiles (id) on delete set null,
  due_at timestamptz not null,
  status text not null default 'aberta' check (status in ('aberta', 'feita', 'cancelada')),
  source text not null default 'manual'
    check (source in ('manual', 'orcamento_vencendo', 'pos_entrega', 'cliente_inativo', 'recompra')),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  completed_at timestamptz,
  completed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'aberta') = (completed_at is null))
);

comment on table public.customer_tasks is
  'Follow-ups do cliente (manuais e sugeridos pelas regras do CRM). Apagados na anonimização.';

create index customer_tasks_customer_idx on public.customer_tasks (customer_id, due_at);
create index customer_tasks_org_open_idx on public.customer_tasks (organization_id, due_at)
  where status = 'aberta';
create index customer_tasks_assigned_idx on public.customer_tasks (assigned_to, due_at)
  where status = 'aberta';
create index customer_tasks_order_idx on public.customer_tasks (order_id) where order_id is not null;
create index customer_tasks_contact_idx on public.customer_tasks (contact_id) where contact_id is not null;
-- A rotina nunca abre duas sugestões iguais: uma por pedido e regra, e uma de cliente sem
-- comprar por cliente.
create unique index customer_tasks_open_order_rule_idx on public.customer_tasks (order_id, source)
  where status = 'aberta' and order_id is not null
    and source in ('orcamento_vencendo', 'pos_entrega');
create unique index customer_tasks_open_inactive_idx on public.customer_tasks (customer_id)
  where status = 'aberta' and source = 'cliente_inativo';

-- Pessoa ativa da gráfica (para receber follow-up).
create or replace function private.is_active_member(p_org uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
     where m.organization_id = p_org and m.user_id = p_user and m.active
  )
$$;

revoke all on function private.is_active_member(uuid, uuid) from public, anon, authenticated;

create or replace function private.customer_tasks_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  -- Antes de procurar o cliente, para não revelar a quem é de fora se ele existe. No update,
  -- o RLS já exige a permissão (e as FKs que zeram contato ou pessoa não passam pelo RLS).
  if v_uid is not null and tg_op = 'INSERT'
     and not private.has_any_permission(new.organization_id,
           'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar') then
    raise exception 'Sem permissão para mexer em follow-ups.' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if v_uid is not null then
      new.created_by := v_uid;
      -- Sugestões automáticas só pela rotina.
      if new.source <> 'manual' then
        raise exception 'Follow-up automático só pela rotina do CRM.' using errcode = '42501';
      end if;
    end if;
    if new.status <> 'aberta' then
      raise exception 'O follow-up começa em aberto.' using errcode = '23514';
    end if;
    if not exists (
         select 1 from public.customers c
          where c.id = new.customer_id and c.organization_id = new.organization_id
            and c.anonymized_at is null
          for share of c) then
      raise exception 'Cliente não encontrado.' using errcode = '23514';
    end if;
  elsif new.customer_id is distinct from old.customer_id
     or new.organization_id is distinct from old.organization_id
     or new.source is distinct from old.source
     or new.order_id is distinct from old.order_id and new.order_id is not null
     or new.created_by is distinct from old.created_by and new.created_by is not null then
    raise exception 'O follow-up não muda de cliente, de pedido nem de origem.' using errcode = '23514';
  end if;

  -- Passar para outra pessoa é de quem gerencia o CRM; cada um pode assumir ou devolver à fila.
  if v_uid is not null
     and new.assigned_to is not null
     and new.assigned_to <> v_uid
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and not private.has_permission(new.organization_id, 'crm.gerenciar') then
    raise exception 'Só quem gerencia o CRM passa o follow-up para outra pessoa.' using errcode = '42501';
  end if;
  -- Tirar o follow-up de outra pessoa (inclusive devolvendo à fila) também é de quem gerencia.
  if v_uid is not null and tg_op = 'UPDATE'
     and new.assigned_to is distinct from old.assigned_to
     and old.assigned_to is not null and old.assigned_to <> v_uid
     and not private.has_permission(new.organization_id, 'crm.gerenciar') then
    raise exception 'Só quem gerencia o CRM tira o follow-up de outra pessoa.' using errcode = '42501';
  end if;
  if new.assigned_to is not null
     and (tg_op = 'INSERT' or new.assigned_to is distinct from old.assigned_to)
     and not private.is_active_member(new.organization_id, new.assigned_to) then
    raise exception 'O responsável precisa ser da equipe da gráfica.' using errcode = '23514';
  end if;

  if new.contact_id is not null
     and (tg_op = 'INSERT' or new.contact_id is distinct from old.contact_id)
     and not exists (
       select 1 from public.customer_contacts k
        where k.id = new.contact_id and k.customer_id = new.customer_id
     ) then
    raise exception 'Contato não encontrado.' using errcode = '23514';
  end if;
  if new.order_id is not null and tg_op = 'INSERT'
     and not exists (
       select 1 from public.orders o
        where o.id = new.order_id and o.organization_id = new.organization_id
          and o.customer_id = new.customer_id
     ) then
    raise exception 'Pedido não encontrado.' using errcode = '23514';
  end if;

  -- Concluir ou cancelar grava quando e quem; reabrir limpa.
  if tg_op = 'INSERT' then
    new.completed_at := null;
    new.completed_by := null;
  elsif new.status is distinct from old.status then
    if new.status = 'aberta' then
      new.completed_at := null;
      new.completed_by := null;
    else
      new.completed_at := now();
      new.completed_by := v_uid;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function private.customer_tasks_check() from public, anon, authenticated;

create trigger customer_tasks_check
  before insert or update on public.customer_tasks
  for each row execute function private.customer_tasks_check();
create trigger customer_tasks_set_updated_at before update on public.customer_tasks
  for each row execute function private.set_updated_at();
create trigger customer_tasks_audit after insert or update or delete on public.customer_tasks
  for each row execute function private.audit_row_change();

alter table public.customer_tasks enable row level security;
-- Cada pessoa vê os seus, os que criou e a fila da equipe; quem gerencia o CRM vê todos.
-- Mexer, só nos seus e na fila (o que criou e passou para outra pessoa, não).
-- A LGPD lê todos, para a exportação do titular sair completa.
create policy "Ler follow-ups" on public.customer_tasks for select to authenticated
  using (
    ((select private.has_any_permission(organization_id, 'cadastros.ver', 'pedidos.ver', 'crm.ver'))
     and (assigned_to is null or assigned_to = (select auth.uid()) or created_by = (select auth.uid())
          or (select private.has_permission(organization_id, 'crm.gerenciar'))))
    or (select private.has_permission(organization_id, 'lgpd.gerenciar'))
  );
create policy "Criar follow-ups" on public.customer_tasks for insert to authenticated
  with check ((select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar')));
create policy "Mexer nos próprios follow-ups e na fila" on public.customer_tasks for update to authenticated
  using (
    (select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar'))
    and (assigned_to is null or assigned_to = (select auth.uid())
         or (select private.has_permission(organization_id, 'crm.gerenciar')))
  )
  with check ((select private.has_any_permission(organization_id, 'cadastros.gerenciar', 'pedidos.gerenciar', 'crm.gerenciar')));
create policy "Apagar follow-ups" on public.customer_tasks for delete to authenticated
  using ((select private.has_permission(organization_id, 'crm.gerenciar')));

revoke all on public.customer_tasks from anon;
revoke insert, update on public.customer_tasks from authenticated;
grant insert (organization_id, customer_id, contact_id, order_id, kind, title, notes, assigned_to, due_at)
  on public.customer_tasks to authenticated;
grant update (contact_id, kind, title, notes, assigned_to, due_at, status)
  on public.customer_tasks to authenticated;

-- -----------------------------------------------------------------------------
-- Regras do CRM (uma linha por gráfica; sem linha valem os padrões)
-- -----------------------------------------------------------------------------
create table public.crm_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  quote_expiring_enabled boolean not null default true,
  quote_expiring_days smallint not null default 3 check (quote_expiring_days between 1 and 30),
  post_delivery_enabled boolean not null default true,
  post_delivery_days smallint not null default 7 check (post_delivery_days between 1 and 90),
  inactive_enabled boolean not null default true,
  inactive_days smallint not null default 90 check (inactive_days between 30 and 730),
  updated_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.crm_settings is 'Regras de follow-up automático do CRM, por gráfica.';

create or replace function private.crm_settings_stamp()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_by := coalesce((select auth.uid()), new.updated_by);
  return new;
end;
$$;

revoke all on function private.crm_settings_stamp() from public, anon, authenticated;

create trigger crm_settings_stamp before insert or update on public.crm_settings
  for each row execute function private.crm_settings_stamp();
create trigger crm_settings_set_updated_at before update on public.crm_settings
  for each row execute function private.set_updated_at();
create trigger crm_settings_audit after insert or update or delete on public.crm_settings
  for each row execute function private.audit_row_change();

alter table public.crm_settings enable row level security;
create policy "Ler regras do CRM" on public.crm_settings for select to authenticated
  using ((select private.is_member(organization_id)));
create policy "Criar regras do CRM" on public.crm_settings for insert to authenticated
  with check ((select private.has_permission(organization_id, 'crm.gerenciar')));
create policy "Alterar regras do CRM" on public.crm_settings for update to authenticated
  using ((select private.has_permission(organization_id, 'crm.gerenciar')))
  with check ((select private.has_permission(organization_id, 'crm.gerenciar')));

revoke all on public.crm_settings from anon;
revoke insert, update on public.crm_settings from authenticated;
grant insert (organization_id, quote_expiring_enabled, quote_expiring_days, post_delivery_enabled,
              post_delivery_days, inactive_enabled, inactive_days)
  on public.crm_settings to authenticated;
grant update (quote_expiring_enabled, quote_expiring_days, post_delivery_enabled,
              post_delivery_days, inactive_enabled, inactive_days)
  on public.crm_settings to authenticated;

-- -----------------------------------------------------------------------------
-- Modelos de mensagem
-- -----------------------------------------------------------------------------
create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  channel text not null default 'whatsapp' check (channel in ('whatsapp', 'email')),
  -- Só as variáveis {cliente}, {contato}, {pedido}, {validade} e {grafica}.
  body text not null check (
    char_length(btrim(body)) between 1 and 1000
    and body !~ '\{(?!(cliente|contato|pedido|validade|grafica)\})'
  ),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.message_templates is
  'Modelos de mensagem do CRM. Variáveis: {cliente}, {contato}, {pedido}, {validade}, {grafica}.';

create unique index message_templates_name_idx on public.message_templates (organization_id, lower(name));

create trigger message_templates_set_updated_at before update on public.message_templates
  for each row execute function private.set_updated_at();
create trigger message_templates_audit after insert or update or delete on public.message_templates
  for each row execute function private.audit_row_change();

alter table public.message_templates enable row level security;
create policy "Ler modelos de mensagem" on public.message_templates for select to authenticated
  using ((select private.has_any_permission(organization_id, 'cadastros.ver', 'pedidos.ver', 'crm.ver')));
create policy "Criar modelos de mensagem" on public.message_templates for insert to authenticated
  with check ((select private.has_permission(organization_id, 'crm.gerenciar')));
create policy "Alterar modelos de mensagem" on public.message_templates for update to authenticated
  using ((select private.has_permission(organization_id, 'crm.gerenciar')))
  with check ((select private.has_permission(organization_id, 'crm.gerenciar')));
create policy "Apagar modelos de mensagem" on public.message_templates for delete to authenticated
  using ((select private.has_permission(organization_id, 'crm.gerenciar')));

revoke all on public.message_templates from anon;
revoke insert, update on public.message_templates from authenticated;
grant insert (organization_id, name, channel, body) on public.message_templates to authenticated;
grant update (name, channel, body) on public.message_templates to authenticated;

create or replace function private.seed_message_templates(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.message_templates (organization_id, name, channel, body, created_by)
  values
    (p_org, 'Orçamento vencendo', 'whatsapp',
     'Olá, {contato}! Tudo bem? O orçamento {pedido} da {grafica} vale até {validade}. Posso ajudar a fechar?',
     null),
    (p_org, 'Pós-entrega', 'whatsapp',
     'Olá, {contato}! O pedido {pedido} foi entregue. Ficou tudo certo? Sua opinião ajuda muito a {grafica}.',
     null),
    (p_org, 'Cliente sem comprar', 'whatsapp',
     'Olá, {contato}! Faz um tempo que não falamos. A {grafica} pode ajudar no seu próximo material. Quer um orçamento?',
     null)
  on conflict do nothing
$$;

revoke all on function private.seed_message_templates(uuid) from public, anon, authenticated;

create or replace function private.on_organization_created_crm()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seed_message_templates(new.id);
  return new;
end;
$$;

revoke all on function private.on_organization_created_crm() from public, anon, authenticated;

create trigger organizations_seed_crm
  after insert on public.organizations
  for each row execute function private.on_organization_created_crm();

select private.seed_message_templates(id) from public.organizations;

-- -----------------------------------------------------------------------------
-- Rotina diária: sugestões de follow-up
-- -----------------------------------------------------------------------------
-- Quem recebe: o responsável pela carteira; sem ele, o vendedor do pedido; sem ninguém
-- da equipe ativa, a fila.
create or replace function private.crm_assignee(p_org uuid, p_owner uuid, p_seller uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_owner is not null and private.is_active_member(p_org, p_owner) then p_owner
    when p_seller is not null and private.is_active_member(p_org, p_seller) then p_seller
  end
$$;

revoke all on function private.crm_assignee(uuid, uuid, uuid) from public, anon, authenticated;

-- WhatsApp só para quem tem o número e não recusou o canal; senão, ligação.
create or replace function private.crm_task_kind(p_customer uuid, p_whatsapp text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_whatsapp is not null
     and coalesce((select s.granted from public.customer_consent_status s
                    where s.customer_id = p_customer and s.channel = 'whatsapp'), true)
      then 'whatsapp'
    else 'ligar'
  end
$$;

revoke all on function private.crm_task_kind(uuid, text) from public, anon, authenticated;

create or replace function private.crm_generate_follow_ups()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  -- Aparece às 9h do dia (horário de São Paulo).
  v_due timestamptz := (v_today + time '09:00') at time zone 'America/Sao_Paulo';
  v_count integer := 0;
  v_n integer;
begin
  -- Orçamento vencendo: uma sugestão por orçamento, nunca repetida.
  insert into public.customer_tasks
    (organization_id, customer_id, order_id, kind, title, assigned_to, due_at, source, created_by)
  select o.organization_id, o.customer_id, o.id,
         private.crm_task_kind(c.id, c.whatsapp),
         'Orçamento #' || o.number || ' vence em ' || to_char(o.quote_valid_until, 'DD/MM'),
         private.crm_assignee(o.organization_id, c.owner_id, o.seller_id),
         v_due, 'orcamento_vencendo', null
    from public.orders o
    join public.customers c on c.id = o.customer_id and c.organization_id = o.organization_id
    left join public.crm_settings s on s.organization_id = o.organization_id
   where o.status = 'orcamento'
     and o.quote_valid_until between v_today and v_today + coalesce(s.quote_expiring_days, 3)
     and coalesce(s.quote_expiring_enabled, true)
     and c.active and c.anonymized_at is null
     and not exists (select 1 from public.customer_tasks t
                      where t.order_id = o.id and t.source = 'orcamento_vencendo')
  on conflict do nothing;
  get diagnostics v_n = row_count;
  v_count := v_count + v_n;

  -- Pós-entrega: alguns dias depois da entrega (com folga de 3 dias se a rotina falhar).
  insert into public.customer_tasks
    (organization_id, customer_id, order_id, kind, title, assigned_to, due_at, source, created_by)
  select o.organization_id, o.customer_id, o.id,
         private.crm_task_kind(c.id, c.whatsapp),
         'Pós-entrega do pedido #' || o.number,
         private.crm_assignee(o.organization_id, c.owner_id, o.seller_id),
         v_due, 'pos_entrega', null
    from public.orders o
    join public.customers c on c.id = o.customer_id and c.organization_id = o.organization_id
    left join public.crm_settings s on s.organization_id = o.organization_id
   where o.status = 'entregue' and o.delivered_at is not null
     and (o.delivered_at at time zone 'America/Sao_Paulo')::date
         between v_today - coalesce(s.post_delivery_days, 7) - 3
             and v_today - coalesce(s.post_delivery_days, 7)
     and coalesce(s.post_delivery_enabled, true)
     and c.active and c.anonymized_at is null
     and not exists (select 1 from public.customer_tasks t
                      where t.order_id = o.id and t.source = 'pos_entrega')
  on conflict do nothing;
  get diagnostics v_n = row_count;
  v_count := v_count + v_n;

  -- Cliente sem comprar: uma sugestão por período sem compra.
  insert into public.customer_tasks
    (organization_id, customer_id, order_id, kind, title, assigned_to, due_at, source, created_by)
  select l.organization_id, l.customer_id, null,
         private.crm_task_kind(c.id, c.whatsapp),
         'Cliente sem comprar há ' || (v_today - (l.last_at at time zone 'America/Sao_Paulo')::date) || ' dias',
         private.crm_assignee(l.organization_id, c.owner_id, l.seller_id),
         v_due, 'cliente_inativo', null
    from (
      select o.organization_id, o.customer_id,
             max(coalesce(o.confirmed_at, o.created_at)) as last_at,
             (array_agg(o.seller_id order by coalesce(o.confirmed_at, o.created_at) desc))[1] as seller_id
        from public.orders o
       where o.customer_id is not null and o.status not in ('orcamento', 'cancelado')
       group by o.organization_id, o.customer_id
    ) l
    join public.customers c on c.id = l.customer_id and c.organization_id = l.organization_id
    left join public.crm_settings s on s.organization_id = l.organization_id
   where coalesce(s.inactive_enabled, true)
     and c.active and c.anonymized_at is null
     and (l.last_at at time zone 'America/Sao_Paulo')::date <= v_today - coalesce(s.inactive_days, 90)
     and not exists (select 1 from public.customer_tasks t
                      where t.customer_id = l.customer_id and t.source = 'cliente_inativo'
                        and t.created_at > l.last_at)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_count + v_n;
end;
$$;

revoke all on function private.crm_generate_follow_ups() from public, anon, authenticated;

-- 6h em São Paulo.
select cron.schedule('crm-follow-ups', '0 9 * * *', $$select private.crm_generate_follow_ups()$$);

-- -----------------------------------------------------------------------------
-- LGPD: anonimizar também apaga os follow-ups do cliente
-- -----------------------------------------------------------------------------
create or replace function private.customers_anonymize_notes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids text[];
  v_tasks text[];
begin
  with removed as (
    delete from public.customer_notes where customer_id = new.id returning id
  )
  select coalesce(array_agg(id::text), '{}') into v_ids from removed;

  with removed as (
    delete from public.customer_tasks where customer_id = new.id returning id
  )
  select coalesce(array_agg(id::text), '{}') into v_tasks from removed;

  update public.audit_log
     set old_data = old_data - array['body', 'contact_id'],
         new_data = new_data - array['body', 'contact_id']
   where table_name = 'customer_notes' and organization_id = new.organization_id
     and (record_id = any (v_ids)
          or (coalesce(new_data, old_data) ->> 'customer_id') = new.id::text);
  update public.audit_log
     set old_data = old_data - array['title', 'notes', 'contact_id'],
         new_data = new_data - array['title', 'notes', 'contact_id']
   where table_name = 'customer_tasks' and organization_id = new.organization_id
     and (record_id = any (v_tasks)
          or (coalesce(new_data, old_data) ->> 'customer_id') = new.id::text);
  return null;
end;
$$;

-- -----------------------------------------------------------------------------
-- Linha do tempo: follow-ups concluídos entram
-- -----------------------------------------------------------------------------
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
      union all
      (select k.completed_at, 't' || k.id::text, 'followup',
              k.order_id, null, null, k.kind, null, null,
              k.title, k.completed_by, null,
              null, k.contact_id, null, null, false
         from public.customer_tasks k
        where k.customer_id = p_customer and k.status = 'feita'
          and (p_before_at is null
               or (k.completed_at, 't' || k.id::text) < (p_before_at, coalesce(p_before_key, '')))
        order by 1 desc, 2 desc
        limit (select lim from page))
    ) as t (at, key, kind, order_id, order_number, order_status, event_type, from_status,
            to_status, message, actor_id, actor_label, note_id, contact_id, consent_channel,
            consent_granted, edited)
   order by t.at desc, t.key desc
   limit (select lim from page)
$$;

revoke all on function public.customer_timeline(uuid, timestamptz, text, integer) from public, anon;
grant execute on function public.customer_timeline(uuid, timestamptz, text, integer) to authenticated;
