-- =====================================================================
-- CRM v12: data de entrega prevista no lead
-- - crm_leads.entrega_prevista: data em que o vendedor combinou entregar (pode ser antes do prazo final).
-- - O prazo final continua em crm_leads.prazo_entrega (data limite do contrato).
-- - Ao fechar a venda, a entrega criada usa a data prevista como "chegada prevista".
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

ALTER TABLE public.crm_leads ADD COLUMN IF NOT EXISTS entrega_prevista DATE;

NOTIFY pgrst, 'reload schema';
