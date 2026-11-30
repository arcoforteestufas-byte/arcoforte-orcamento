-- =====================================================================
-- CRM v11: orçamento do lead
-- - O lead pode ter vários orçamentos (opções de tamanho). Um deles é escolhido como
--   "o orçamento do lead": é o que segue para proposta e contrato e dá o valor do negócio.
-- - crm_leads.orcamento_principal_id guarda essa escolha.
-- - Leads que já têm orçamentos: escolhe o orçamento ganho (se tiver) ou o mais recente.
-- Não mexe em produtos, regras ou parâmetros. Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

ALTER TABLE public.crm_leads
  ADD COLUMN IF NOT EXISTS orcamento_principal_id UUID REFERENCES public.orcamentos(id) ON DELETE SET NULL;

UPDATE public.crm_leads l
   SET orcamento_principal_id = coalesce(
         (SELECT o.id FROM public.orcamentos o WHERE o.id = l.orcamento_ganho_id AND o.lead_id = l.id),
         (SELECT o.id FROM public.orcamentos o WHERE o.lead_id = l.id ORDER BY o.criado_em DESC LIMIT 1))
 WHERE l.orcamento_principal_id IS NULL
   AND EXISTS (SELECT 1 FROM public.orcamentos o WHERE o.lead_id = l.id);

NOTIFY pgrst, 'reload schema';
