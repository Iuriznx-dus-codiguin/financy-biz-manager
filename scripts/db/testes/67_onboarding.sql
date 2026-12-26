-- Fase 2 (Tarefa 11): concluir_onboarding grava o saldo na conta principal do perfil padrão e cria o cartão opcional,
-- antes do pagamento. O corpo antigo continua aceito. Do seed: nenhum usuário tem onboarding_data; B aguarda pagamento
-- e D não tem perfil.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false),
       set_config('request.jwt.claim.role', 'authenticated', false);

-- B: cartão ou prazo inválido → 22023 e nada gravado
DO $$
DECLARE
  v_base constant jsonb := '{"user_type":"pessoal","nome_preferido":"Bia","termos_aceitos":true,"saldo_conta":1500}';
  v_cartao constant jsonb := '{"nome":"Roxinho","limite":5000,"dia_fechamento":10,"dia_vencimento":17}';
  v_ruim jsonb;
BEGIN
  FOR v_ruim IN SELECT * FROM (VALUES
    (jsonb_build_object('cartao', v_cartao || '{"dia_fechamento":0}')),
    (jsonb_build_object('cartao', v_cartao || '{"dia_fechamento":32}')),
    (jsonb_build_object('cartao', v_cartao || '{"dia_vencimento":0}')),
    (jsonb_build_object('cartao', v_cartao || '{"dia_vencimento":32}')),
    (jsonb_build_object('cartao', v_cartao || '{"dia_vencimento":1.5}')),
    (jsonb_build_object('cartao', v_cartao || '{"dia_fechamento":"10"}')),
    (jsonb_build_object('cartao', v_cartao - 'dia_fechamento')),
    (jsonb_build_object('cartao', v_cartao || '{"limite":-1}')),
    (jsonb_build_object('cartao', v_cartao || '{"limite":100000000}')),
    (jsonb_build_object('cartao', v_cartao - 'limite')),
    (jsonb_build_object('cartao', v_cartao || '{"nome":"   "}')),
    (jsonb_build_object('cartao', v_cartao || jsonb_build_object('nome', repeat('x', 61)))),
    (jsonb_build_object('cartao', v_cartao - 'nome')),
    (jsonb_build_object('cartao', 'sim')),
    (jsonb_build_object('cartao', v_cartao || '{"limite":"NaN"}')),
    ('{"saldo_conta":"NaN"}'),
    ('{"saldo_conta":"Infinity"}'),
    ('{"saldo_carteira":"NaN"}'),
    ('{"saldo_carteira":"-Infinity"}'),
    ('{"meta_financeira":"Viagem","valor_meta":100,"prazo":"2027-02-30"}'),
    ('{"meta_financeira":"Viagem","valor_meta":100,"prazo":"amanhã"}')
  ) AS casos(c) LOOP
    BEGIN
      PERFORM public.concluir_onboarding(v_base || v_ruim);
      RAISE EXCEPTION 'FALHA: aceitou %', v_ruim;
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
  END LOOP;
  IF EXISTS (SELECT 1 FROM public.onboarding_data WHERE user_id = auth.uid())
     OR EXISTS (SELECT 1 FROM public.contas_financeiras WHERE user_id = auth.uid() AND tipo = 'cartao_credito')
     OR EXISTS (SELECT 1 FROM public.metas WHERE user_id = auth.uid())
     OR EXISTS (SELECT 1 FROM public.contas_financeiras WHERE user_id = auth.uid() AND principal
                AND (saldo_inicial <> 0 OR data_saldo_inicial IS NOT NULL))
     OR EXISTS (SELECT 1 FROM public.user_dashboards WHERE user_id = auth.uid() AND type <> 'business') THEN
    RAISE EXCEPTION 'FALHA: entrada inválida gravou algo';
  END IF;
END $$;

-- B (sem pagamento): saldo 1500 na principal, cartão pago pela principal e objetivo com o prazo enviado
DO $$
DECLARE
  v jsonb; v_principal record; v_cartao record;
BEGIN
  v := public.concluir_onboarding('{"user_type":"pessoal","nome_preferido":"Bia","termos_aceitos":true,"saldo_conta":1500,
    "cartao":{"nome":"  Roxinho  ","limite":99999999,"dia_fechamento":1,"dia_vencimento":31},
    "meta_financeira":"Viagem","valor_meta":3000,"prazo_meta":"1-ano","prazo":"2031-05-20"}');
  SELECT * INTO v_principal FROM public.contas_financeiras
  WHERE dashboard_id = (v ->> 'dashboard_id')::uuid AND principal;
  IF v_principal.saldo_inicial <> 1500 OR v_principal.data_saldo_inicial IS DISTINCT FROM public.hoje_brasil() THEN
    RAISE EXCEPTION 'FALHA: conta principal ficou % em %', v_principal.saldo_inicial, v_principal.data_saldo_inicial;
  END IF;
  SELECT * INTO STRICT v_cartao FROM public.contas_financeiras WHERE user_id = auth.uid() AND tipo = 'cartao_credito';
  IF v_cartao.dashboard_id <> v_principal.dashboard_id OR v_cartao.nome <> 'Roxinho' OR v_cartao.limite <> 99999999
     OR v_cartao.dia_fechamento <> 1 OR v_cartao.dia_vencimento <> 31 OR v_cartao.principal
     OR v_cartao.conta_pagamento_id IS DISTINCT FROM v_principal.id THEN
    RAISE EXCEPTION 'FALHA: cartão %', to_jsonb(v_cartao);
  END IF;
  IF (SELECT prazo FROM public.metas WHERE user_id = auth.uid()) IS DISTINCT FROM '2031-05-20'::date THEN
    RAISE EXCEPTION 'FALHA: prazo do objetivo';
  END IF;

  -- segunda chamada: nada muda
  v := public.concluir_onboarding('{"user_type":"pessoal","saldo_conta":9,
    "cartao":{"nome":"Outro","limite":1,"dia_fechamento":1,"dia_vencimento":2}}');
  IF NOT (v ->> 'ja_concluido')::boolean
     OR (SELECT count(*) FROM public.contas_financeiras WHERE user_id = auth.uid() AND tipo = 'cartao_credito') <> 1
     OR (SELECT saldo_inicial FROM public.contas_financeiras WHERE user_id = auth.uid() AND principal) <> 1500 THEN
    RAISE EXCEPTION 'FALHA: segunda chamada gravou de novo';
  END IF;

  -- o cartão só nasce pela RPC: direto, o paywall continua recusando
  BEGIN
    INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, dia_fechamento, dia_vencimento)
    VALUES (auth.uid(), v_principal.dashboard_id, 'Direto', 'cartao_credito', 1, 2);
    RAISE EXCEPTION 'FALHA: criou conta sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- D (sem perfil): o perfil é criado, e saldo + carteira somam na principal dele
SELECT set_config('request.jwt.claim.sub', 'dddddddd-0000-0000-0000-000000000004', false);
DO $$
DECLARE v jsonb;
BEGIN
  v := public.concluir_onboarding('{"user_type":"empresarial","nome_empresa":"Oficina D","saldo_conta":-200.25,"saldo_carteira":50.5}');
  IF (SELECT saldo_inicial FROM public.contas_financeiras
      WHERE dashboard_id = (v ->> 'dashboard_id')::uuid AND principal) IS DISTINCT FROM -149.75 THEN
    RAISE EXCEPTION 'FALHA: saldo mais carteira';
  END IF;
  IF EXISTS (SELECT 1 FROM public.contas_financeiras WHERE user_id = auth.uid() AND tipo = 'cartao_credito') THEN
    RAISE EXCEPTION 'FALHA: criou cartão sem pedir';
  END IF;
END $$;

-- A: sem saldo no corpo, a conta principal não é tocada; "cartao": null é o mesmo que sem cartão
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
DO $$ BEGIN
  PERFORM public.concluir_onboarding('{"user_type":"pessoal","nome_preferido":"Ana","cartao":null}');
  IF EXISTS (SELECT 1 FROM public.contas_financeiras WHERE user_id = auth.uid()
             AND (saldo_inicial <> 0 OR data_saldo_inicial IS NOT NULL OR tipo = 'cartao_credito')) THEN
    RAISE EXCEPTION 'FALHA: corpo sem saldo mexeu nas contas';
  END IF;
END $$;

-- C: o corpo antigo (gastos_iniciais, meta_financeira, prazo_meta) continua funcionando
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false);
DO $$ BEGIN
  PERFORM public.concluir_onboarding('{"user_type":"empresarial","nome_empresa":"Empresa","termos_aceitos":true,
    "saldo_carteira":80,"gastos_iniciais":[{"descricao":"Aluguel","valor_mensal":900}],
    "meta_financeira":"Capital de giro","valor_meta":5000,"prazo_meta":"6-meses"}');
  IF (SELECT count(*) FROM public.despesas WHERE user_id = auth.uid()) <> 1
     OR (SELECT prazo FROM public.metas WHERE user_id = auth.uid())
        IS DISTINCT FROM (public.hoje_brasil() + interval '6 months')::date
     OR (SELECT saldo_inicial FROM public.contas_financeiras WHERE user_id = auth.uid() AND principal) <> 80 THEN
    RAISE EXCEPTION 'FALHA: corpo antigo';
  END IF;
END $$;
