-- =====================================================================
-- CRM: rastreamento do lead
-- 1) crm_lead_historico: quem foi responsável pelo lead e por quanto tempo, e por quais
--    etapas/funis ele passou (gravado sozinho por gatilho a cada troca).
-- 2) crm_lead_atividades.direcao: 'entrada' quando foi o CLIENTE que respondeu ou chamou
--    (vazio = contato feito pela empresa). Dá o tempo que o cliente esperou resposta e a
--    taxa de resposta do cliente.
-- Os leads que já existem ganham um ponto de partida (responsável e etapa atuais).
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.crm_lead_historico (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.crm_leads(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('responsavel', 'etapa')),
  funil_id UUID,
  de_id UUID,
  para_id UUID,
  usuario_id UUID DEFAULT auth.uid(),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_lead_historico_lead_idx ON public.crm_lead_historico (lead_id, criado_em);

ALTER TABLE public.crm_lead_historico ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "crm historico leitura" ON public.crm_lead_historico;
CREATE POLICY "crm historico leitura" ON public.crm_lead_historico
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.crm_leads l WHERE l.id = lead_id AND public.crm_pode_ver_lead(l.funil_id, l.vendedor_id)));
-- só o gatilho grava (SECURITY DEFINER)

CREATE OR REPLACE FUNCTION public.crm_registra_historico_lead()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.crm_lead_historico (lead_id, tipo, funil_id, de_id, para_id, criado_em)
    VALUES (NEW.id, 'responsavel', NEW.funil_id, NULL, NEW.vendedor_id, COALESCE(NEW.criado_em, now())),
           (NEW.id, 'etapa', NEW.funil_id, NULL, NEW.etapa_id, COALESCE(NEW.criado_em, now()));
  ELSE
    IF NEW.vendedor_id IS DISTINCT FROM OLD.vendedor_id THEN
      INSERT INTO public.crm_lead_historico (lead_id, tipo, funil_id, de_id, para_id)
      VALUES (NEW.id, 'responsavel', NEW.funil_id, OLD.vendedor_id, NEW.vendedor_id);
    END IF;
    IF NEW.etapa_id IS DISTINCT FROM OLD.etapa_id THEN
      INSERT INTO public.crm_lead_historico (lead_id, tipo, funil_id, de_id, para_id)
      VALUES (NEW.id, 'etapa', NEW.funil_id, OLD.etapa_id, NEW.etapa_id);
    END IF;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS crm_lead_historico_trg ON public.crm_leads;
CREATE TRIGGER crm_lead_historico_trg
  AFTER INSERT OR UPDATE OF vendedor_id, etapa_id ON public.crm_leads
  FOR EACH ROW EXECUTE FUNCTION public.crm_registra_historico_lead();

-- ponto de partida dos leads que já existiam
INSERT INTO public.crm_lead_historico (lead_id, tipo, funil_id, de_id, para_id, usuario_id, criado_em)
SELECT l.id, 'responsavel', l.funil_id, NULL, l.vendedor_id, NULL, l.criado_em
FROM public.crm_leads l
WHERE NOT EXISTS (SELECT 1 FROM public.crm_lead_historico h WHERE h.lead_id = l.id AND h.tipo = 'responsavel');
INSERT INTO public.crm_lead_historico (lead_id, tipo, funil_id, de_id, para_id, usuario_id, criado_em)
SELECT l.id, 'etapa', l.funil_id, NULL, l.etapa_id, NULL, l.etapa_desde
FROM public.crm_leads l
WHERE NOT EXISTS (SELECT 1 FROM public.crm_lead_historico h WHERE h.lead_id = l.id AND h.tipo = 'etapa');

-- quem falou: vazio = empresa; 'entrada' = o cliente respondeu ou chamou
ALTER TABLE public.crm_lead_atividades ADD COLUMN IF NOT EXISTS direcao TEXT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'crm_lead_atividades_direcao_check') THEN
    ALTER TABLE public.crm_lead_atividades ADD CONSTRAINT crm_lead_atividades_direcao_check CHECK (direcao IS NULL OR direcao IN ('saida', 'entrada'));
  END IF;
END $$;
