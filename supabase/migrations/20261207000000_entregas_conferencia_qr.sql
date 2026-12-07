-- =====================================================================
-- Entregas: conferência da carga e da entrega pelo QR code das etiquetas
-- - Cada etiqueta impressa na Expedição tem um QR com: entrega, produto (posição na lista),
--   número da etiqueta e total de etiquetas daquele produto.
-- - O motorista lê as etiquetas pela página dele (sem login):
--     etapa 'carga'   = ao carregar o caminhão (confere se tudo da viagem subiu)
--     etapa 'entrega' = ao descarregar em cada cliente (confere se é daquele cliente)
-- - Etiqueta de entrega que não é desta viagem, ou de outro cliente na descarga, gera ALERTA.
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public.ent_leituras (
  entrega_id UUID NOT NULL REFERENCES public.ent_entregas(id) ON DELETE CASCADE,
  etapa TEXT NOT NULL CHECK (etapa IN ('carga', 'entrega')),
  item INT NOT NULL,
  etiqueta INT NOT NULL,
  total INT NOT NULL,
  viagem_id UUID REFERENCES public.ent_viagens(id) ON DELETE SET NULL,
  lido_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (entrega_id, etapa, item, etiqueta)
);
CREATE INDEX IF NOT EXISTS ent_leituras_viagem_idx ON public.ent_leituras (viagem_id);

ALTER TABLE public.ent_leituras ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ent leituras leitura" ON public.ent_leituras;
DROP POLICY IF EXISTS "ent leituras gerencia" ON public.ent_leituras;
CREATE POLICY "ent leituras leitura" ON public.ent_leituras FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY "ent leituras gerencia" ON public.ent_leituras FOR ALL
  USING (public.ent_pode_gerenciar()) WITH CHECK (public.ent_pode_gerenciar());

-- Leitura de uma etiqueta pelo motorista. p_alvo = cliente que ele está descarregando (etapa 'entrega').
CREATE OR REPLACE FUNCTION public.ent_motorista_ler(
  p_token TEXT, p_entrega UUID, p_item INT, p_etiqueta INT, p_total INT, p_etapa TEXT, p_alvo UUID DEFAULT NULL)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v public.ent_viagens%ROWTYPE;
  e public.ent_entregas%ROWTYPE;
  v_alvo TEXT;
  v_produto TEXT;
  v_n INT;
BEGIN
  IF p_token IS NULL OR length(p_token) < 32 THEN RETURN jsonb_build_object('tipo', 'erro', 'msg', 'Link inválido.'); END IF;
  SELECT * INTO v FROM public.ent_viagens WHERE token_motorista = p_token AND status NOT IN ('concluida', 'cancelada');
  IF NOT FOUND THEN RETURN jsonb_build_object('tipo', 'erro', 'msg', 'Link inválido ou viagem encerrada.'); END IF;
  IF p_etapa NOT IN ('carga', 'entrega') THEN RETURN jsonb_build_object('tipo', 'erro', 'msg', 'Etapa inválida.'); END IF;

  SELECT * INTO e FROM public.ent_entregas WHERE id = p_entrega;
  IF NOT FOUND THEN RETURN jsonb_build_object('tipo', 'erro', 'msg', 'Etiqueta não reconhecida (entrega não encontrada).'); END IF;
  v_produto := coalesce(e.itens -> p_item ->> 'descricao', '');

  IF e.viagem_id IS DISTINCT FROM v.id OR e.status = 'cancelada' THEN
    RETURN jsonb_build_object('tipo', 'alerta', 'destinatario', e.destinatario, 'produto', v_produto,
      'msg', format('ATENÇÃO: esta peça é de %s e NÃO é desta viagem.', e.destinatario));
  END IF;
  IF p_etapa = 'entrega' AND p_alvo IS NOT NULL AND p_alvo <> e.id THEN
    SELECT destinatario INTO v_alvo FROM public.ent_entregas WHERE id = p_alvo;
    RETURN jsonb_build_object('tipo', 'alerta', 'destinatario', e.destinatario, 'produto', v_produto,
      'msg', format('ATENÇÃO: esta peça é de %s, não de %s. Não descarregue.', e.destinatario, coalesce(v_alvo, 'este cliente')));
  END IF;
  IF p_item < 0 OR p_item >= coalesce(jsonb_array_length(e.itens), 0) OR p_etiqueta < 1 OR p_total < 1 OR p_etiqueta > p_total THEN
    RETURN jsonb_build_object('tipo', 'erro', 'msg', 'Etiqueta antiga ou de uma lista que mudou. Peça para reimprimir.');
  END IF;

  INSERT INTO public.ent_leituras (entrega_id, etapa, item, etiqueta, total, viagem_id)
  VALUES (e.id, p_etapa, p_item, p_etiqueta, p_total, v.id)
  ON CONFLICT (entrega_id, etapa, item, etiqueta) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;

  RETURN jsonb_build_object('tipo', CASE WHEN v_n = 0 THEN 'repetida' ELSE 'ok' END,
    'destinatario', e.destinatario, 'produto', v_produto, 'etiqueta', p_etiqueta, 'total', p_total,
    'msg', CASE WHEN v_n = 0 THEN 'Esta etiqueta já foi lida.' ELSE 'Lida.' END);
END $$;
REVOKE ALL ON FUNCTION public.ent_motorista_ler(TEXT, UUID, INT, INT, INT, TEXT, UUID) FROM public;
GRANT EXECUTE ON FUNCTION public.ent_motorista_ler(TEXT, UUID, INT, INT, INT, TEXT, UUID) TO anon, authenticated;

-- Roteiro do motorista agora traz também as etiquetas já lidas de cada entrega
CREATE OR REPLACE FUNCTION public.ent_motorista_roteiro(p_token TEXT)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v public.ent_viagens%ROWTYPE;
BEGIN
  IF p_token IS NULL OR length(p_token) < 32 THEN RETURN NULL; END IF;
  SELECT * INTO v FROM public.ent_viagens WHERE token_motorista = p_token;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'id', v.id, 'titulo', v.titulo, 'status', v.status,
    'saida_prevista', v.saida_prevista, 'retorno_previsto', v.retorno_previsto,
    'veiculo', (SELECT jsonb_build_object('placa', placa, 'descricao', descricao) FROM public.ent_veiculos WHERE id = v.veiculo_id),
    'motorista', (SELECT nome FROM public.ent_motoristas WHERE id = v.motorista_id),
    'entregas', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', e.id, 'ordem', e.ordem, 'destinatario', e.destinatario, 'telefone', e.telefone,
        'endereco', e.endereco, 'cidade', e.cidade, 'uf', e.uf, 'lat', e.lat, 'lng', e.lng,
        'chegada_prevista', e.chegada_prevista, 'status', e.status, 'entregue_em', e.entregue_em,
        'descricao_carga', e.descricao_carga, 'peso_kg', e.peso_kg, 'observacoes', e.observacoes,
        'itens', e.itens, 'pedido_erp', e.pedido_erp,
        'leituras', coalesce((SELECT jsonb_agg(jsonb_build_object('etapa', l.etapa, 'item', l.item, 'etiqueta', l.etiqueta, 'total', l.total))
                              FROM public.ent_leituras l WHERE l.entrega_id = e.id), '[]'::jsonb)
      ) ORDER BY e.ordem, e.chegada_prevista)
      FROM public.ent_entregas e WHERE e.viagem_id = v.id AND e.status <> 'cancelada'), '[]'::jsonb)
  );
END $$;
REVOKE ALL ON FUNCTION public.ent_motorista_roteiro(TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.ent_motorista_roteiro(TEXT) TO anon, authenticated;
