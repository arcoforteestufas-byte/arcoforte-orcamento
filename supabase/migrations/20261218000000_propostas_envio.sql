-- =====================================================================
-- Propostas: data de criação padronizada e registro de envio ao cliente
-- - Em alguns ambientes a tabela foi criada com "created_at" em vez de
--   "criado_em". O sistema procura "criado_em" e, sem ela, a ficha do lead
--   não mostrava a proposta gerada. Aqui a coluna é criada e preenchida.
-- - "enviada_em": quando o vendedor enviou a proposta ao cliente.
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

ALTER TABLE public.propostas ADD COLUMN IF NOT EXISTS criado_em TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE public.propostas ADD COLUMN IF NOT EXISTS enviada_em TIMESTAMPTZ;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'propostas' AND column_name = 'created_at') THEN
    EXECUTE 'UPDATE public.propostas SET criado_em = created_at WHERE created_at IS NOT NULL AND (criado_em IS NULL OR criado_em > created_at)';
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS propostas_orcamento_idx ON public.propostas (orcamento_id);
