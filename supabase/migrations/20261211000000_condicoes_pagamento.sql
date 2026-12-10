-- =====================================================================
-- Condições de pagamento do orçamento (várias formas no mesmo orçamento)
-- Ex.: metade no PIX + restante em 6x no cartão de crédito.
-- condicoes_pagamento guarda as partes (forma, valor, parcelas...); forma_pagamento
-- continua com o texto pronto (é o que vai para a proposta e o PDF).
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS condicoes_pagamento JSONB;
