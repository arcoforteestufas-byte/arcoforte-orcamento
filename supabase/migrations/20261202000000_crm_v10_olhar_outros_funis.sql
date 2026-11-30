-- =====================================================================
-- CRM v10: olhar os outros funis (só leitura)
-- - Vendedor e SDR trabalham no funil da função deles e podem OLHAR os outros funis.
-- - Vendedor: passa a ver (só ver) os leads dos funis que NÃO são de vendas (Marketing, SDR).
--   No funil de vendas continua vendo só os próprios leads (ou todos, se o admin liberou).
-- - SDR: passa a ver (só ver) os leads de todos os funis que ele acessa, inclusive o de vendas.
-- - Só LEITURA: as regras de editar não mudam. O sistema também bloqueia a edição nesses funis.
-- - Também libera ver o histórico e as tarefas desses leads (sem poder criar nem mudar).
-- Estas políticas SOMAM às que já existem. Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

-- funil de vendas (permite Ganho) ou filho dele (Follow-up)
CREATE OR REPLACE FUNCTION public.crm_funil_de_vendas(p_funil UUID)
RETURNS BOOLEAN LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r BOOLEAN;
BEGIN
  SELECT permite_ganho INTO r FROM public.crm_funis WHERE id = p_funil;
  IF coalesce(r, false) THEN RETURN true; END IF;
  -- Follow-up (coluna funil_pai_id do SQL v9; se ainda não existir, considera que não é filho)
  BEGIN
    EXECUTE 'SELECT coalesce(pa.permite_ganho, false) FROM public.crm_funis f JOIN public.crm_funis pa ON pa.id = f.funil_pai_id WHERE f.id = $1'
      INTO r USING p_funil;
  EXCEPTION WHEN undefined_column THEN r := false;
  END;
  RETURN coalesce(r, false);
END $$;

-- pode OLHAR o lead (além das regras normais de ver)
CREATE OR REPLACE FUNCTION public.crm_pode_olhar_lead(p_funil UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.crm_acessa_funil(p_funil) AND (
       coalesce(auth.jwt() -> 'user_metadata' ->> 'cargo', '') = 'SDR'
    OR (public.crm_eh_vendedor() AND NOT public.crm_funil_de_vendas(p_funil)))
$$;

DROP POLICY IF EXISTS "crm olhar outros funis" ON public.crm_leads;
CREATE POLICY "crm olhar outros funis" ON public.crm_leads
  FOR SELECT USING (public.crm_pode_olhar_lead(funil_id));

DROP POLICY IF EXISTS "crm olhar atividades outros funis" ON public.crm_lead_atividades;
CREATE POLICY "crm olhar atividades outros funis" ON public.crm_lead_atividades
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.crm_leads l WHERE l.id = lead_id AND public.crm_pode_olhar_lead(l.funil_id)));

DROP POLICY IF EXISTS "crm olhar tarefas outros funis" ON public.crm_lead_tarefas;
CREATE POLICY "crm olhar tarefas outros funis" ON public.crm_lead_tarefas
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.crm_leads l WHERE l.id = lead_id AND public.crm_pode_olhar_lead(l.funil_id)));

NOTIFY pgrst, 'reload schema';
