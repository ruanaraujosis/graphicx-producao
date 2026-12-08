-- =============================================================================
-- API v1 e webhooks (Fase 10.3 de docs/fases/fases-8-a-11-evolucao.md)
--   Decisões do usuário em 2026-12-08:
--   * API: ler pedidos, clientes, produtos e estoque e criar pedidos (preço do cadastro).
--   * Webhooks: pedido criado, pedido mudou de etapa, arte respondida e estoque abaixo do mínimo.
--   * Permissão própria integracoes.gerenciar (sensível, só o Administrador começa com ela).
--   * 60 requisições por minuto por chave.
--   A chave aparece uma vez; guardamos só o hash (SHA-256). O segredo do webhook fica numa
--   tabela que só o servidor lê (sem políticas para usuários).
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

create or replace function private.sensitive_permissions()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['equipe.gerenciar', 'configuracoes.gerenciar', 'financeiro.gerenciar',
               'integracoes.gerenciar']::text[]
$$;

-- -----------------------------------------------------------------------------
-- Chaves de API
-- -----------------------------------------------------------------------------
create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  -- Começo da chave, para a gráfica reconhecer qual é (ex.: gx_a1b2c3d4).
  prefix text not null check (prefix ~ '^gx_[A-Za-z0-9]{8}$'),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  scopes text[] not null check (
    cardinality(scopes) between 1 and 5
    and scopes <@ array['pedidos.ler', 'pedidos.criar', 'clientes.ler', 'produtos.ler', 'estoque.ler']
  ),
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.api_keys is
  'Chaves da API v1 por gráfica. Só o hash SHA-256 é guardado; revogar é definitivo.';

create index api_keys_org_idx on public.api_keys (organization_id, created_at desc);

-- Revogar é definitivo e só o servidor marca o último uso.
create or replace function private.api_keys_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.revoked_at is not null then
    raise exception 'Chave revogada não pode ser alterada.' using errcode = '23514';
  end if;
  if new.key_hash is distinct from old.key_hash or new.prefix is distinct from old.prefix
     or new.organization_id is distinct from old.organization_id then
    raise exception 'A chave não pode ser trocada; crie outra.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger api_keys_guard before update on public.api_keys
  for each row execute function private.api_keys_guard();
create trigger api_keys_audit after insert or update or delete on public.api_keys
  for each row execute function private.audit_row_change();

alter table public.api_keys enable row level security;
create policy "Ver chaves de API" on public.api_keys for select to authenticated
  using ((select private.has_permission(organization_id, 'integracoes.gerenciar')));
create policy "Criar chaves de API" on public.api_keys for insert to authenticated
  with check ((select private.has_permission(organization_id, 'integracoes.gerenciar')));
create policy "Revogar chaves de API" on public.api_keys for update to authenticated
  using ((select private.has_permission(organization_id, 'integracoes.gerenciar')))
  with check ((select private.has_permission(organization_id, 'integracoes.gerenciar')));

revoke all on public.api_keys from anon;

-- Repetir o mesmo POST com a mesma Idempotency-Key devolve o pedido já criado.
create table public.api_idempotency (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 100),
  order_id uuid references public.orders (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (organization_id, key)
);

comment on table public.api_idempotency is 'Chaves de idempotência dos POST da API (guardadas por 7 dias).';

alter table public.api_idempotency enable row level security;
revoke all on public.api_idempotency from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Webhooks
-- -----------------------------------------------------------------------------
create table public.webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  url text not null check (url ~ '^https://[^\s/$.?#][^\s]*$' and char_length(url) <= 500),
  events text[] not null check (
    cardinality(events) between 1 and 4
    and events <@ array['pedido.criado', 'pedido.etapa', 'arte.respondida', 'estoque.abaixo_minimo']
  ),
  description text check (description is null or char_length(description) <= 120),
  active boolean not null default true,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.webhook_endpoints is
  'Endereços da gráfica que recebem avisos assinados (HMAC SHA-256) dos eventos escolhidos.';

create index webhook_endpoints_org_idx on public.webhook_endpoints (organization_id) where active;

create trigger webhook_endpoints_set_updated_at before update on public.webhook_endpoints
  for each row execute function private.set_updated_at();
create trigger webhook_endpoints_audit after insert or update or delete on public.webhook_endpoints
  for each row execute function private.audit_row_change();

alter table public.webhook_endpoints enable row level security;
create policy "Ver webhooks" on public.webhook_endpoints for select to authenticated
  using ((select private.has_permission(organization_id, 'integracoes.gerenciar')));
create policy "Criar webhooks" on public.webhook_endpoints for insert to authenticated
  with check ((select private.has_permission(organization_id, 'integracoes.gerenciar')));
create policy "Editar webhooks" on public.webhook_endpoints for update to authenticated
  using ((select private.has_permission(organization_id, 'integracoes.gerenciar')))
  with check ((select private.has_permission(organization_id, 'integracoes.gerenciar')));
create policy "Apagar webhooks" on public.webhook_endpoints for delete to authenticated
  using ((select private.has_permission(organization_id, 'integracoes.gerenciar')));

revoke all on public.webhook_endpoints from anon;

-- Segredo de assinatura: só o servidor (service_role) lê. Mostrado uma vez ao criar.
create table public.webhook_secrets (
  endpoint_id uuid primary key references public.webhook_endpoints (id) on delete cascade,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  secret text not null check (secret ~ '^whsec_[A-Za-z0-9]{40}$'),
  created_at timestamptz not null default now()
);

comment on table public.webhook_secrets is 'Segredo HMAC de cada webhook. Sem políticas: só o servidor lê.';

alter table public.webhook_secrets enable row level security;
revoke all on public.webhook_secrets from anon, authenticated;

create table public.webhook_deliveries (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  endpoint_id uuid not null references public.webhook_endpoints (id) on delete cascade,
  event_id uuid not null default gen_random_uuid(),
  event text not null,
  payload jsonb not null,
  status text not null default 'pendente' check (status in ('pendente', 'processando', 'enviado', 'erro')),
  attempts integer not null default 0,
  run_after timestamptz not null default now(),
  response_status integer,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  unique (endpoint_id, event_id)
);

comment on table public.webhook_deliveries is
  'Fila de entregas dos webhooks. Nova tentativa com espera crescente; guardadas por 30 dias.';

create index webhook_deliveries_queue_idx on public.webhook_deliveries (run_after) where status = 'pendente';
create index webhook_deliveries_endpoint_idx on public.webhook_deliveries (endpoint_id, created_at desc);

alter table public.webhook_deliveries enable row level security;
create policy "Ver entregas de webhooks" on public.webhook_deliveries for select to authenticated
  using ((select private.has_permission(organization_id, 'integracoes.gerenciar')));

revoke all on public.webhook_deliveries from anon;
revoke insert, update, delete on public.webhook_deliveries from authenticated;

-- Um aviso para cada webhook ativo da gráfica que assina o evento.
create or replace function private.enqueue_webhook(p_org uuid, p_event text, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event uuid := gen_random_uuid();
begin
  insert into public.webhook_deliveries (organization_id, endpoint_id, event_id, event, payload)
  select p_org, e.id, v_event, p_event,
         jsonb_build_object('id', v_event, 'type', p_event, 'created_at', now(), 'data', p_data)
    from public.webhook_endpoints e
   where e.organization_id = p_org and e.active and p_event = any (e.events);
end;
$$;

revoke all on function private.enqueue_webhook(uuid, text, jsonb) from public;

-- Pedido criado: no fim da transação, com itens e total já gravados.
create or replace function private.webhook_order_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.orders;
begin
  if not exists (select 1 from public.webhook_endpoints e
                  where e.organization_id = new.organization_id and e.active) then
    return null;
  end if;
  select * into o from public.orders where id = new.id;
  if o.id is null then
    return null;
  end if;
  perform private.enqueue_webhook(o.organization_id, 'pedido.criado', jsonb_build_object(
    'pedido_id', o.id, 'numero', o.number, 'tipo', o.kind, 'status', o.status,
    'canal', o.channel, 'total', o.total, 'entrega', o.due_date, 'criado_em', o.created_at));
  return null;
end;
$$;

create constraint trigger orders_webhook_created
  after insert on public.orders
  deferrable initially deferred
  for each row execute function private.webhook_order_created();

create or replace function private.webhook_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.enqueue_webhook(new.organization_id, 'pedido.etapa', jsonb_build_object(
    'pedido_id', new.id, 'numero', new.number, 'de', old.status, 'para', new.status,
    'alterado_em', now()));
  return null;
end;
$$;

create trigger orders_webhook_status
  after update of status on public.orders
  for each row when (new.status is distinct from old.status)
  execute function private.webhook_order_status();

create or replace function private.webhook_art_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.enqueue_webhook(new.organization_id, 'arte.respondida', jsonb_build_object(
    'pedido_id', new.order_id,
    'numero', (select o.number from public.orders o where o.id = new.order_id),
    'decisao', new.decision, 'respondido_em', new.created_at));
  return null;
end;
$$;

create trigger art_reviews_webhook
  after insert on public.art_reviews
  for each row execute function private.webhook_art_review();

-- Estoque: avisa quando o disponível (saldo - reservado) cruza para baixo do mínimo.
create or replace function private.webhook_stock_min()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_min numeric;
  v_name text;
  v_new numeric := new.on_hand - new.reserved;
  v_old numeric := case when tg_op = 'UPDATE' then old.on_hand - old.reserved else null end;
begin
  if new.material_id is not null then
    select m.min_stock, m.name into v_min, v_name from public.materials m where m.id = new.material_id;
  else
    select v.min_stock, v.sku into v_min, v_name from public.product_variants v where v.id = new.variant_id;
  end if;
  if coalesce(v_min, 0) <= 0 or v_new >= v_min or (v_old is not null and v_old < v_min) then
    return null;
  end if;
  perform private.enqueue_webhook(new.organization_id, 'estoque.abaixo_minimo', jsonb_build_object(
    'tipo', case when new.material_id is not null then 'insumo' else 'variacao' end,
    'id', coalesce(new.material_id, new.variant_id), 'nome', v_name,
    'disponivel', v_new, 'minimo', v_min));
  return null;
end;
$$;

create trigger stock_balances_webhook
  after insert or update of on_hand, reserved on public.stock_balances
  for each row execute function private.webhook_stock_min();

-- Fila: o processador pega um lote (com trava) e devolve com o segredo do webhook.
create or replace function public.webhook_claim(p_limit integer default 20)
returns table (
  id bigint, endpoint_id uuid, url text, secret text, event text, event_id uuid,
  payload jsonb, attempts integer
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  return query
  with picked as (
    select d.id from public.webhook_deliveries d
     where d.status = 'pendente' and d.run_after <= now()
     order by d.run_after
     limit greatest(1, least(p_limit, 50))
     for update skip locked
  )
  update public.webhook_deliveries d
     set status = 'processando', attempts = d.attempts + 1
    from picked, public.webhook_endpoints e, public.webhook_secrets s
   where d.id = picked.id and e.id = d.endpoint_id and s.endpoint_id = d.endpoint_id
  returning d.id, d.endpoint_id, e.url, s.secret, d.event, d.event_id, d.payload, d.attempts;
end;
$$;

-- Resultado da entrega: sucesso, nova tentativa (espera crescente, até 8) ou erro final.
create or replace function public.webhook_finish(
  p_id bigint, p_ok boolean, p_status integer default null, p_error text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.webhook_deliveries;
begin
  select * into d from public.webhook_deliveries where id = p_id;
  if d.id is null then
    return;
  end if;
  if p_ok then
    update public.webhook_deliveries
       set status = 'enviado', response_status = p_status, last_error = null, delivered_at = now()
     where id = p_id;
  elsif d.attempts >= 8 then
    update public.webhook_deliveries
       set status = 'erro', response_status = p_status, last_error = left(p_error, 500)
     where id = p_id;
  else
    -- 1, 5, 15, 30 min, 1h, 3h, 6h...
    update public.webhook_deliveries
       set status = 'pendente', response_status = p_status, last_error = left(p_error, 500),
           run_after = now() + (array[1, 5, 15, 30, 60, 180, 360, 720])[least(d.attempts, 8)] * interval '1 minute'
     where id = p_id;
  end if;
end;
$$;

-- Reenviar uma entrega que falhou (botão na tela).
create or replace function public.webhook_retry(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.webhook_deliveries where id = p_id;
  if v_org is null or not private.has_permission(v_org, 'integracoes.gerenciar') then
    raise exception 'Entrega não encontrada.' using errcode = '42501';
  end if;
  update public.webhook_deliveries
     set status = 'pendente', attempts = 0, run_after = now(), last_error = null
   where id = p_id and status = 'erro';
end;
$$;

revoke all on function public.webhook_claim(integer) from public, anon, authenticated;
revoke all on function public.webhook_finish(bigint, boolean, integer, text) from public, anon, authenticated;
grant execute on function public.webhook_claim(integer) to service_role;
grant execute on function public.webhook_finish(bigint, boolean, integer, text) to service_role;
revoke all on function public.webhook_retry(bigint) from public, anon;
grant execute on function public.webhook_retry(bigint) to authenticated;

-- O relógio da fila também acorda o processador quando há webhook pendente.
create or replace function private.marketplace_tick(p_reason text default 'fila')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'marketplace_worker_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'marketplace_worker_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  if p_reason = 'fila'
     and not exists (select 1 from public.marketplace_jobs where status = 'pendente' and run_after <= now())
     and not exists (select 1 from public.webhook_deliveries where status = 'pendente' and run_after <= now()) then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := jsonb_build_object('reason', p_reason),
    timeout_milliseconds := 5000
  );
end;
$$;

revoke all on function private.marketplace_tick(text) from public;

-- Faxina: entregas com mais de 30 dias, idempotência com mais de 7 e entregas presas.
create or replace function private.webhook_cleanup()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.webhook_deliveries where created_at < now() - interval '30 days';
  delete from public.api_idempotency where created_at < now() - interval '7 days';
  update public.webhook_deliveries set status = 'pendente'
   where status = 'processando' and run_after < now() - interval '10 minutes';
$$;

revoke all on function private.webhook_cleanup() from public;

select cron.schedule('webhooks-faxina', '15 7 * * *', $$select private.webhook_cleanup()$$);

-- -----------------------------------------------------------------------------
-- Criar pedido pela API: o preço sempre vem do cadastro (canal escolhido).
-- Só o servidor chama, depois de conferir a chave e o escopo.
-- -----------------------------------------------------------------------------
create or replace function public.api_create_order(
  p_org uuid,
  p_fields jsonb,
  p_items jsonb,
  p_idempotency_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_status public.order_status := coalesce(nullif(p_fields ->> 'status', ''), 'novo')::public.order_status;
  v_channel public.sales_channel := coalesce(nullif(p_fields ->> 'canal', ''), 'balcao')::public.sales_channel;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_variant record;
begin
  if p_idempotency_key is not null then
    select order_id into v_id from public.api_idempotency
     where organization_id = p_org and key = p_idempotency_key;
    if found then
      return v_id;
    end if;
  end if;
  if v_status not in ('orcamento', 'novo') then
    raise exception 'O pedido pela API entra como orcamento ou novo.' using errcode = '22023';
  end if;
  if v_channel = 'shopee' then
    raise exception 'Pedidos da Shopee chegam pela integração.' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_fields ->> 'cliente_nome', ''))) < 2 then
    raise exception 'Informe o nome do cliente.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Inclua pelo menos um item.' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select v.id, v.name as variant_name, p.name as product_name
      into v_variant
      from public.product_variants v
      join public.products p on p.id = v.product_id
     where v.organization_id = p_org and v.sku = v_item ->> 'sku' and v.active and p.active;
    if v_variant.id is null then
      raise exception 'SKU % não encontrado ou inativo.', coalesce(v_item ->> 'sku', '(vazio)')
        using errcode = '22023';
    end if;
    if coalesce((v_item ->> 'quantidade')::numeric, 0) <= 0 then
      raise exception 'Quantidade inválida no SKU %.', v_item ->> 'sku' using errcode = '22023';
    end if;
    v_items := v_items || jsonb_build_object(
      'variant_id', v_variant.id,
      'description', coalesce(nullif(btrim(v_item ->> 'descricao'), ''),
                              v_variant.product_name || coalesce(' - ' || v_variant.variant_name, '')),
      'quantity', (v_item ->> 'quantidade')::numeric,
      'unit_price', public.variant_price(v_variant.id, v_channel),
      'width_cm', v_item -> 'largura_cm',
      'height_cm', v_item -> 'altura_cm',
      'finishing', v_item ->> 'acabamento');
  end loop;

  insert into public.orders (organization_id, status, customer_name, channel)
  values (p_org, v_status, btrim(p_fields ->> 'cliente_nome'), v_channel)
  returning id into v_id;

  perform public.save_order_items(v_id, v_items);
  perform private.apply_order_fields(v_id, jsonb_build_object(
    'channel', v_channel,
    'customer_name', btrim(p_fields ->> 'cliente_nome'),
    'customer_phone', regexp_replace(coalesce(p_fields ->> 'cliente_telefone', ''), '\D', '', 'g'),
    'needs_art', coalesce((p_fields ->> 'precisa_arte')::boolean, false),
    'due_date', p_fields ->> 'entrega',
    'notes', p_fields ->> 'observacoes'));

  if p_idempotency_key is not null then
    insert into public.api_idempotency (organization_id, key, order_id)
    values (p_org, p_idempotency_key, v_id);
  end if;
  return v_id;
end;
$$;

comment on function public.api_create_order(uuid, jsonb, jsonb, text) is
  'Cria pedido pela API v1. Preço do cadastro no canal escolhido; SKU obrigatório. Só service_role.';

revoke all on function public.api_create_order(uuid, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.api_create_order(uuid, jsonb, jsonb, text) to service_role;
