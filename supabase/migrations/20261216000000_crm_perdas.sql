-- =====================================================================
-- CRM: registro das perdas
-- Quando um lead "no perfil" é marcado como Perdido, ele vai para o funil de Marketing
-- (nutrição) e volta a ficar em andamento. Com isso a data e o motivo da perda saíam do
-- cadastro do lead e os painéis não contavam a perda.
-- crm_lead_perdas guarda cada perda (gravada sozinha por gatilho quando o lead vira
-- "perdido"), com o motivo, quem perdeu e uma foto do lead naquele momento.
-- As perdas antigas são recuperadas do histórico do lead.
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.crm_lead_perdas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES public.crm_leads(id) ON DELETE CASCADE,
  perdido_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  funil_id UUID,
  etapa_id UUID,
  vendedor_id UUID,
  motivo_perda_id UUID,
  motivo_obs TEXT,
  fora_do_perfil BOOLEAN NOT NULL DEFAULT false,
  -- foto do lead na hora da perda (o lead pode mudar de dono e de funil depois)
  titulo TEXT,
  valor NUMERIC(14,2),
  origem_id UUID,
  cidade TEXT,
  uf TEXT,
  lead_criado_em TIMESTAMPTZ,
  usuario_id UUID DEFAULT auth.uid()
);
CREATE INDEX IF NOT EXISTS crm_lead_perdas_data_idx ON public.crm_lead_perdas (perdido_em);
CREATE INDEX IF NOT EXISTS crm_lead_perdas_lead_idx ON public.crm_lead_perdas (lead_id);

ALTER TABLE public.crm_lead_perdas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "crm perdas leitura" ON public.crm_lead_perdas;
-- vê quem vê o lead hoje e também quem perdeu (mesmo que o lead tenha ido para o Marketing)
CREATE POLICY "crm perdas leitura" ON public.crm_lead_perdas
  FOR SELECT USING (
    public.crm_is_admin()
    OR vendedor_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.crm_leads l WHERE l.id = lead_id AND public.crm_pode_ver_lead(l.funil_id, l.vendedor_id))
  );
-- só o gatilho grava (SECURITY DEFINER)

CREATE OR REPLACE FUNCTION public.crm_registra_perda_lead()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.status = 'perdido' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'perdido') THEN
    INSERT INTO public.crm_lead_perdas (
      lead_id, perdido_em, funil_id, etapa_id, vendedor_id, motivo_perda_id, motivo_obs, fora_do_perfil,
      titulo, valor, origem_id, cidade, uf, lead_criado_em)
    VALUES (
      NEW.id, COALESCE(NEW.perdido_em, now()), NEW.funil_id, NEW.etapa_id, NEW.vendedor_id, NEW.motivo_perda_id, NEW.motivo_perda_obs,
      COALESCE(NEW.motivo_perda_obs, '') ILIKE 'Fora do perfil%',
      NEW.titulo, NEW.valor_estimado, NEW.origem_id, NEW.cidade, NEW.uf, NEW.criado_em);
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS crm_lead_perdas_trg ON public.crm_leads;
CREATE TRIGGER crm_lead_perdas_trg
  AFTER INSERT OR UPDATE OF status ON public.crm_leads
  FOR EACH ROW EXECUTE FUNCTION public.crm_registra_perda_lead();

-- ---------------------------------------------------------------------
-- Perdas antigas
-- 1) leads que continuam perdidos: direto do cadastro
INSERT INTO public.crm_lead_perdas (lead_id, perdido_em, funil_id, etapa_id, vendedor_id, motivo_perda_id, motivo_obs, fora_do_perfil,
                                    titulo, valor, origem_id, cidade, uf, lead_criado_em, usuario_id)
SELECT l.id, COALESCE(l.perdido_em, l.atualizado_em, l.criado_em), l.funil_id, l.etapa_id, l.vendedor_id, l.motivo_perda_id, l.motivo_perda_obs,
       COALESCE(l.motivo_perda_obs, '') ILIKE 'Fora do perfil%' OR COALESCE((l.campos->>'fora_do_perfil')::boolean, false),
       l.titulo, l.valor_estimado, l.origem_id, l.cidade, l.uf, l.criado_em, NULL
FROM public.crm_leads l
WHERE l.status = 'perdido'
  AND NOT EXISTS (SELECT 1 FROM public.crm_lead_perdas p WHERE p.lead_id = l.id);

-- 2) perdas que foram para a nutrição: pelo registro "Lead PERDIDO" do histórico
--    (o motivo é reconhecido pelo nome escrito no texto)
INSERT INTO public.crm_lead_perdas (lead_id, perdido_em, funil_id, vendedor_id, motivo_perda_id, motivo_obs, fora_do_perfil,
                                    titulo, valor, origem_id, cidade, uf, lead_criado_em, usuario_id)
SELECT a.lead_id, a.criado_em,
       NULL,
       a.usuario_id,
       (SELECT m.id FROM public.crm_motivos_perda m WHERE a.descricao ILIKE '%— ' || m.nome || '%' ORDER BY length(m.nome) DESC LIMIT 1),
       NULLIF(regexp_replace(a.descricao, '^Lead PERDIDO( — FORA DO PERFIL \(não vai para nutrição\))?( — )?', ''), ''),
       a.descricao ILIKE '%FORA DO PERFIL%',
       l.titulo, l.valor_estimado, l.origem_id, l.cidade, l.uf, l.criado_em, a.usuario_id
FROM public.crm_lead_atividades a
JOIN public.crm_leads l ON l.id = a.lead_id
WHERE a.tipo = 'perdido'
  AND NOT EXISTS (SELECT 1 FROM public.crm_lead_perdas p
                   WHERE p.lead_id = a.lead_id AND p.perdido_em BETWEEN a.criado_em - interval '2 minutes' AND a.criado_em + interval '2 minutes');
