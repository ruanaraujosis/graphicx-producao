-- O link público da proposta grava last_access_at a cada visita (quote_link_view).
-- Com a auditoria em todo update, cada visita do cliente (ou de um robô de
-- pré-visualização) virava uma linha em audit_log. Agora a auditoria do link só
-- registra o que importa: criação, revogação, mudança de prazo e exclusão.

drop trigger if exists quote_links_audit on public.quote_links;

create trigger quote_links_audit
  after insert or delete or update of revoked_at, expires_at, token, version_id
  on public.quote_links
  for each row execute function private.audit_row_change();
