-- =====================================================================
-- Entregas: retirada na empresa (o cliente vem buscar)
-- - ent_retiradas: cada vez que o cliente (ou alguém por ele) leva material da empresa,
--   com quem levou, quando, e quais produtos e quantidades.
-- - Retirada de TUDO: a entrega fica "entregue" (marcada como retirada na empresa)
--   e sai da viagem, se estava programada.
-- - Retirada de PARTE: a lista de produtos da entrega passa a ser só o que falta
--   (e o peso é recalculado); a lista original fica guardada em itens_pedido.
--   Quando não falta mais nada, a entrega fica "entregue".
-- - Quem pode: Administrador, Logística e Expedição.
-- Pode ser rodado mais de uma vez sem estragar nada.
-- =====================================================================

ALTER TABLE public.ent_entregas ADD COLUMN IF NOT EXISTS itens_pedido JSONB;
ALTER TABLE public.ent_entregas ADD COLUMN IF NOT EXISTS retirada BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.ent_retiradas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entrega_id UUID NOT NULL REFERENCES public.ent_entregas(id) ON DELETE CASCADE,
  retirado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  quem_retirou TEXT NOT NULL,
  documento TEXT,
  itens JSONB NOT NULL DEFAULT '[]'::jsonb,   -- [{codigo, descricao, unidade, quantidade, pedido}]
  tudo BOOLEAN NOT NULL DEFAULT false,
  concluiu BOOLEAN NOT NULL DEFAULT false,      -- esta retirada fechou a entrega
  obs TEXT,
  registrado_por UUID DEFAULT auth.uid(),
  registrado_por_nome TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ent_retiradas_entrega_idx ON public.ent_retiradas (entrega_id);
CREATE INDEX IF NOT EXISTS ent_retiradas_data_idx ON public.ent_retiradas (retirado_em);

ALTER TABLE public.ent_retiradas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "ent retiradas leitura" ON public.ent_retiradas;
CREATE POLICY "ent retiradas leitura" ON public.ent_retiradas FOR SELECT USING (auth.uid() IS NOT NULL);
-- grava só pela função abaixo (SECURITY DEFINER)

-- p_itens (retirada parcial): [{indice, quantidade}] — índice na lista ATUAL de produtos da entrega
CREATE OR REPLACE FUNCTION public.ent_registrar_retirada(
  p_entrega UUID, p_tudo BOOLEAN, p_itens JSONB, p_quem TEXT, p_documento TEXT, p_quando TIMESTAMPTZ, p_obs TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  e public.ent_entregas%ROWTYPE;
  v_atual JSONB;
  v_resto JSONB := '[]'::jsonb;
  v_levou JSONB := '[]'::jsonb;
  v_item JSONB;
  v_i INT := 0;
  v_q NUMERIC;
  v_tem NUMERIC;
  v_pedidos JSONB := '{}'::jsonb;   -- índice -> quantidade pedida agora
  v_x JSONB;
  v_peso NUMERIC := 0;
  v_tem_peso BOOLEAN := false;
  v_concluiu BOOLEAN;
  v_quando TIMESTAMPTZ := coalesce(p_quando, now());
  v_nome TEXT;
BEGIN
  IF NOT (public.ent_pode_gerenciar() OR coalesce(auth.jwt() -> 'user_metadata' ->> 'cargo', '') = 'Expedição') THEN
    RETURN jsonb_build_object('erro', 'Sem permissão para registrar retirada.');
  END IF;
  IF coalesce(trim(p_quem), '') = '' THEN
    RETURN jsonb_build_object('erro', 'Informe quem retirou.');
  END IF;

  SELECT * INTO e FROM public.ent_entregas WHERE id = p_entrega FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('erro', 'Entrega não encontrada.'); END IF;
  IF e.status = 'cancelada' THEN RETURN jsonb_build_object('erro', 'Esta entrega está cancelada.'); END IF;
  IF e.status = 'entregue' THEN RETURN jsonb_build_object('erro', 'Esta entrega já foi concluída.'); END IF;

  v_atual := coalesce(e.itens, '[]'::jsonb);

  IF NOT p_tudo THEN
    IF jsonb_array_length(v_atual) = 0 THEN
      RETURN jsonb_build_object('erro', 'Esta entrega não tem lista de produtos. Registre a retirada de tudo.');
    END IF;
    FOR v_x IN SELECT * FROM jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) LOOP
      v_q := (v_x ->> 'quantidade')::numeric;
      IF v_q IS NOT NULL AND v_q > 0 THEN
        v_pedidos := v_pedidos || jsonb_build_object(v_x ->> 'indice', v_q);
      END IF;
    END LOOP;
    IF v_pedidos = '{}'::jsonb THEN
      RETURN jsonb_build_object('erro', 'Informe a quantidade de pelo menos um produto.');
    END IF;
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_atual) LOOP
    v_tem := coalesce((v_item ->> 'quantidade')::numeric, 0);
    v_q := CASE WHEN p_tudo THEN v_tem ELSE coalesce((v_pedidos ->> v_i::text)::numeric, 0) END;
    IF v_q > v_tem + 0.0001 THEN
      RETURN jsonb_build_object('erro', format('"%s": a quantidade levada (%s) é maior que a que falta entregar (%s).',
        v_item ->> 'descricao', v_q, v_tem));
    END IF;
    IF v_q > 0 THEN
      v_levou := v_levou || jsonb_build_array(jsonb_build_object(
        'pedido', v_item -> 'pedido', 'codigo', v_item -> 'codigo', 'descricao', v_item -> 'descricao',
        'unidade', v_item -> 'unidade', 'quantidade', v_q::float8));
    END IF;
    IF v_tem - v_q > 0.0001 THEN
      v_resto := v_resto || jsonb_build_array(jsonb_set(v_item, '{quantidade}', to_jsonb(round(v_tem - v_q, 4)::float8)));
      IF (v_item ->> 'peso_unit_kg') IS NOT NULL THEN
        v_peso := v_peso + (v_tem - v_q) * (v_item ->> 'peso_unit_kg')::numeric;
        v_tem_peso := true;
      END IF;
    END IF;
    v_i := v_i + 1;
  END LOOP;

  v_concluiu := p_tudo OR jsonb_array_length(v_resto) = 0;
  SELECT nome INTO v_nome FROM public.usuarios WHERE id = auth.uid();

  INSERT INTO public.ent_retiradas (entrega_id, retirado_em, quem_retirou, documento, itens, tudo, concluiu, obs, registrado_por_nome)
  VALUES (p_entrega, v_quando, trim(p_quem), nullif(trim(coalesce(p_documento, '')), ''), v_levou, p_tudo, v_concluiu,
          nullif(trim(coalesce(p_obs, '')), ''), coalesce(v_nome, auth.jwt() -> 'user_metadata' ->> 'nome'));

  UPDATE public.ent_entregas SET
    itens_pedido = coalesce(itens_pedido, v_atual),
    itens = CASE WHEN v_concluiu THEN coalesce(itens_pedido, v_atual) ELSE v_resto END,
    peso_kg = CASE WHEN v_concluiu OR jsonb_array_length(v_atual) = 0 THEN peso_kg
                   WHEN v_tem_peso THEN round(v_peso, 1) ELSE peso_kg END,
    status = CASE WHEN v_concluiu THEN 'entregue' ELSE status END,
    entregue_em = CASE WHEN v_concluiu THEN v_quando ELSE entregue_em END,
    retirada = CASE WHEN v_concluiu THEN true ELSE retirada END,
    -- retirou tudo antes de a viagem sair: a entrega sai da viagem
    viagem_id = CASE WHEN v_concluiu AND status IN ('a_programar', 'programada') THEN NULL ELSE viagem_id END
  WHERE id = p_entrega;

  RETURN jsonb_build_object('concluiu', v_concluiu, 'levou', jsonb_array_length(v_levou), 'falta', jsonb_array_length(v_resto));
END $$;
REVOKE ALL ON FUNCTION public.ent_registrar_retirada(UUID, BOOLEAN, JSONB, TEXT, TEXT, TIMESTAMPTZ, TEXT) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.ent_registrar_retirada(UUID, BOOLEAN, JSONB, TEXT, TEXT, TIMESTAMPTZ, TEXT) TO authenticated;
