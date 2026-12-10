-- =====================================================================
-- Valor do lead = total para o cliente do orçamento
-- (itens - desconto nos produtos + frete - desconto no frete + outras despesas)
-- - Lead em aberto: valor do negócio = total do orçamento do lead (o escolhido, ou o único).
-- - Lead ganho: valor fechado = soma dos totais dos orçamentos fechados (Aprovado).
-- Atualiza sozinho sempre que o orçamento muda (itens, desconto, frete, despesas ou status),
-- em qualquer tela. Acerta os leads que já existem.
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================
ALTER TABLE public.orcamentos ADD COLUMN IF NOT EXISTS desconto_frete NUMERIC(12,2) NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.af_total_orcamento(o public.orcamentos) RETURNS NUMERIC LANGUAGE sql STABLE AS $$
  SELECT round(COALESCE(o.valor_total, 0) - COALESCE(o.desconto, 0)
    + GREATEST(0, COALESCE(o.frete, 0) - COALESCE(o.desconto_frete, 0))
    + COALESCE(o.outras_despesas, 0), 2)
$$;

CREATE OR REPLACE FUNCTION public.af_recalcular_valor_lead(p_lead UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE l RECORD; v NUMERIC; n INT;
BEGIN
  SELECT id, status, orcamento_principal_id INTO l FROM public.crm_leads WHERE id = p_lead;
  IF NOT FOUND THEN RETURN; END IF;
  IF l.status = 'ganho' THEN
    SELECT sum(public.af_total_orcamento(o)), count(*) INTO v, n FROM public.orcamentos o WHERE o.lead_id = p_lead AND o.status = 'Aprovado';
    IF n > 0 THEN UPDATE public.crm_leads SET valor_fechado = v WHERE id = p_lead AND valor_fechado IS DISTINCT FROM v; END IF;
  ELSIF l.status = 'aberto' THEN
    IF l.orcamento_principal_id IS NOT NULL THEN
      SELECT public.af_total_orcamento(o) INTO v FROM public.orcamentos o WHERE o.id = l.orcamento_principal_id;
    ELSE
      SELECT count(*) INTO n FROM public.orcamentos o WHERE o.lead_id = p_lead AND o.status <> 'Perdido';
      IF n = 1 THEN SELECT public.af_total_orcamento(o) INTO v FROM public.orcamentos o WHERE o.lead_id = p_lead AND o.status <> 'Perdido'; END IF;
    END IF;
    IF v IS NOT NULL AND v > 0 THEN UPDATE public.crm_leads SET valor_estimado = v WHERE id = p_lead AND valor_estimado IS DISTINCT FROM v; END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.af_orcamento_valor_para_lead() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.lead_id IS NOT NULL THEN PERFORM public.af_recalcular_valor_lead(NEW.lead_id); END IF;
  IF TG_OP = 'UPDATE' AND OLD.lead_id IS NOT NULL AND OLD.lead_id IS DISTINCT FROM NEW.lead_id THEN PERFORM public.af_recalcular_valor_lead(OLD.lead_id); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_orcamento_valor_trg ON public.orcamentos;
CREATE TRIGGER af_orcamento_valor_trg
  AFTER INSERT OR UPDATE OF valor_total, desconto, frete, desconto_frete, outras_despesas, status, lead_id ON public.orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_orcamento_valor_para_lead();

-- trocou o orçamento escolhido do lead, ou ganhou: recalcula
CREATE OR REPLACE FUNCTION public.af_lead_recalcula_valor() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  PERFORM public.af_recalcular_valor_lead(NEW.id);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_lead_recalcula_valor_trg ON public.crm_leads;
CREATE TRIGGER af_lead_recalcula_valor_trg
  AFTER UPDATE OF orcamento_principal_id, status ON public.crm_leads
  FOR EACH ROW EXECUTE FUNCTION public.af_lead_recalcula_valor();

-- acerta os leads que já existem
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT DISTINCT lead_id FROM public.orcamentos WHERE lead_id IS NOT NULL LOOP
    PERFORM public.af_recalcular_valor_lead(r.lead_id);
  END LOOP;
END $$;
