-- =====================================================================
-- Tabelas de preços (importadas do Sensio)
-- - tabelas_precos: uma linha por tabela (ex.: "A VISTA", "CARTAO CREDITO 10X", "SUL A VISTA COM I.E").
-- - tabela_precos_itens: o preço de cada produto em cada tabela.
-- - A tabela marcada como padrão também grava o preço em produtos.preco_unitario,
--   então tudo que já usava o preço do produto continua funcionando.
-- - orcamentos.tabela_preco_id: tabela escolhida no orçamento.
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.tabelas_precos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  padrao BOOLEAN NOT NULL DEFAULT false,
  ativa BOOLEAN NOT NULL DEFAULT true,
  ordem INTEGER NOT NULL DEFAULT 0,
  qtd_itens INTEGER NOT NULL DEFAULT 0,
  arquivo TEXT,
  importada_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS tabelas_precos_nome_uk ON public.tabelas_precos (upper(trim(nome)));
-- só uma tabela padrão
CREATE UNIQUE INDEX IF NOT EXISTS tabelas_precos_padrao_uk ON public.tabelas_precos (padrao) WHERE padrao;

CREATE TABLE IF NOT EXISTS public.tabela_precos_itens (
  tabela_id UUID NOT NULL REFERENCES public.tabelas_precos(id) ON DELETE CASCADE,
  produto_codigo TEXT NOT NULL,
  preco NUMERIC(12,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (tabela_id, produto_codigo)
);

ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS tabela_preco_id UUID
  REFERENCES public.tabelas_precos(id) ON DELETE SET NULL;

ALTER TABLE public.tabelas_precos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tabela_precos_itens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tabelas precos leitura" ON public.tabelas_precos;
DROP POLICY IF EXISTS "tabelas precos admin" ON public.tabelas_precos;
CREATE POLICY "tabelas precos leitura" ON public.tabelas_precos FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "tabelas precos admin" ON public.tabelas_precos FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "tabela precos itens leitura" ON public.tabela_precos_itens;
DROP POLICY IF EXISTS "tabela precos itens admin" ON public.tabela_precos_itens;
CREATE POLICY "tabela precos itens leitura" ON public.tabela_precos_itens FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "tabela precos itens admin" ON public.tabela_precos_itens FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());
