-- Fila de webhooks e tokens da Shopee (revisão de 2026-12).

-- 1. Entregas presas: se a função morre depois de pegar a entrega, ela ficava em
--    "processando" até a faxina diária (que olhava a agenda, não a hora em que foi
--    pega). Agora cada claim solta as presas há mais de 10 minutos.
alter table public.webhook_deliveries add column claimed_at timestamptz;

create index webhook_deliveries_stuck_idx
  on public.webhook_deliveries ((coalesce(claimed_at, run_after)))
  where status = 'processando';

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
  -- Solta as presas (a função que as pegou morreu). Na 8ª tentativa, desiste.
  update public.webhook_deliveries d
     set status = case when d.attempts >= 8 then 'erro' else 'pendente' end,
         last_error = coalesce(d.last_error, 'A entrega foi interrompida.'),
         claimed_at = null
   where d.status = 'processando'
     and coalesce(d.claimed_at, d.run_after) < now() - interval '10 minutes';

  return query
  with picked as (
    select d.id from public.webhook_deliveries d
     where d.status = 'pendente' and d.run_after <= now()
     order by d.run_after
     limit greatest(1, least(p_limit, 50))
     for update skip locked
  )
  update public.webhook_deliveries d
     set status = 'processando', attempts = d.attempts + 1, claimed_at = now()
    from picked, public.webhook_endpoints e, public.webhook_secrets s
   where d.id = picked.id and e.id = d.endpoint_id and s.endpoint_id = d.endpoint_id
  returning d.id, d.endpoint_id, e.url, s.secret, d.event, d.event_id, d.payload, d.attempts;
end;
$$;

revoke all on function public.webhook_claim(integer) from public, anon, authenticated;
grant execute on function public.webhook_claim(integer) to service_role;

create or replace function private.webhook_cleanup()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.webhook_deliveries where created_at < now() - interval '30 days';
  delete from public.api_idempotency where created_at < now() - interval '7 days';
  update public.webhook_deliveries
     set status = case when attempts >= 8 then 'erro' else 'pendente' end, claimed_at = null
   where status = 'processando'
     and coalesce(claimed_at, run_after) < now() - interval '10 minutes';
$$;
revoke all on function private.webhook_cleanup() from public;

-- 2. Renovação do token da Shopee: a Shopee troca o refresh_token a cada renovação e
--    o antigo morre. Duas renovações ao mesmo tempo (fila, cron e ações) faziam a
--    segunda falhar e a loja aparecer como "autorização expirou". Uma trava curta
--    garante uma renovação por vez; quem não pega a trava espera e relê os tokens.
--    A trava fica numa tabela privada (sem auditoria: renovar não é alteração da loja).
create table private.marketplace_refresh_locks (
  shop_id uuid primary key references public.marketplace_shops (id) on delete cascade,
  locked_until timestamptz not null
);

create or replace function public.marketplace_refresh_lock(p_shop uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with locked as (
    insert into private.marketplace_refresh_locks as l (shop_id, locked_until)
    values (p_shop, now() + interval '30 seconds')
    on conflict (shop_id) do update set locked_until = excluded.locked_until
      where l.locked_until < now()
    returning 1
  )
  select exists (select 1 from locked);
$$;

create or replace function public.marketplace_refresh_unlock(p_shop uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.marketplace_refresh_locks where shop_id = p_shop;
$$;

revoke all on function public.marketplace_refresh_lock(uuid) from public, anon, authenticated;
revoke all on function public.marketplace_refresh_unlock(uuid) from public, anon, authenticated;
grant execute on function public.marketplace_refresh_lock(uuid) to service_role;
grant execute on function public.marketplace_refresh_unlock(uuid) to service_role;

create or replace function public.marketplace_save_tokens(
  p_shop uuid,
  p_access text,
  p_refresh text,
  p_access_expires timestamptz,
  p_refresh_expires timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.marketplace_shops;
begin
  select * into s from public.marketplace_shops where id = p_shop for update;
  if s.id is null then
    raise exception 'Loja não encontrada.' using errcode = 'P0002';
  end if;

  if s.access_token_secret_id is null then
    s.access_token_secret_id := vault.create_secret(p_access, 'marketplace_access_' || p_shop::text);
  else
    perform vault.update_secret(s.access_token_secret_id, p_access);
  end if;
  if s.refresh_token_secret_id is null then
    s.refresh_token_secret_id := vault.create_secret(p_refresh, 'marketplace_refresh_' || p_shop::text);
  else
    perform vault.update_secret(s.refresh_token_secret_id, p_refresh);
  end if;

  update public.marketplace_shops
  set access_token_secret_id = s.access_token_secret_id,
      refresh_token_secret_id = s.refresh_token_secret_id,
      access_expires_at = p_access_expires,
      refresh_expires_at = p_refresh_expires,
      status = 'conectada',
      last_error = null
  where id = p_shop;
  delete from private.marketplace_refresh_locks where shop_id = p_shop;
end;
$$;

revoke all on function public.marketplace_save_tokens(uuid, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.marketplace_save_tokens(uuid, text, text, timestamptz, timestamptz) to service_role;
