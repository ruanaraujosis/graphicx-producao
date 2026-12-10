-- O responsável da OS continua o mesmo quando a OS muda de etapa (decisão do usuário em 2026-12-08).
-- Antes ele era apagado na troca de etapa. Só muda quando alguém designa outra pessoa ou assume.

create or replace function private.orders_assignee_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id)
     and not exists (select 1 from public.organization_members m
                     where m.organization_id = new.organization_id
                       and m.user_id = new.assignee_id) then
    raise exception 'O responsável precisa ser da equipe da gráfica.' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- A troca de etapa não mexe mais no responsável: o gatilho só precisa olhar o próprio campo.
drop trigger if exists orders_assignee_guard on public.orders;
create trigger orders_assignee_guard
  before insert or update of assignee_id on public.orders
  for each row execute function private.orders_assignee_guard();

-- Toda troca de responsável vai para a linha do tempo, inclusive quando alguém tira o responsável.
create or replace function private.orders_assignee_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.assignee_id is distinct from old.assignee_id then
    insert into public.order_events
      (organization_id, order_id, type, to_status, subject_id, actor_id)
    values
      (new.organization_id, new.id, 'responsavel', new.status, new.assignee_id, (select auth.uid()));
  end if;
  return null;
end;
$$;
