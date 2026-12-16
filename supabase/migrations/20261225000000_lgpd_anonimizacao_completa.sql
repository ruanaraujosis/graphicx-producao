-- LGPD: a anonimização do cliente passa a cobrir também propostas, observações dos pedidos,
-- contas avulsas com o nome do cliente e arquivos ligados a ele. Devolve os caminhos dos
-- arquivos removidos para a aplicação tirá-los do Storage.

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
  v_paths text[];
  c_name constant text := 'Cliente anonimizado';
  c_customer_keys constant text[] := array[
    'name', 'legal_name', 'document', 'email', 'phone', 'whatsapp',
    'cep', 'street', 'number', 'complement', 'district', 'city', 'state', 'notes'
  ];
  c_order_keys constant text[] := array['customer_name', 'customer_phone', 'notes', 'internal_notes'];
  c_account_keys constant text[] := array['customer_name', 'description', 'notes'];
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

  update public.customers
     set name = c_name, legal_name = null, document = null, email = null, phone = null,
         whatsapp = null, cep = null, street = null, number = null, complement = null,
         district = null, city = null, state = null, notes = null,
         active = false, anonymized_at = now()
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

  return v_paths;
end;
$$;

comment on function public.anonymize_customer(uuid) is
  'LGPD: remove os dados pessoais do cliente (cadastro, pedidos, propostas, contas, arquivos e auditoria). Devolve os caminhos dos arquivos removidos.';

revoke all on function public.anonymize_customer(uuid) from public, anon;
grant execute on function public.anonymize_customer(uuid) to authenticated;
