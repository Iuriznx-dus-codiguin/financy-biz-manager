-- Fase 2 (Tarefa 3): backfill dos aportes das metas anteriores à migração, como postgres (a migração chama a
-- mesma função; aqui ela roda de novo sobre metas gravadas como antes, com valor_atual e sem aportes).
DO $$
DECLARE
  v_a_uid constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_antiga uuid;
  v_futura uuid;
  v_zerada uuid;
  v_sem_perfil uuid;
  v_m public.metas;
  v_a public.metas_aportes;
BEGIN
  -- como antes: valor_atual gravado direto e nenhum aporte (o gatilho de ajuste ainda não existia). O gatilho calcula progresso e status, mas não mexe em valor_atual.
  -- 01:30 UTC de 10/03 ainda é 09/03 em São Paulo.
  ALTER TABLE public.metas DISABLE TRIGGER ajustar_aportes_da_meta;
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, valor_atual, prazo, categoria, created_at)
  VALUES (v_a_uid, v_dash, 'Carro', 1000, 250, '2099-01-01', 'Financeira', '2026-03-10 01:30:00+00')
  RETURNING * INTO v_m;
  IF v_m.valor_atual <> 250 OR v_m.progresso <> 25 OR v_m.status <> 'em_andamento' THEN
    RAISE EXCEPTION 'FALHA: meta antiga atual=% progresso=% status=%', v_m.valor_atual, v_m.progresso, v_m.status;
  END IF;
  v_antiga := v_m.id;
  -- criada "no futuro" (relógio adiantado): o aporte fica com a data de hoje
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, valor_atual, prazo, categoria, created_at)
  VALUES (v_a_uid, v_dash, 'Moto', 500, 100, '2099-01-01', 'Financeira', now() + interval '3 days')
  RETURNING id INTO v_futura;
  -- sem valor guardado: nenhum aporte
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, valor_atual, prazo, categoria)
  VALUES (v_a_uid, v_dash, 'Bike', 500, 0, '2099-01-01', 'Financeira') RETURNING id INTO v_zerada;
  -- perfil que não existe mais (metas.dashboard_id não tem FK): fica de fora e mantém o valor
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, valor_atual, prazo, categoria)
  VALUES (v_a_uid, 'ffffffff-1111-0000-0000-000000000009', 'Órfã', 500, 80, '2099-01-01', 'Financeira')
  RETURNING id INTO v_sem_perfil;

  PERFORM public._backfill_aportes_metas();

  SELECT * INTO v_a FROM public.metas_aportes WHERE meta_id = v_antiga;
  IF v_a.id IS NULL OR v_a.valor <> 250 OR v_a.data <> '2026-03-09' OR v_a.user_id <> v_a_uid
     OR v_a.dashboard_id <> v_dash OR v_a.transferencia_id IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: aporte do backfill %', row_to_json(v_a);
  END IF;
  SELECT * INTO v_m FROM public.metas WHERE id = v_antiga;
  IF v_m.valor_atual <> 250 OR v_m.progresso <> 25 THEN
    RAISE EXCEPTION 'FALHA: backfill mudou a meta antiga atual=% progresso=%', v_m.valor_atual, v_m.progresso;
  END IF;
  IF (SELECT data FROM public.metas_aportes WHERE meta_id = v_futura) IS DISTINCT FROM public.hoje_brasil() THEN
    RAISE EXCEPTION 'FALHA: aporte de meta criada no futuro com data %',
      (SELECT data FROM public.metas_aportes WHERE meta_id = v_futura);
  END IF;
  IF EXISTS (SELECT 1 FROM public.metas_aportes WHERE meta_id IN (v_zerada, v_sem_perfil)) THEN
    RAISE EXCEPTION 'FALHA: backfill criou aporte para meta zerada ou sem perfil';
  END IF;
  IF (SELECT valor_atual FROM public.metas WHERE id = v_sem_perfil) <> 80 THEN
    RAISE EXCEPTION 'FALHA: meta sem perfil perdeu o valor';
  END IF;

  -- reaplicar não duplica
  IF public._backfill_aportes_metas() <> 0 THEN
    RAISE EXCEPTION 'FALHA: o backfill reaplicado criou aportes';
  END IF;
  IF (SELECT count(*) FROM public.metas_aportes WHERE meta_id = v_antiga) <> 1
     OR (SELECT valor_atual FROM public.metas WHERE id = v_antiga) <> 250 THEN
    RAISE EXCEPTION 'FALHA: o backfill reaplicado mexeu na meta antiga';
  END IF;
END $$;

-- Valor que arredonda para fora da faixa (ou para zero): o backfill pula a meta em vez de abortar a migração.
ALTER TABLE public.metas DISABLE TRIGGER ajustar_aportes_da_meta;
INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, valor_atual, prazo, categoria) VALUES
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Gigante', 1000, 99999999.999,
   '2099-01-01', 'Financeira'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'Poeira', 1000, 0.004,
   '2099-01-01', 'Financeira');
ALTER TABLE public.metas ENABLE TRIGGER ajustar_aportes_da_meta;
DO $$
BEGIN
  IF public._backfill_aportes_metas() <> 0
     OR EXISTS (SELECT 1 FROM public.metas_aportes a JOIN public.metas m ON m.id = a.meta_id
                WHERE m.titulo IN ('Gigante', 'Poeira')) THEN
    RAISE EXCEPTION 'FALHA: backfill de valor fora da faixa';
  END IF;
END $$;
