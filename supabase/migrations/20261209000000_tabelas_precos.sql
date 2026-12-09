-- =====================================================================
-- Tabelas de preços (como no Sensio)
-- Cada tabela tem UMA margem, aplicada sobre o preço de venda do produto
-- (produtos.preco_unitario):  preço na tabela = preço de venda × (1 + margem/100)
-- Ex.: A VISTA com margem 3%  →  R$ 105,00 vira R$ 108,15.
-- Margem negativa = desconto.
-- orcamentos.tabela_preco_id / tabela_preco_margem: tabela e margem usadas no orçamento.
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.tabelas_precos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  margem NUMERIC(7,3) NOT NULL DEFAULT 0,
  padrao BOOLEAN NOT NULL DEFAULT false,
  ativa BOOLEAN NOT NULL DEFAULT true,
  ordem INTEGER NOT NULL DEFAULT 0,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.tabelas_precos ADD COLUMN IF NOT EXISTS margem NUMERIC(7,3) NOT NULL DEFAULT 0;
ALTER TABLE public.tabelas_precos ADD COLUMN IF NOT EXISTS atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now();
-- colunas da primeira versão (importação item a item), não usadas mais
ALTER TABLE public.tabelas_precos DROP COLUMN IF EXISTS qtd_itens;
ALTER TABLE public.tabelas_precos DROP COLUMN IF EXISTS arquivo;
ALTER TABLE public.tabelas_precos DROP COLUMN IF EXISTS importada_em;
DROP TABLE IF EXISTS public.tabela_precos_itens;

CREATE UNIQUE INDEX IF NOT EXISTS tabelas_precos_nome_uk ON public.tabelas_precos (upper(trim(nome)));
CREATE UNIQUE INDEX IF NOT EXISTS tabelas_precos_padrao_uk ON public.tabelas_precos (padrao) WHERE padrao;

ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS tabela_preco_id UUID
  REFERENCES public.tabelas_precos(id) ON DELETE SET NULL;
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS tabela_preco_margem NUMERIC(7,3);

ALTER TABLE public.tabelas_precos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tabelas precos leitura" ON public.tabelas_precos;
DROP POLICY IF EXISTS "tabelas precos admin" ON public.tabelas_precos;
CREATE POLICY "tabelas precos leitura" ON public.tabelas_precos FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "tabelas precos admin" ON public.tabelas_precos FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Tabelas que já existem no Sensio (margem = 0 onde ainda não sabemos; ajuste na tela)
INSERT INTO public.tabelas_precos (nome, margem, padrao, ordem) VALUES
  ('A VISTA', 3, true, 0),
  ('50% ENT+ 6X BOLETOS', 0, false, 1),
  ('ENTRADA 50% +2X BOLETO 30/60 DIAS', 0, false, 2),
  ('CARTAO CREDITO 3X', 0, false, 3),
  ('CARTAO CREDITO 6X', 0, false, 4),
  ('CARTAO CREDITO 10X', 0, false, 5),
  ('CARTAO CREDITO 12 X', 0, false, 6),
  ('CARTAO CREDITO 18X', 0, false, 7),
  ('SUDESTE A VISTA COM I.E', 0, false, 8),
  ('SUL A VISTA COM I.E', 0, false, 9),
  ('TABELA A VISTA I.E NORTE NORDESTE E CENTRO OESTE', 0, false, 10)
ON CONFLICT DO NOTHING;
