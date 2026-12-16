-- "Reproduzir na TV": só quem configura a gráfica ou gerencia a produção troca a tela
-- das TVs (antes, qualquer pessoa da gráfica).

create or replace function public.tv_cast(p_device uuid, p_screen text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.tv_devices where id = p_device and revoked_at is null;
  if v_org is null or not (select private.is_member(v_org)) then
    raise exception 'TV não encontrada ou desligada.' using errcode = 'P0002';
  end if;
  if not private.has_any_permission(v_org, 'configuracoes.gerenciar', 'pcp.gerenciar') then
    raise exception 'Sem permissão para reproduzir na TV.' using errcode = '42501';
  end if;
  if p_screen is not null and p_screen !~ '^[a-z_]{2,20}$' then
    raise exception 'Tela inválida.' using errcode = '22023';
  end if;
  update public.tv_devices
  set cast_screen = p_screen,
      cast_at = now(),
      cast_by = (select p.full_name from public.profiles p where p.id = (select auth.uid()))
  where id = p_device;
end;
$$;

revoke all on function public.tv_cast(uuid, text) from public, anon;
grant execute on function public.tv_cast(uuid, text) to authenticated;
