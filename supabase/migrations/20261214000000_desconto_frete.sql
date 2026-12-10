-- =====================================================================
-- Desconto no frete (separado do desconto nos produtos)
-- Total para o cliente = itens - desconto + frete - desconto_frete + outras despesas
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS desconto_frete NUMERIC(12,2) NOT NULL DEFAULT 0;
