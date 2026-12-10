-- =============================================================================
-- Orçamentos com proposta e aceite do cliente (parte 1: valores do enum)
--   Arquivo próprio: valor novo de enum não pode ser usado na mesma transação.
--   ⚠️ Não dá para remover estes valores depois.
-- =============================================================================
alter type public.order_event_type add value if not exists 'proposta_enviada';
alter type public.order_event_type add value if not exists 'proposta_aceita';
alter type public.order_event_type add value if not exists 'proposta_ajuste';
