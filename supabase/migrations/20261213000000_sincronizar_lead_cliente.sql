-- =====================================================================
-- Informações repetidas ficam iguais em todo lugar
-- - Lead <-> cadastro do cliente: telefone, e-mail, cidade/UF e nome do contato.
--   Mudou num, muda no outro (e nos outros leads do mesmo cliente).
--   Ao ligar um cliente a um lead, o que estiver vazio de um lado é preenchido com o do outro.
-- - Lead <-> orçamentos do lead: cultura / uso da estufa.
-- Os gatilhos rodam no banco, então vale para qualquer tela que salve esses dados.
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

-- "Holambra / SP", "Anápolis - GO" -> cidade e UF
CREATE OR REPLACE FUNCTION public.af_cidade_de(p TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(btrim(CASE WHEN p ~ '[/-]\s*[A-Za-z]{2}\s*$' THEN regexp_replace(p, '\s*[/-]\s*[A-Za-z]{2}\s*$', '') ELSE p END), '')
$$;
CREATE OR REPLACE FUNCTION public.af_uf_de(p TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT upper(substring(p FROM '[/-]\s*([A-Za-z]{2})\s*$'))
$$;
CREATE OR REPLACE FUNCTION public.af_cidade_uf(c TEXT, u TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(concat_ws(' / ', NULLIF(btrim(c), ''), NULLIF(upper(btrim(u)), '')), '')
$$;

-- ---------------------------------------------------------------- acerto dos dados que já existem
-- (antes de criar os gatilhos, para um lead não sobrescrever o telefone de outro)
DROP TRIGGER IF EXISTS af_cliente_para_leads_trg ON public.clientes;
DROP TRIGGER IF EXISTS af_lead_para_cliente_trg ON public.crm_leads;
DROP TRIGGER IF EXISTS af_orcamento_cultura_trg ON public.orcamentos;
DROP TRIGGER IF EXISTS af_lead_cultura_trg ON public.crm_leads;
-- leads com cliente: completa o que está vazio de um lado com o do outro
UPDATE public.clientes c SET
  telefone  = COALESCE(NULLIF(btrim(c.telefone), ''), x.telefone),
  email     = COALESCE(NULLIF(btrim(c.email), ''), x.email),
  contato   = COALESCE(NULLIF(btrim(c.contato), ''), x.contato_nome),
  cidade_uf = COALESCE(NULLIF(btrim(c.cidade_uf), ''), public.af_cidade_uf(x.cidade, x.uf))
FROM (SELECT DISTINCT ON (cliente_id) cliente_id, NULLIF(btrim(telefone), '') telefone, NULLIF(btrim(email), '') email,
        NULLIF(btrim(contato_nome), '') contato_nome, cidade, uf
      FROM public.crm_leads WHERE cliente_id IS NOT NULL ORDER BY cliente_id, atualizado_em DESC) x
WHERE c.id = x.cliente_id;
UPDATE public.crm_leads l SET
  telefone     = COALESCE(NULLIF(btrim(l.telefone), ''), NULLIF(btrim(c.telefone), '')),
  email        = COALESCE(NULLIF(btrim(l.email), ''), NULLIF(btrim(c.email), '')),
  contato_nome = COALESCE(NULLIF(btrim(l.contato_nome), ''), NULLIF(btrim(c.contato), '')),
  cidade       = COALESCE(NULLIF(btrim(l.cidade), ''), public.af_cidade_de(c.cidade_uf)),
  uf           = COALESCE(NULLIF(btrim(l.uf), ''), public.af_uf_de(c.cidade_uf))
FROM public.clientes c WHERE c.id = l.cliente_id;
-- orçamentos de lead sem cultura recebem a do lead; leads sem cultura recebem a do orçamento
UPDATE public.orcamentos o SET cultura = l.cultura
FROM public.crm_leads l WHERE o.lead_id = l.id AND NULLIF(btrim(o.cultura), '') IS NULL AND NULLIF(btrim(l.cultura), '') IS NOT NULL;
UPDATE public.crm_leads l SET cultura = x.cultura
FROM (SELECT DISTINCT ON (lead_id) lead_id, cultura FROM public.orcamentos
      WHERE lead_id IS NOT NULL AND NULLIF(btrim(cultura), '') IS NOT NULL ORDER BY lead_id, criado_em DESC) x
WHERE l.id = x.lead_id AND NULLIF(btrim(l.cultura), '') IS NULL;

-- ---------------------------------------------------------------- cliente -> leads
CREATE OR REPLACE FUNCTION public.af_cliente_para_leads()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN RETURN NEW; END IF;
  UPDATE public.crm_leads l SET
    telefone     = CASE WHEN NEW.telefone IS DISTINCT FROM OLD.telefone THEN NEW.telefone ELSE l.telefone END,
    email        = CASE WHEN NEW.email IS DISTINCT FROM OLD.email THEN NEW.email ELSE l.email END,
    contato_nome = CASE WHEN NEW.contato IS DISTINCT FROM OLD.contato THEN NEW.contato ELSE l.contato_nome END,
    cidade       = CASE WHEN NEW.cidade_uf IS DISTINCT FROM OLD.cidade_uf THEN public.af_cidade_de(NEW.cidade_uf) ELSE l.cidade END,
    uf           = CASE WHEN NEW.cidade_uf IS DISTINCT FROM OLD.cidade_uf THEN COALESCE(public.af_uf_de(NEW.cidade_uf), l.uf) ELSE l.uf END
  WHERE l.cliente_id = NEW.id
    AND (NEW.telefone IS DISTINCT FROM OLD.telefone OR NEW.email IS DISTINCT FROM OLD.email
         OR NEW.contato IS DISTINCT FROM OLD.contato OR NEW.cidade_uf IS DISTINCT FROM OLD.cidade_uf);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_cliente_para_leads_trg ON public.clientes;
CREATE TRIGGER af_cliente_para_leads_trg AFTER UPDATE OF telefone, email, contato, cidade_uf ON public.clientes
  FOR EACH ROW EXECUTE FUNCTION public.af_cliente_para_leads();

-- ---------------------------------------------------------------- lead -> cliente (e outros leads do cliente)
CREATE OR REPLACE FUNCTION public.af_lead_para_cliente()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c RECORD;
BEGIN
  IF pg_trigger_depth() > 1 OR NEW.cliente_id IS NULL THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' OR NEW.cliente_id IS DISTINCT FROM OLD.cliente_id THEN
    -- cliente acabou de ser ligado: completa o que está vazio dos dois lados
    SELECT * INTO c FROM public.clientes WHERE id = NEW.cliente_id;
    IF NOT FOUND THEN RETURN NEW; END IF;
    UPDATE public.clientes SET
      telefone  = COALESCE(NULLIF(btrim(telefone), ''), NULLIF(btrim(NEW.telefone), '')),
      email     = COALESCE(NULLIF(btrim(email), ''), NULLIF(btrim(NEW.email), '')),
      contato   = COALESCE(NULLIF(btrim(contato), ''), NULLIF(btrim(NEW.contato_nome), '')),
      cidade_uf = COALESCE(NULLIF(btrim(cidade_uf), ''), public.af_cidade_uf(NEW.cidade, NEW.uf))
    WHERE id = NEW.cliente_id;
    UPDATE public.crm_leads SET
      telefone     = COALESCE(NULLIF(btrim(telefone), ''), NULLIF(btrim(c.telefone), '')),
      email        = COALESCE(NULLIF(btrim(email), ''), NULLIF(btrim(c.email), '')),
      contato_nome = COALESCE(NULLIF(btrim(contato_nome), ''), NULLIF(btrim(c.contato), '')),
      cidade       = COALESCE(NULLIF(btrim(cidade), ''), public.af_cidade_de(c.cidade_uf)),
      uf           = COALESCE(NULLIF(btrim(uf), ''), public.af_uf_de(c.cidade_uf))
    WHERE id = NEW.id;
    RETURN NEW;
  END IF;

  IF NEW.telefone IS DISTINCT FROM OLD.telefone OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.contato_nome IS DISTINCT FROM OLD.contato_nome OR NEW.cidade IS DISTINCT FROM OLD.cidade OR NEW.uf IS DISTINCT FROM OLD.uf THEN
    UPDATE public.clientes SET
      telefone  = CASE WHEN NEW.telefone IS DISTINCT FROM OLD.telefone THEN NEW.telefone ELSE telefone END,
      email     = CASE WHEN NEW.email IS DISTINCT FROM OLD.email THEN NEW.email ELSE email END,
      contato   = CASE WHEN NEW.contato_nome IS DISTINCT FROM OLD.contato_nome THEN NEW.contato_nome ELSE contato END,
      cidade_uf = CASE WHEN NEW.cidade IS DISTINCT FROM OLD.cidade OR NEW.uf IS DISTINCT FROM OLD.uf
                       THEN public.af_cidade_uf(NEW.cidade, NEW.uf) ELSE cidade_uf END
    WHERE id = NEW.cliente_id;
    -- outros leads do mesmo cliente
    UPDATE public.crm_leads SET
      telefone     = CASE WHEN NEW.telefone IS DISTINCT FROM OLD.telefone THEN NEW.telefone ELSE telefone END,
      email        = CASE WHEN NEW.email IS DISTINCT FROM OLD.email THEN NEW.email ELSE email END,
      contato_nome = CASE WHEN NEW.contato_nome IS DISTINCT FROM OLD.contato_nome THEN NEW.contato_nome ELSE contato_nome END,
      cidade       = CASE WHEN NEW.cidade IS DISTINCT FROM OLD.cidade THEN NEW.cidade ELSE cidade END,
      uf           = CASE WHEN NEW.uf IS DISTINCT FROM OLD.uf THEN NEW.uf ELSE uf END
    WHERE cliente_id = NEW.cliente_id AND id <> NEW.id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_lead_para_cliente_trg ON public.crm_leads;
CREATE TRIGGER af_lead_para_cliente_trg AFTER INSERT OR UPDATE OF telefone, email, contato_nome, cidade, uf, cliente_id ON public.crm_leads
  FOR EACH ROW EXECUTE FUNCTION public.af_lead_para_cliente();

-- ---------------------------------------------------------------- cultura: orçamento <-> lead
CREATE OR REPLACE FUNCTION public.af_orcamento_cultura_para_lead()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() > 1 OR NEW.lead_id IS NULL OR NULLIF(btrim(NEW.cultura), '') IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND NEW.cultura IS NOT DISTINCT FROM OLD.cultura THEN RETURN NEW; END IF;
  UPDATE public.crm_leads SET cultura = NEW.cultura WHERE id = NEW.lead_id AND cultura IS DISTINCT FROM NEW.cultura;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_orcamento_cultura_trg ON public.orcamentos;
CREATE TRIGGER af_orcamento_cultura_trg AFTER INSERT OR UPDATE OF cultura ON public.orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.af_orcamento_cultura_para_lead();

CREATE OR REPLACE FUNCTION public.af_lead_cultura_para_orcamentos()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF pg_trigger_depth() > 1 OR NEW.cultura IS NOT DISTINCT FROM OLD.cultura THEN RETURN NEW; END IF;
  -- só nos orçamentos que estavam vazios ou com a cultura antiga do lead
  UPDATE public.orcamentos SET cultura = NEW.cultura
  WHERE lead_id = NEW.id AND (NULLIF(btrim(cultura), '') IS NULL OR cultura IS NOT DISTINCT FROM OLD.cultura);
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS af_lead_cultura_trg ON public.crm_leads;
CREATE TRIGGER af_lead_cultura_trg AFTER UPDATE OF cultura ON public.crm_leads
  FOR EACH ROW EXECUTE FUNCTION public.af_lead_cultura_para_orcamentos();

