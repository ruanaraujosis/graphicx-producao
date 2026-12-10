-- =============================================================================
-- Orçamentos com proposta e aceite do cliente (roadmap de vendas, item 1)
--   O orçamento continua sendo o status 'orcamento' do pedido. Agora ele tem
--   validade e condições, e o botão "Enviar proposta" grava uma versão (retrato
--   dos itens e totais) e gera um link público para o cliente aceitar ou pedir
--   ajuste. Aceitar leva o pedido para Novo (ou Aguardando arte), como o botão
--   "Aprovar orçamento". Editar depois de enviar trava o link até reenviar.
--   Nada aqui é documento fiscal.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Configurações (Configurações → Pedido de venda)
-- -----------------------------------------------------------------------------
alter table public.sales_settings
  add column quote_validity_days smallint not null default 15
    check (quote_validity_days between 1 and 180),
  add column quote_terms text check (quote_terms is null or char_length(quote_terms) <= 2000),
  add column quote_price_display text not null default 'itens'
    check (quote_price_display in ('itens', 'total'));

comment on column public.sales_settings.quote_validity_days is 'Validade padrão do orçamento, em dias.';
comment on column public.sales_settings.quote_terms is 'Condições padrão da proposta (pagamento, prazo).';
comment on column public.sales_settings.quote_price_display is
  'Como a proposta mostra os preços: itens (preço de cada item) ou total (só o total).';

-- Valores em vigor (com os padrões quando a gráfica ainda não salvou nada).
create or replace function private.sales_settings_for(p_org uuid)
returns public.sales_settings
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s from public.sales_settings s where s.organization_id = p_org),
    row(p_org, 15, 30, false, true, true, true, null, 'qr', false, 'inclusao', null, now(), now(),
        15, null, 'itens')::public.sales_settings
  )
$$;

-- -----------------------------------------------------------------------------
-- Pedido: validade, condições e envio da proposta
-- -----------------------------------------------------------------------------
alter table public.orders
  add column quote_valid_until date,
  add column quote_terms text check (quote_terms is null or char_length(quote_terms) <= 2000),
  add column quote_sent_at timestamptz;

comment on column public.orders.quote_valid_until is 'Validade do orçamento (último dia em que o cliente pode aceitar).';
comment on column public.orders.quote_terms is 'Condições da proposta (pagamento, prazo). Não é documento fiscal.';
comment on column public.orders.quote_sent_at is 'Último envio da proposta ao cliente.';

create index orders_quote_valid_idx on public.orders (organization_id, quote_valid_until)
  where status = 'orcamento';

-- Orçamento novo já nasce com a validade e as condições padrão da gráfica.
create or replace function private.orders_quote_defaults()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_settings public.sales_settings;
begin
  if new.status = 'orcamento' then
    v_settings := private.sales_settings_for(new.organization_id);
    new.quote_valid_until := coalesce(
      new.quote_valid_until,
      (now() at time zone 'America/Sao_Paulo')::date + v_settings.quote_validity_days
    );
    new.quote_terms := coalesce(new.quote_terms, v_settings.quote_terms);
  end if;
  return new;
end;
$$;

create trigger orders_quote_defaults
  before insert on public.orders
  for each row execute function private.orders_quote_defaults();

-- Orçamentos que já existem ganham validade contada da criação (só preenche a
-- coluna nova: sem auditoria nem updated_at).
alter table public.orders disable trigger user;
update public.orders
   set quote_valid_until = (created_at at time zone 'America/Sao_Paulo')::date + 15
 where status = 'orcamento' and quote_valid_until is null;
alter table public.orders enable trigger user;

-- -----------------------------------------------------------------------------
-- Versões, links e respostas da proposta
-- -----------------------------------------------------------------------------
create table public.quote_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  version integer not null check (version > 0),
  -- Retrato do que o cliente viu: itens, totais, validade, condições e exibição.
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  total numeric(12, 2) not null check (total >= 0),
  valid_until date not null,
  -- Impressão digital do orçamento no envio: se o pedido mudar, o link trava.
  fingerprint text not null,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (order_id, version)
);

comment on table public.quote_versions is
  'Versões enviadas da proposta (retrato dos itens e totais). Só a função send_quote grava.';

create table public.quote_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  version_id uuid not null references public.quote_versions (id) on delete cascade,
  -- 24 bytes aleatórios em base64url (32 caracteres): impossível de adivinhar.
  token text not null unique
    default translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/', '-_')
    check (char_length(token) >= 32),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_access_at timestamptz,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.quote_links is
  'Link público da proposta (sem login). Um novo revoga o anterior do mesmo pedido.';
comment on column public.quote_links.expires_at is
  'Até quando o link abre (90 dias após a validade). O aceite para na validade da versão.';

create index quote_links_order_idx on public.quote_links (order_id);

create table public.quote_responses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  order_id uuid not null references public.orders (id) on delete cascade,
  version_id uuid not null references public.quote_versions (id) on delete cascade,
  decision text not null check (decision in ('aceita', 'ajuste')),
  comment text check (comment is null or char_length(comment) <= 2000),
  responder_name text not null check (char_length(btrim(responder_name)) between 2 and 120),
  ip inet,
  user_agent text check (user_agent is null or char_length(user_agent) <= 500),
  created_at timestamptz not null default now(),
  check (decision = 'aceita' or comment is not null)
);

comment on table public.quote_responses is
  'Respostas do cliente à proposta: prova de aceite (nome, data, IP, navegador e versão).';

create index quote_responses_order_idx on public.quote_responses (order_id, created_at);
create index quote_responses_version_idx on public.quote_responses (version_id);

-- Mesma gráfica do pedido (a função já garante; o gatilho é a segunda barreira).
create trigger quote_versions_check_org before insert on public.quote_versions
  for each row execute function private.check_order_child();
create trigger quote_links_check_org before insert on public.quote_links
  for each row execute function private.check_order_child();
create trigger quote_responses_check_org before insert on public.quote_responses
  for each row execute function private.check_order_child();

-- Link novo revoga o anterior do mesmo pedido.
create or replace function private.quote_links_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.quote_links set revoked_at = now()
  where order_id = new.order_id and revoked_at is null;
  return new;
end;
$$;

create trigger quote_links_before_insert
  before insert on public.quote_links
  for each row execute function private.quote_links_before_insert();

do $$
declare
  t text;
begin
  foreach t in array array['quote_versions', 'quote_links', 'quote_responses'] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function private.audit_row_change()',
      t || '_audit', t
    );
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Regras
-- -----------------------------------------------------------------------------

-- Impressão digital do conteúdo do orçamento (itens, totais, validade, condições).
create or replace function private.quote_fingerprint(p_order uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select md5(jsonb_build_object(
    'itens', coalesce((
      select jsonb_agg(jsonb_build_array(i.variant_id, i.description, i.quantity, i.unit_price)
                       order by i.position, i.id)
      from public.order_items i where i.order_id = o.id
    ), '[]'::jsonb),
    'cliente', o.customer_name,
    'desconto', o.discount,
    'frete', o.shipping,
    'total', o.total,
    'validade', o.quote_valid_until,
    'condicoes', o.quote_terms
  )::text)
  from public.orders o
  where o.id = p_order
$$;

revoke all on function private.quote_fingerprint(uuid) from public;
grant execute on function private.quote_fingerprint(uuid) to authenticated;

-- Situação do link: aberta, vencida, revisando, substituida, aceita, fechada ou cancelada.
create or replace function private.quote_link_state(p_link uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_link public.quote_links;
  v_order public.orders;
  v_version public.quote_versions;
begin
  select * into v_link from public.quote_links where id = p_link;
  select * into v_order from public.orders where id = v_link.order_id;
  select * into v_version from public.quote_versions where id = v_link.version_id;
  if v_order.status = 'cancelado' then
    return 'cancelada';
  end if;
  if exists (select 1 from public.quote_responses r where r.version_id = v_version.id and r.decision = 'aceita') then
    return 'aceita';
  end if;
  if v_order.status <> 'orcamento' then
    return 'fechada';
  end if;
  if v_link.revoked_at is not null then
    return 'substituida';
  end if;
  if private.quote_fingerprint(v_order.id) is distinct from v_version.fingerprint then
    return 'revisando';
  end if;
  if v_version.valid_until < (now() at time zone 'America/Sao_Paulo')::date then
    return 'vencida';
  end if;
  return 'aberta';
end;
$$;

revoke all on function private.quote_link_state(uuid) from public;
grant execute on function private.quote_link_state(uuid) to authenticated;

-- Situação do link mais recente do pedido, para a tela da equipe (o RLS do link vale).
create or replace function public.quote_status(p_order uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select private.quote_link_state(l.id)
  from public.quote_links l
  where l.order_id = p_order
  order by l.created_at desc
  limit 1
$$;

revoke all on function public.quote_status(uuid) from public, anon;
grant execute on function public.quote_status(uuid) to authenticated;

-- Equipe: grava a versão, gera o link e registra no histórico. Devolve o token.
create or replace function public.send_quote(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_settings public.sales_settings;
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  v_version integer;
  v_version_id uuid;
  v_token text;
  v_items jsonb;
begin
  select * into v_order from public.orders where id = p_order for update;
  if v_order.id is null then
    raise exception 'Pedido não encontrado.' using errcode = 'P0002';
  end if;
  if not private.has_permission(v_order.organization_id, 'pedidos.gerenciar') then
    raise exception 'Sem permissão para enviar a proposta.' using errcode = '42501';
  end if;
  if v_order.status <> 'orcamento' then
    raise exception 'Só orçamentos podem ser enviados como proposta.' using errcode = '22023';
  end if;

  select jsonb_agg(jsonb_build_object(
           'descricao', i.description,
           'quantidade', i.quantity,
           'preco', i.unit_price,
           'total', round(i.quantity * i.unit_price, 2)
         ) order by i.position, i.id)
    into v_items
    from public.order_items i
   where i.order_id = p_order;
  if v_items is null then
    raise exception 'Inclua ao menos um item antes de enviar a proposta.' using errcode = '22023';
  end if;

  v_settings := private.sales_settings_for(v_order.organization_id);
  if v_order.quote_valid_until is null then
    update public.orders
       set quote_valid_until = v_today + v_settings.quote_validity_days
     where id = p_order
    returning * into v_order;
  elsif v_order.quote_valid_until < v_today then
    raise exception 'A validade do orçamento já passou. Ajuste a data antes de enviar.' using errcode = '22023';
  end if;

  select coalesce(max(version), 0) + 1 into v_version from public.quote_versions where order_id = p_order;

  insert into public.quote_versions
    (organization_id, order_id, version, snapshot, total, valid_until, fingerprint)
  values (
    v_order.organization_id, p_order, v_version,
    jsonb_build_object(
      'cliente', v_order.customer_name,
      'itens', v_items,
      'subtotal', v_order.subtotal,
      'desconto', v_order.discount,
      'frete', v_order.shipping,
      'total', v_order.total,
      'validade', v_order.quote_valid_until,
      'condicoes', v_order.quote_terms,
      'exibicao', v_settings.quote_price_display
    ),
    v_order.total, v_order.quote_valid_until, private.quote_fingerprint(p_order)
  )
  returning id into v_version_id;

  insert into public.quote_links (organization_id, order_id, version_id, expires_at)
  values (
    v_order.organization_id, p_order, v_version_id,
    ((v_order.quote_valid_until + 91)::timestamp at time zone 'America/Sao_Paulo')
  )
  returning token into v_token;

  update public.orders set quote_sent_at = now() where id = p_order;

  insert into public.order_events (organization_id, order_id, type, message, actor_id)
  values (
    v_order.organization_id, p_order, 'proposta_enviada',
    'Proposta v' || v_version || ' enviada, válida até ' || to_char(v_order.quote_valid_until, 'DD/MM/YYYY'),
    (select auth.uid())
  );

  return jsonb_build_object('token', v_token, 'version', v_version);
end;
$$;

revoke all on function public.send_quote(uuid) from public, anon;
grant execute on function public.send_quote(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Link público (só o servidor, com a chave secreta, chama estas funções)
-- -----------------------------------------------------------------------------

-- Tudo o que a página do cliente mostra. Marca o último acesso. Nulo = link inválido.
create or replace function public.quote_link_view(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.quote_links;
begin
  update public.quote_links l
     set last_access_at = now()
   where l.token = p_token and l.expires_at > now()
  returning * into v_link;
  if v_link.id is null then
    return null;
  end if;

  return (
    select jsonb_build_object(
      'state', private.quote_link_state(v_link.id),
      'organization', g.name,
      'number', o.number,
      'version', v.version,
      'sent_at', v.created_at,
      'valid_until', v.valid_until,
      'snapshot', v.snapshot,
      'response', (
        select jsonb_build_object('decision', r.decision, 'comment', r.comment,
                                  'name', r.responder_name, 'created_at', r.created_at)
          from public.quote_responses r
         where r.version_id = v.id
         order by r.created_at desc
         limit 1
      )
    )
    from public.quote_versions v
    join public.orders o on o.id = v.order_id
    join public.organizations g on g.id = v.organization_id
    where v.id = v_link.version_id
  );
end;
$$;

-- Cliente aceita ou pede ajuste. Devolve a nova situação do link.
create or replace function public.respond_quote(
  p_token text,
  p_decision text,
  p_comment text,
  p_name text,
  p_ip inet,
  p_user_agent text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.quote_links;
  v_order public.orders;
  v_version public.quote_versions;
  v_state text;
  v_comment text := nullif(btrim(coalesce(p_comment, '')), '');
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  select * into v_link from public.quote_links where token = p_token and expires_at > now();
  if v_link.id is null then
    raise exception 'Link inválido ou expirado.' using errcode = '42501';
  end if;
  -- Trava o pedido: duas respostas ao mesmo tempo não passam juntas.
  select * into v_order from public.orders where id = v_link.order_id for update;
  select * into v_version from public.quote_versions where id = v_link.version_id;

  v_state := private.quote_link_state(v_link.id);
  if v_state <> 'aberta' then
    raise exception '%', case v_state
      when 'vencida' then 'Esta proposta venceu. Fale com a gráfica para receber uma nova.'
      when 'revisando' then 'A gráfica está revisando esta proposta. Aguarde a nova versão.'
      when 'substituida' then 'Esta proposta foi substituída por uma versão mais nova.'
      when 'aceita' then 'Esta proposta já foi aceita.'
      when 'cancelada' then 'Este orçamento foi cancelado.'
      else 'Esta proposta já foi fechada pela gráfica.'
    end using errcode = '23514';
  end if;
  if p_decision not in ('aceita', 'ajuste') then
    raise exception 'Resposta inválida.' using errcode = '22023';
  end if;
  if v_name is null or char_length(v_name) < 2 then
    raise exception 'Informe seu nome.' using errcode = '22023';
  end if;
  if p_decision = 'ajuste' and (v_comment is null or char_length(v_comment) < 3) then
    raise exception 'Conte o que precisa ajustar.' using errcode = '22023';
  end if;

  insert into public.quote_responses
    (organization_id, order_id, version_id, decision, comment, responder_name, ip, user_agent)
  values
    (v_link.organization_id, v_link.order_id, v_version.id, p_decision, left(v_comment, 2000),
     left(v_name, 120), p_ip, left(p_user_agent, 500));

  perform set_config('app.actor_label', 'Cliente', true);

  insert into public.order_events (organization_id, order_id, type, message, actor_id, actor_label)
  values (
    v_link.organization_id, v_link.order_id,
    case when p_decision = 'aceita' then 'proposta_aceita' else 'proposta_ajuste' end::public.order_event_type,
    case when p_decision = 'aceita'
      then 'Proposta v' || v_version.version || ' aceita por ' || left(v_name, 120)
           || coalesce(': ' || left(v_comment, 1500), '')
      else 'Proposta v' || v_version.version || ', ' || left(v_name, 120) || ' pediu ajuste: '
           || left(v_comment, 1500) end,
    null, 'Cliente'
  );

  if p_decision = 'aceita' then
    update public.orders
       set status = case when needs_art then 'aguardando_arte' else 'novo' end::public.order_status
     where id = v_link.order_id and status = 'orcamento';
    return 'aceita';
  end if;
  return 'aberta';
end;
$$;

revoke all on function public.quote_link_view(text) from public, anon, authenticated;
revoke all on function public.respond_quote(text, text, text, text, inet, text) from public, anon, authenticated;
grant execute on function public.quote_link_view(text) to service_role;
grant execute on function public.respond_quote(text, text, text, text, inet, text) to service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security: a equipe só lê; quem grava são as funções acima.
-- -----------------------------------------------------------------------------
alter table public.quote_versions enable row level security;
alter table public.quote_links enable row level security;
alter table public.quote_responses enable row level security;

-- Visitante (anon) não toca nas tabelas; o link do cliente passa pelo servidor.
revoke all on public.quote_versions, public.quote_links, public.quote_responses from anon;

create policy "Ler versões da proposta" on public.quote_versions for select to authenticated
  using ((select private.has_permission(organization_id, 'pedidos.ver')));
create policy "Ler links da proposta" on public.quote_links for select to authenticated
  using ((select private.has_permission(organization_id, 'pedidos.ver')));
create policy "Ler respostas da proposta" on public.quote_responses for select to authenticated
  using ((select private.has_permission(organization_id, 'pedidos.ver')));

-- A equipe vê na hora a resposta do cliente (Realtime respeita o RLS de leitura).
alter publication supabase_realtime add table public.quote_responses;
