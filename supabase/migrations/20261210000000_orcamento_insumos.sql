-- =====================================================================
-- Dois tipos de orçamento
-- - estufa  : o orçamento de sempre (medidas da estufa → lista de materiais pelas regras)
-- - insumos : venda de itens avulsos (plástico filme, tela ou qualquer produto), o vendedor
--             escolhe os produtos e as quantidades
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS tipo TEXT NOT NULL DEFAULT 'estufa';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_tipo_check') THEN
    ALTER TABLE public.orcamentos ADD CONSTRAINT orcamentos_tipo_check CHECK (tipo IN ('estufa', 'insumos'));
  END IF;
END $$;

-- orçamentos de insumos salvos antes desta coluna existir (o tipo também fica em parametros_utilizados)
UPDATE public.orcamentos SET tipo = 'insumos'
WHERE tipo <> 'insumos' AND parametros_utilizados->>'tipo_orcamento' = 'insumos';
