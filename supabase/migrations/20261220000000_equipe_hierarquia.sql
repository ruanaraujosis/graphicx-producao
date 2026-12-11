-- Equipe: quem gerencia a equipe não altera nem desativa quem tem mais poder que ele.
-- Antes, um perfil com equipe.gerenciar (sem ser admin) podia rebaixar ou desativar o
-- Administrador. Mesma regra de canManageMember (src/lib/auth/organization.ts).
create or replace function private.guard_member_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.organization_roles;
  v_old_role public.organization_roles;
begin
  if v_uid is null then
    return new;
  end if;

  if tg_op = 'UPDATE'
     and (new.organization_id is distinct from old.organization_id
          or new.user_id is distinct from old.user_id) then
    raise exception 'Não é possível mover um vínculo para outra gráfica ou pessoa.' using errcode = '42501';
  end if;

  -- Quem não é admin só mexe em quem tem permissões contidas nas suas; o Administrador,
  -- só outro admin. Vale para trocar perfil e para desativar (o próprio vínculo segue a
  -- regra de baixo).
  if tg_op = 'UPDATE' and old.user_id <> v_uid and not private.is_platform_admin() then
    select * into v_old_role from public.organization_roles where id = old.role_id;
    if v_old_role.is_admin and not private.is_org_admin(old.organization_id) then
      raise exception 'Só um administrador pode alterar ou desativar outro administrador.'
        using errcode = '42501';
    end if;
    if not private.is_org_admin(old.organization_id)
       and not (private.expand_permissions(coalesce(v_old_role.permissions, '{}'))
                <@ private.actor_permissions(old.organization_id)) then
      raise exception 'Você não pode alterar quem tem permissões que você não tem.'
        using errcode = '42501';
    end if;
  end if;

  select * into v_role from public.organization_roles where id = new.role_id;
  if v_role.id is null or v_role.organization_id <> new.organization_id then
    raise exception 'Perfil inválido para esta gráfica.' using errcode = '42501';
  end if;

  if tg_op = 'INSERT' or new.role_id is distinct from old.role_id then
    if v_role.is_admin and not (private.is_org_admin(new.organization_id) or private.is_platform_admin()) then
      raise exception 'Só um administrador pode dar o perfil Administrador.' using errcode = '42501';
    end if;
    if not private.is_platform_admin()
       and not (private.expand_permissions(v_role.permissions) <@ private.actor_permissions(new.organization_id)) then
      raise exception 'Você não pode atribuir um perfil com mais permissões que o seu.' using errcode = '42501';
    end if;
  end if;

  -- Evita a gráfica ficar sem admin por engano: ninguém troca o próprio perfil ou se desativa.
  if tg_op = 'UPDATE' and old.user_id = v_uid
     and (new.role_id is distinct from old.role_id or not new.active)
     and not private.is_platform_admin() then
    raise exception 'Você não pode alterar o próprio perfil de acesso nem se desativar.' using errcode = '42501';
  end if;

  return new;
end;
$$;

-- Perfis: quem não é admin também não edita nem exclui um perfil com permissões que ele
-- não tem (antes podia tirar permissões do perfil Financeiro, por exemplo).
create or replace function private.guard_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid := coalesce(new.organization_id, old.organization_id);
  v_actor_role uuid;
begin
  -- Servidor (chave secreta) passa direto. Os perfis iniciais são criados pelo gatilho
  -- de "gráfica criada" (pg_trigger_depth > 1), inclusive o Administrador.
  if (select auth.uid()) is null or (tg_op = 'INSERT' and pg_trigger_depth() > 1) then
    return coalesce(new, old);
  end if;

  if tg_op in ('UPDATE', 'DELETE')
     and not (private.is_org_admin(v_org) or private.is_platform_admin())
     and not (private.expand_permissions(old.permissions) <@ private.actor_permissions(v_org)) then
    raise exception 'Você não pode alterar um perfil com permissões que o seu não tem.'
      using errcode = '42501';
  end if;

  if tg_op = 'DELETE' then
    if old.is_admin then
      raise exception 'O perfil Administrador não pode ser excluído.' using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.is_admin then
      raise exception 'O perfil Administrador não pode ser alterado.' using errcode = '42501';
    end if;
    if new.organization_id is distinct from old.organization_id then
      raise exception 'Um perfil não pode mudar de gráfica.' using errcode = '42501';
    end if;
  end if;

  if new.is_admin then
    raise exception 'Só existe um perfil Administrador por gráfica.' using errcode = '42501';
  end if;

  new.permissions := private.expand_permissions(new.permissions);

  -- Ninguém concede o que não tem (o SuperAdmin configura perfis pela plataforma).
  if not private.is_platform_admin()
     and not (new.permissions <@ private.actor_permissions(v_org)) then
    raise exception 'Você não pode liberar permissões que o seu perfil não tem.' using errcode = '42501';
  end if;

  -- Quem não é admin não edita o próprio perfil (evita se dar mais acesso).
  if tg_op = 'UPDATE' and not (private.is_org_admin(v_org) or private.is_platform_admin()) then
    select m.role_id into v_actor_role
    from public.organization_members m
    where m.organization_id = v_org and m.user_id = (select auth.uid());
    if v_actor_role = old.id then
      raise exception 'Você não pode alterar o perfil que você mesmo usa.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;
