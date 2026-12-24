-- Fase 3 (Tarefa 4): parâmetros fiscais, perfil fiscal, grupo da DRE das categorias e perfil fiscal no onboarding,
-- como os roles da API. Do seed: A = pessoal ativo (perfil com receita), B = aguardando pagamento (perfil
-- empresarial vazio), C = empresarial ativo, D = desenvolvedor sem perfil; ninguém tem onboarding_data.

-- anon não acessa as tabelas novas
SET ROLE anon;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['parametros_fiscais', 'perfil_fiscal'] LOOP
    BEGIN
      EXECUTE format('SELECT 1 FROM public.%I', t);
      RAISE EXCEPTION 'FALHA: anon leu %', t;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
END $$;
RESET ROLE;

-- C (empresarial, ativo): lê os parâmetros e não grava neles
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$
DECLARE v_n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.parametros_fiscais WHERE chave = 'mei_teto') THEN
    RAISE EXCEPTION 'FALHA: usuário não lê os parâmetros fiscais';
  END IF;
  BEGIN
    INSERT INTO public.parametros_fiscais (chave, vigencia_inicio, valor, fonte)
    VALUES ('fator_r', '2030-01-01', '{"meta":0.01}', 'intruso');
    RAISE EXCEPTION 'FALHA: usuário comum inseriu parâmetro';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.parametros_fiscais SET valor = '{"meta":0.01}' WHERE chave = 'fator_r';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: usuário comum alterou % parâmetros', v_n; END IF;
  DELETE FROM public.parametros_fiscais;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: usuário comum apagou % parâmetros', v_n; END IF;
END $$;

-- C: grava, lê e altera o perfil fiscal do próprio perfil empresarial; combinações inválidas são recusadas
DO $$
DECLARE
  v_dash constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  v_p public.perfil_fiscal;
  v_ruim text;
BEGIN
  INSERT INTO public.perfil_fiscal (dashboard_id, user_id, regime, atividade_mei, uf, inicio_atividade)
  VALUES (v_dash, auth.uid(), 'mei', 'servicos', 'MG', '2026-04-10');
  UPDATE public.perfil_fiscal SET regime = 'simples', atividade_mei = NULL, anexo_simples = 'III'
  WHERE dashboard_id = v_dash RETURNING * INTO v_p;
  IF v_p.regime IS DISTINCT FROM 'simples' OR v_p.anexo_simples <> 'III' OR v_p.uf <> 'MG' THEN
    RAISE EXCEPTION 'FALHA: perfil fiscal do dono %', row_to_json(v_p);
  END IF;

  FOREACH v_ruim IN ARRAY ARRAY[
    $q$regime = 'mei', anexo_simples = 'III'$q$,
    $q$atividade_mei = 'servicos'$q$,
    $q$regime = 'lucro', anexo_simples = NULL$q$,
    $q$anexo_simples = 'VI'$q$,
    $q$regime = 'mei', anexo_simples = NULL, atividade_mei = 'industria'$q$,
    $q$uf = 'sp'$q$,
    $q$uf = 'SPP'$q$
  ] LOOP
    BEGIN
      EXECUTE format('UPDATE public.perfil_fiscal SET %s WHERE dashboard_id = %L', v_ruim, v_dash);
      RAISE EXCEPTION 'FALHA: perfil fiscal aceitou %', v_ruim;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
END $$;

-- C: grupo da DRE conforme o tipo da categoria
DO $$
DECLARE
  v_dash constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('Anúncios', 'despesa', 'marketing', true),
    ('Sem grupo', 'despesa', NULL, true),
    ('Consultoria', 'receita', 'receita_bruta', true),
    ('Rendimentos', 'receita', 'financeiro', true),
    ('Aporte', 'receita', 'abaixo_da_linha', true),
    ('Mista', 'ambos', 'pessoal', true),
    ('Errada 1', 'despesa', 'receita_bruta', false),
    ('Errada 2', 'receita', 'marketing', false),
    ('Errada 3', 'ambos', 'receita_bruta', false),
    ('Errada 4', 'despesa', 'nao_classificado', false),
    ('Errada 5', 'receita', 'nao_classificado', false),
    ('Errada 6', 'despesa', 'xyz', false)
  ) AS casos(nome, tipo, grupo, aceito) LOOP
    BEGIN
      INSERT INTO public.categorias_personalizadas (user_id, dashboard_id, nome, tipo, grupo_dre)
      VALUES (auth.uid(), v_dash, r.nome, r.tipo, r.grupo);
      IF NOT r.aceito THEN RAISE EXCEPTION 'FALHA: categoria % aceitou o grupo %', r.tipo, r.grupo; END IF;
    EXCEPTION WHEN check_violation THEN
      IF r.aceito THEN RAISE EXCEPTION 'FALHA: categoria % recusou o grupo %', r.tipo, r.grupo; END IF;
    END;
  END LOOP;
END $$;

-- A (pessoal, ativo): não vê o perfil fiscal de C, não grava no de C nem num perfil pessoal
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
DO $$
DECLARE v_n integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.perfil_fiscal) THEN RAISE EXCEPTION 'FALHA: A vê o perfil fiscal de C'; END IF;
  UPDATE public.perfil_fiscal SET uf = 'RJ';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: A alterou o perfil fiscal de C'; END IF;
  BEGIN
    INSERT INTO public.perfil_fiscal (dashboard_id, user_id, regime)
    VALUES ('aaaaaaaa-1111-0000-0000-000000000001', auth.uid(), 'mei');
    RAISE EXCEPTION 'FALHA: perfil pessoal ganhou perfil fiscal';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.perfil_fiscal (dashboard_id, user_id, regime)
    VALUES ('bbbbbbbb-1111-0000-0000-000000000002', auth.uid(), 'mei');
    RAISE EXCEPTION 'FALHA: perfil fiscal no perfil de outra pessoa';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- B (sem assinatura): não grava direto; no onboarding, valores inválidos são recusados antes de qualquer escrita
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false);
DO $$
DECLARE
  v_base constant jsonb := '{"user_type":"empresarial","nome_empresa":"Loja B","saldo_conta":10}';
  v_ruim jsonb;
  v jsonb;
  v_p public.perfil_fiscal;
BEGIN
  BEGIN
    INSERT INTO public.perfil_fiscal (dashboard_id, user_id, regime)
    VALUES ('bbbbbbbb-1111-0000-0000-000000000002', auth.uid(), 'mei');
    RAISE EXCEPTION 'FALHA: gravou perfil fiscal sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  FOR v_ruim IN SELECT * FROM (VALUES
    ('{"regime":"lucro"}'::jsonb),
    ('{}'),
    ('{"regime":"simples","anexo_simples":"VI"}'),
    ('{"regime":"mei","anexo_simples":"I"}'),
    ('{"regime":"simples","atividade_mei":"servicos"}'),
    ('{"regime":"mei","atividade_mei":"industria"}'),
    ('{"regime":"mei","uf":"sp"}'),
    ('{"regime":"mei","uf":"São Paulo"}'),
    ('{"regime":"mei","inicio_atividade":"2026-02-30"}'),
    ('{"regime":"mei","inicio_atividade":"10/04/2026"}'),
    ('"mei"')
  ) AS casos(c) LOOP
    BEGIN
      PERFORM public.concluir_onboarding(v_base || jsonb_build_object('perfil_fiscal', v_ruim));
      RAISE EXCEPTION 'FALHA: onboarding aceitou o perfil fiscal %', v_ruim;
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.onboarding_data WHERE user_id = auth.uid())
     OR EXISTS (SELECT 1 FROM public.perfil_fiscal) THEN
    RAISE EXCEPTION 'FALHA: perfil fiscal inválido gravou algo';
  END IF;

  v := public.concluir_onboarding(
    v_base || '{"perfil_fiscal":{"regime":"simples","anexo_simples":"III","uf":"SP"}}');
  SELECT * INTO v_p FROM public.perfil_fiscal WHERE dashboard_id = (v ->> 'dashboard_id')::uuid;
  IF v_p.user_id IS DISTINCT FROM auth.uid() OR v_p.regime <> 'simples' OR v_p.anexo_simples <> 'III'
     OR v_p.uf <> 'SP' OR v_p.atividade_mei IS NOT NULL OR v_p.inicio_atividade IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: perfil fiscal do onboarding %', row_to_json(v_p);
  END IF;

  -- concluir de novo não duplica nem troca
  v := public.concluir_onboarding(v_base || '{"perfil_fiscal":{"regime":"mei"}}');
  IF NOT (v ->> 'ja_concluido')::boolean OR (SELECT count(*) FROM public.perfil_fiscal) <> 1
     OR (SELECT regime FROM public.perfil_fiscal) <> 'simples' THEN
    RAISE EXCEPTION 'FALHA: onboarding repetido mexeu no perfil fiscal';
  END IF;
END $$;

-- D (sem perfil): no pessoal, perfil_fiscal é ignorado (nem é validado)
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
DO $$ BEGIN
  PERFORM public.concluir_onboarding('{"user_type":"pessoal","perfil_fiscal":{"regime":"lucro"}}');
  IF EXISTS (SELECT 1 FROM public.perfil_fiscal) THEN RAISE EXCEPTION 'FALHA: onboarding pessoal gravou perfil fiscal'; END IF;
END $$;

-- A: empresarial com o perfil padrão pessoal já em uso (segue pessoal) não ganha perfil fiscal
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
DO $$ BEGIN
  PERFORM public.concluir_onboarding('{"user_type":"empresarial","perfil_fiscal":{"regime":"mei"}}');
  IF EXISTS (SELECT 1 FROM public.perfil_fiscal) THEN RAISE EXCEPTION 'FALHA: perfil pessoal ganhou perfil fiscal'; END IF;
END $$;
