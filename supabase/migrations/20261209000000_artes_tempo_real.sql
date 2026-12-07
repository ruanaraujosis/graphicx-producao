-- Artes em tempo real: a equipe vê na hora o que o cliente envia ou responde,
-- e o link do cliente descobre sozinho quando chega uma prova nova.

-- Equipe (logada): Realtime respeita o RLS de leitura de cada tabela.
alter publication supabase_realtime add table public.art_files;
alter publication supabase_realtime add table public.art_versions;
alter publication supabase_realtime add table public.art_reviews;

-- Cliente (sem login): o link consulta de tempos em tempos uma "assinatura" do
-- estado do pedido. Não grava nada (nem o último acesso) e não devolve dados
-- pessoais: só o status, a prova pendente e contadores.
create or replace function public.art_link_state(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', o.status,
    'pending_version', (
      select v.id from public.art_versions v
      where v.order_id = l.order_id and v.status = 'pendente'
      order by v.version desc limit 1
    ),
    'stamp', concat_ws('|',
      o.status,
      (select count(*) || ':' || coalesce(max(greatest(v.created_at, v.reviewed_at))::text, '')
         from public.art_versions v where v.order_id = l.order_id),
      (select count(*) from public.art_reviews r where r.order_id = l.order_id),
      (select count(*) from public.art_files f where f.order_id = l.order_id)
    )
  )
  from public.art_links l
  join public.orders o on o.id = l.order_id
  where l.token = p_token
    and l.revoked_at is null
    and l.expires_at > now();
$$;

comment on function public.art_link_state(text) is
  'Estado resumido do pedido de um link de arte, para o link do cliente se atualizar sozinho.';

revoke all on function public.art_link_state(text) from public, anon, authenticated;
grant execute on function public.art_link_state(text) to service_role;
