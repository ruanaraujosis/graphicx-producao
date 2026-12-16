-- Descrição do perfil Financeiro sem sugerir emissão de nota pelo sistema (a nota é emitida
-- fora e só anexada ao pedido). Vale para as gráficas novas e para as que não mudaram o texto.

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
    (org, 'Atendimento', 'Pedidos, vendas, clientes, orçamentos e artes.',
      array['pedidos.gerenciar', 'vendas.gerenciar', 'artes.gerenciar', 'cadastros.gerenciar',
            'arquivos.gerenciar', 'pcp.ver', 'estoque.ver', 'expedicao.ver'],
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

update public.organization_roles
   set description = 'Contas a receber e a pagar, notas emitidas fora do sistema e relatórios.'
 where name = 'Financeiro'
   and not is_admin
   and description = 'Contas a receber e a pagar, NF-e e relatórios.';
