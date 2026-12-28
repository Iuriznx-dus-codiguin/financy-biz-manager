-- Fase 1 (Tarefa 6): limite de perfis por tipo, recorrência "a pagar" e renovação trimestral.
-- Roda como postgres (para fixar "hoje" e ajustar as assinaturas). Os limites são testados como a API os vê:
-- SET SESSION AUTHORIZATION authenticator + SET ROLE authenticated, porque a conexão direta (session_user
-- postgres) é chamador privilegiado e não tem limite.

-- (dados de teste) E: usuário novo, sem perfil, com plano Pessoal (1 pessoal, 0 empresa)
INSERT INTO auth.users (id, email) VALUES ('eeeeeeee-0000-0000-0000-000000000005', 'e@teste.com');
UPDATE public.user_subscriptions SET status = 'active', subscription_type = 'personal', plan_id = 'pessoal_monthly',
  plan_name = 'Pessoal - Mensal', expires_at = now() + interval '20 days',
  features = '{"max_perfis_pessoais": 1, "max_empresas": 0, "max_dashboards": 1}'
WHERE user_id = 'eeeeeeee-0000-0000-0000-000000000005';
-- F: usuário novo, sem perfil, com plano Empresa (1 pessoal, 1 empresa)
INSERT INTO auth.users (id, email) VALUES ('f0000000-0000-0000-0000-000000000006', 'f@teste.com');
UPDATE public.user_subscriptions SET status = 'active', subscription_type = 'business', plan_id = 'empresa_monthly',
  plan_name = 'Empresa - Mensal', expires_at = now() + interval '20 days',
  features = '{"max_perfis_pessoais": 1, "max_empresas": 1, "max_dashboards": 2}'
WHERE user_id = 'f0000000-0000-0000-0000-000000000006';
-- A: plano novo Pessoal (1 pessoal, 0 empresa); C: registro antigo só com max_dashboards = 2
UPDATE public.user_subscriptions SET features = '{"max_perfis_pessoais": 1, "max_empresas": 0, "max_dashboards": 1}'
WHERE user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
UPDATE public.user_subscriptions SET features = '{"max_dashboards": 2}'
WHERE user_id = 'cccccccc-0000-0000-0000-000000000003';

-- limite_de_perfis: desenvolvedor -1, sem assinatura 0, chaves novas → valor, registro antigo → NULL
DO $$ BEGIN
  IF public.limite_de_perfis('dddddddd-0000-0000-0000-000000000004', 'business') <> -1 THEN
    RAISE EXCEPTION 'FALHA: desenvolvedor deveria ser ilimitado';
  END IF;
  IF public.limite_de_perfis('bbbbbbbb-0000-0000-0000-000000000002', 'personal') <> 0 THEN
    RAISE EXCEPTION 'FALHA: sem assinatura ativa deveria ser 0';
  END IF;
  IF public.limite_de_perfis('aaaaaaaa-0000-0000-0000-000000000001', 'personal') <> 1
     OR public.limite_de_perfis('aaaaaaaa-0000-0000-0000-000000000001', 'business') <> 0 THEN
    RAISE EXCEPTION 'FALHA: limites por tipo do plano novo';
  END IF;
  IF public.limite_de_perfis('cccccccc-0000-0000-0000-000000000003', 'business') IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: registro antigo deveria cair na regra do total (NULL)';
  END IF;
  IF has_function_privilege('authenticated', 'public.limite_de_perfis(uuid, text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.limite_de_perfis(uuid, text)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.limite_de_perfis(uuid, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: limite_de_perfis deveria ser só do service_role';
  END IF;
END $$;

-- A (1 perfil pessoal, plano com 0 empresa) não cria empresa
SET SESSION AUTHORIZATION authenticator; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$ BEGIN
  IF public.chamador_privilegiado() THEN RAISE EXCEPTION 'FALHA: o teste de limite rodaria sem limite'; END IF;
  BEGIN
    INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Minha empresa', 'business');
    RAISE EXCEPTION 'FALHA: plano sem empresa criou empresa';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 0 empresa(s).%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE; RESET SESSION AUTHORIZATION;

-- Com 1 empresa no plano: cria a empresa, mas não a 2ª empresa nem o 2º perfil pessoal
UPDATE public.user_subscriptions SET features = '{"max_perfis_pessoais": 1, "max_empresas": 1, "max_dashboards": 2}'
WHERE user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
SET SESSION AUTHORIZATION authenticator; SET ROLE authenticated;
DO $$
DECLARE v_hint text;
BEGIN
  INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Minha empresa', 'business');
  BEGIN
    INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Segunda empresa', 'business');
    RAISE EXCEPTION 'FALHA: criou a 2ª empresa com limite 1';
  EXCEPTION WHEN raise_exception THEN
    GET STACKED DIAGNOSTICS v_hint = PG_EXCEPTION_HINT;
    IF SQLERRM NOT LIKE 'Seu plano permite 1 empresa(s).%' OR v_hint IS DISTINCT FROM 'LIMITE_DASHBOARDS' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Pessoal 2', 'personal');
    RAISE EXCEPTION 'FALHA: criou o 2º perfil pessoal com limite 1';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 1 perfil(is) pessoal(is).%' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.user_dashboards WHERE user_id = auth.uid()) <> 2 THEN
    RAISE EXCEPTION 'FALHA: A deveria ter 1 pessoal e 1 empresa';
  END IF;
END $$;

-- Trocar o tipo de um perfil também respeita o limite (A: 1 pessoal + 1 empresa, plano {1,1}); renomear é livre
DO $$ BEGIN
  BEGIN
    UPDATE public.user_dashboards SET type = 'personal' WHERE user_id = auth.uid() AND name = 'Minha empresa';
    RAISE EXCEPTION 'FALHA: a empresa virou o 2º perfil pessoal';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 1 perfil(is) pessoal(is).%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.user_dashboards SET type = 'business' WHERE id = 'aaaaaaaa-1111-0000-0000-000000000001';
    RAISE EXCEPTION 'FALHA: o perfil pessoal virou a 2ª empresa';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 1 empresa(s).%' THEN RAISE; END IF;
  END;
  UPDATE public.user_dashboards SET name = 'Minha loja' WHERE user_id = auth.uid() AND name = 'Minha empresa';
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: renomear o perfil foi recusado'; END IF;
  IF (SELECT count(*) FROM public.user_dashboards WHERE user_id = auth.uid() AND type = 'business') <> 1
     OR (SELECT count(*) FROM public.user_dashboards WHERE user_id = auth.uid() AND type = 'personal') <> 1 THEN
    RAISE EXCEPTION 'FALHA: tipos dos perfis de A mudaram';
  END IF;
END $$;

-- C (registro antigo, max_dashboards = 2): regra antiga do total, qualquer tipo
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false);
DO $$ BEGIN
  INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Pessoal do sócio', 'personal');
  BEGIN
    INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Filial', 'business');
    RAISE EXCEPTION 'FALHA: registro antigo passou do total de 2';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 2 perfil(is)/empresa(s).%' THEN RAISE; END IF;
  END;
END $$;

-- E (sem perfil): o primeiro perfil é sempre permitido, mesmo de um tipo com limite 0; o segundo não
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'eeeeeeee-0000-0000-0000-000000000005', false);
DO $$ BEGIN
  INSERT INTO public.user_dashboards (user_id, name, type, is_default) VALUES (auth.uid(), 'Empresa', 'business', true);
  BEGIN
    INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Outra empresa', 'business');
    RAISE EXCEPTION 'FALHA: E criou a 2ª empresa com limite 0';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 0 empresa(s).%' THEN RAISE; END IF;
  END;
  -- teto do total (1 + 0): com a 1ª empresa, o plano Pessoal não cria também um pessoal
  BEGIN
    INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Casa', 'personal');
    RAISE EXCEPTION 'FALHA: plano Pessoal ficou com 1 empresa + 1 pessoal';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 1 perfil(is) no total.%' THEN RAISE; END IF;
  END;

  -- No plano Pessoal a empresa pode virar pessoal, mas o único perfil pessoal não vira empresa: assim não se
  -- libera a vaga para chegar a 1 empresa + 1 pessoal
  UPDATE public.user_dashboards SET type = 'personal' WHERE user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: E não virou a empresa em perfil pessoal'; END IF;
  BEGIN
    UPDATE public.user_dashboards SET type = 'business' WHERE user_id = auth.uid();
    RAISE EXCEPTION 'FALHA: plano Pessoal virou o único perfil pessoal em empresa';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 0 empresa(s).%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Pessoal 2', 'personal');
    RAISE EXCEPTION 'FALHA: E criou o 2º perfil pessoal';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 1 perfil(is) pessoal(is).%' THEN RAISE; END IF;
  END;
END $$;

-- F (plano Empresa {1,1}): o único perfil, pessoal, vira empresa dentro do limite; depois cria o pessoal
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'f0000000-0000-0000-0000-000000000006', false);
DO $$ BEGIN
  INSERT INTO public.user_dashboards (user_id, name, type, is_default) VALUES (auth.uid(), 'Perfil', 'personal', true);
  UPDATE public.user_dashboards SET type = 'business' WHERE user_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: F não virou o perfil em empresa'; END IF;
  INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Casa', 'personal');
  IF (SELECT count(*) FROM public.user_dashboards WHERE user_id = auth.uid() AND type = 'business') <> 1
     OR (SELECT count(*) FROM public.user_dashboards WHERE user_id = auth.uid() AND type = 'personal') <> 1 THEN
    RAISE EXCEPTION 'FALHA: F deveria ter 1 empresa e 1 pessoal';
  END IF;
  -- um 3º perfil, de qualquer tipo, passa do plano
  BEGIN
    INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Casa 2', 'personal');
    RAISE EXCEPTION 'FALHA: F criou o 3º perfil (pessoal)';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 1 perfil(is) pessoal(is).%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.user_dashboards (user_id, name, type) VALUES (auth.uid(), 'Filial', 'business');
    RAISE EXCEPTION 'FALHA: F criou o 3º perfil (empresa)';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 1 empresa(s).%' THEN RAISE; END IF;
  END;
END $$;

-- Teto do total também na troca de tipo: E acima do plano (2 empresas preservadas de um plano anterior, criadas
-- pelo backend) não vira uma delas em pessoal
RESET ROLE; RESET SESSION AUTHORIZATION;
UPDATE public.user_dashboards SET type = 'business' WHERE user_id = 'eeeeeeee-0000-0000-0000-000000000005';
INSERT INTO public.user_dashboards (user_id, name, type) VALUES ('eeeeeeee-0000-0000-0000-000000000005', 'Filial de E', 'business');
SET SESSION AUTHORIZATION authenticator; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'eeeeeeee-0000-0000-0000-000000000005', false);
DO $$ BEGIN
  BEGIN
    UPDATE public.user_dashboards SET type = 'personal' WHERE user_id = auth.uid() AND name = 'Filial de E';
    RAISE EXCEPTION 'FALHA: acima do plano, uma empresa virou pessoal';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 1 perfil(is) no total.%' THEN RAISE; END IF;
  END;
END $$;

-- B (sem assinatura): o único perfil muda de tipo (concluir_onboarding faz isso antes do pagamento)
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false);
DO $$ BEGIN
  UPDATE public.user_dashboards SET type = 'personal' WHERE user_id = auth.uid();
  IF NOT FOUND OR (SELECT type FROM public.user_dashboards WHERE user_id = auth.uid()) <> 'personal' THEN
    RAISE EXCEPTION 'FALHA: sem assinatura, o único perfil não mudou de tipo';
  END IF;
END $$;
RESET ROLE; RESET SESSION AUTHORIZATION;
-- (dados de teste) segundo perfil de B, pelo backend
INSERT INTO public.user_dashboards (user_id, name, type) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'Loja de B', 'business');
SET SESSION AUTHORIZATION authenticator; SET ROLE authenticated;
DO $$ BEGIN
  BEGIN
    UPDATE public.user_dashboards SET type = 'business' WHERE user_id = auth.uid() AND type = 'personal';
    RAISE EXCEPTION 'FALHA: sem assinatura e com 2 perfis, trocou o tipo';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Seu plano permite 0 empresa(s).%' THEN RAISE; END IF;
  END;
END $$;
RESET ROLE; RESET SESSION AUTHORIZATION;
SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false);

-- Recorrência: "hoje" fixo só nesta transação (como em 32_imposto_antecedencia)
CREATE OR REPLACE FUNCTION public.hoje_brasil() RETURNS date LANGUAGE sql STABLE AS $f$ SELECT date '2026-12-05' $f$;

DO $$
DECLARE
  v_user constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_principal constant uuid := (SELECT id FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal);
  v_conta uuid;
  v_cartao uuid;
  v_id integer;
  v_d public.despesas;
  v_r public.receitas;
BEGIN
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
  VALUES (v_user, v_dash, 'Conta das contas fixas', 'corrente') RETURNING id INTO v_conta;

  -- "a pagar": gera a próxima ocorrência pendente com até um período de antecedência, na conta do modelo
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento,
                               recorrente, tipo_recorrencia, proxima_data, status_recorrencia, conta_id)
  VALUES (v_user, v_dash, '2026-11-15', 'Internet', 'moradia', 99.90, 'boleto',
          true, 'mensal', public.hoje_brasil() + 10, 'pendente', v_conta)
  RETURNING id INTO v_id;
  IF public.processar_despesas_recorrentes() <> 1 THEN
    RAISE EXCEPTION 'FALHA: recorrência a pagar deveria gerar 1 despesa';
  END IF;
  SELECT * INTO v_d FROM public.despesas WHERE descricao = 'Internet (Recorrente)';
  IF v_d.status <> 'pendente' OR v_d.data <> '2026-12-15' OR v_d.origem IS DISTINCT FROM 'recorrencia'
     OR v_d.conta_id IS DISTINCT FROM v_conta OR v_d.data_pagamento IS NOT NULL OR v_d.competencia <> '2026-12-01'
     OR v_d.recorrente THEN
    RAISE EXCEPTION 'FALHA: ocorrência a pagar status=% data=% origem=% conta=% pagamento=% competência=%',
      v_d.status, v_d.data, v_d.origem, v_d.conta_id, v_d.data_pagamento, v_d.competencia;
  END IF;
  IF (SELECT proxima_data FROM public.despesas WHERE id = v_id) <> '2027-01-15' THEN
    RAISE EXCEPTION 'FALHA: próxima data do modelo a pagar';
  END IF;
  IF public.processar_despesas_recorrentes() <> 0 THEN
    RAISE EXCEPTION 'FALHA: segunda execução gerou outra despesa a pagar';
  END IF;

  -- "a pagar" de receita (a receber), parada há dois meses: gera as vencidas e a próxima, todas pendentes
  INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento,
                               recorrente, tipo_recorrencia, proxima_data, status_recorrencia)
  VALUES (v_user, v_dash, '2026-09-20', 'Aluguel recebido', 'aluguel', 1200, 'pix',
          true, 'mensal', '2026-10-20', 'pendente')
  RETURNING id INTO v_id;
  IF public.processar_receitas_recorrentes() <> 3 THEN
    RAISE EXCEPTION 'FALHA: receita a receber deveria gerar 20/10, 20/11 e 20/12';
  END IF;
  IF EXISTS (SELECT 1 FROM public.receitas WHERE descricao = 'Aluguel recebido (Recorrente)'
             AND (status <> 'pendente' OR origem IS DISTINCT FROM 'recorrencia' OR conta_id IS DISTINCT FROM v_principal))
     OR (SELECT max(data) FROM public.receitas WHERE descricao = 'Aluguel recebido (Recorrente)') <> '2026-12-20' THEN
    RAISE EXCEPTION 'FALHA: ocorrências a receber';
  END IF;
  IF (SELECT proxima_data FROM public.receitas WHERE id = v_id) <> '2027-01-20' THEN
    RAISE EXCEPTION 'FALHA: próxima data da receita a receber';
  END IF;

  -- "a pagar" com a próxima além de um período: ainda não gera
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento,
                               recorrente, tipo_recorrencia, proxima_data, status_recorrencia)
  VALUES (v_user, v_dash, '2026-12-01', 'Seguro', 'seguros', 300, 'boleto',
          true, 'mensal', '2027-01-20', 'pendente');
  IF public.processar_despesas_recorrentes() <> 0 THEN
    RAISE EXCEPTION 'FALHA: gerou ocorrência a mais de um período de hoje';
  END IF;

  -- sem status_recorrencia (modelo antigo): paga, só até hoje, como antes; leva a conta do modelo
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento,
                               recorrente, tipo_recorrencia, proxima_data)
  VALUES (v_user, v_dash, '2026-09-20', 'Academia', 'saude', 90, 'pix',
          true, 'mensal', '2026-10-20')
  RETURNING id INTO v_id;
  IF public.processar_despesas_recorrentes() <> 2 THEN
    RAISE EXCEPTION 'FALHA: modelo antigo deveria gerar 20/10 e 20/11';
  END IF;
  IF EXISTS (SELECT 1 FROM public.despesas WHERE descricao = 'Academia (Recorrente)'
             AND (status <> 'paga' OR data > public.hoje_brasil() OR data_pagamento IS DISTINCT FROM data
                  OR origem IS DISTINCT FROM 'recorrencia' OR conta_id IS DISTINCT FROM v_principal)) THEN
    RAISE EXCEPTION 'FALHA: ocorrências do modelo antigo';
  END IF;
  IF (SELECT proxima_data FROM public.despesas WHERE id = v_id) <> '2026-12-20' THEN
    RAISE EXCEPTION 'FALHA: próxima data do modelo antigo';
  END IF;

  -- "já pago" explícito: igual ao modelo antigo (nada no futuro)
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento,
                               recorrente, tipo_recorrencia, proxima_data, status_recorrencia)
  VALUES (v_user, v_dash, '2026-11-25', 'Streaming', 'lazer', 40, 'cartao_credito',
          true, 'mensal', public.hoje_brasil() + 10, 'paga');
  IF public.processar_despesas_recorrentes() <> 0 THEN
    RAISE EXCEPTION 'FALHA: recorrência já paga gerou ocorrência futura';
  END IF;

  -- modelo numa conta de cartão, mesmo marcado "a pagar": gera pagas e só até hoje (compra no cartão é paga,
  -- spec §5.3). Como "a pagar" fora do cartão, geraria 28/10, 28/11 e 28/12 pendentes.
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, dia_fechamento, dia_vencimento)
  VALUES (v_user, v_dash, 'Cartão das assinaturas', 'cartao_credito', 25, 5) RETURNING id INTO v_cartao;
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento,
                               recorrente, tipo_recorrencia, proxima_data, status_recorrencia, conta_id)
  VALUES (v_user, v_dash, '2026-09-28', 'Música', 'lazer', 21.90, 'cartao_credito',
          true, 'mensal', '2026-10-28', 'pendente', v_cartao)
  RETURNING id INTO v_id;
  IF public.processar_despesas_recorrentes() <> 2 THEN
    RAISE EXCEPTION 'FALHA: modelo no cartão deveria gerar só 28/10 e 28/11';
  END IF;
  IF (SELECT count(*) FROM public.despesas WHERE descricao = 'Música (Recorrente)'
      AND status = 'paga' AND data_pagamento = data AND data <= public.hoje_brasil() AND conta_id = v_cartao) <> 2 THEN
    RAISE EXCEPTION 'FALHA: ocorrências do modelo no cartão deveriam ser pagas, até hoje, no cartão';
  END IF;
  IF (SELECT proxima_data FROM public.despesas WHERE id = v_id) <> '2026-12-28' THEN
    RAISE EXCEPTION 'FALHA: próxima data do modelo no cartão';
  END IF;
  -- receita no cartão (crédito recorrente) "a receber": paga, só até hoje (fora do cartão, 15/11 e 15/12 pendentes)
  INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento,
                               recorrente, tipo_recorrencia, proxima_data, status_recorrencia, conta_id)
  VALUES (v_user, v_dash, '2026-10-15', 'Cashback', 'outros', 5, 'cartao_credito',
          true, 'mensal', '2026-11-15', 'pendente', v_cartao);
  IF public.processar_receitas_recorrentes() <> 1 THEN
    RAISE EXCEPTION 'FALHA: receita no cartão deveria gerar só 15/11';
  END IF;
  SELECT * INTO v_r FROM public.receitas WHERE descricao = 'Cashback (Recorrente)';
  IF v_r.status <> 'paga' OR v_r.data <> '2026-11-15' OR v_r.conta_id IS DISTINCT FROM v_cartao THEN
    RAISE EXCEPTION 'FALHA: receita do modelo no cartão status=% data=% conta=%', v_r.status, v_r.data, v_r.conta_id;
  END IF;
END $$;

-- renew_subscription: trimestral soma 3 meses; anual e mensal continuam como antes; mesma segurança
DO $$
DECLARE
  v_user constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_base constant timestamptz := '2027-01-10 12:00:00+00';
BEGIN
  UPDATE public.user_subscriptions SET billing_period = 'quarterly', expires_at = v_base WHERE user_id = v_user;
  IF NOT public.renew_subscription(v_user) THEN RAISE EXCEPTION 'FALHA: renovação trimestral'; END IF;
  IF (SELECT expires_at FROM public.user_subscriptions WHERE user_id = v_user) <> v_base + interval '3 months' THEN
    RAISE EXCEPTION 'FALHA: trimestral deveria somar 3 meses (%)', (SELECT expires_at FROM public.user_subscriptions WHERE user_id = v_user);
  END IF;
  UPDATE public.user_subscriptions SET billing_period = 'yearly', expires_at = v_base WHERE user_id = v_user;
  PERFORM public.renew_subscription(v_user);
  IF (SELECT expires_at FROM public.user_subscriptions WHERE user_id = v_user) <> v_base + interval '1 year' THEN
    RAISE EXCEPTION 'FALHA: anual deveria somar 1 ano';
  END IF;
  UPDATE public.user_subscriptions SET billing_period = 'monthly', expires_at = v_base WHERE user_id = v_user;
  PERFORM public.renew_subscription(v_user, NULL, 24.90);
  IF (SELECT (expires_at, amount, status) FROM public.user_subscriptions WHERE user_id = v_user)
     IS DISTINCT FROM (v_base + interval '1 month', 24.90::numeric, 'active'::text) THEN
    RAISE EXCEPTION 'FALHA: mensal deveria somar 1 mês e gravar o valor';
  END IF;
  IF public.renew_subscription('ffffffff-0000-0000-0000-000000000006') THEN
    RAISE EXCEPTION 'FALHA: renovou usuário sem assinatura';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = 'public.renew_subscription(uuid, timestamptz, numeric)'::regprocedure)
     OR has_function_privilege('authenticated', 'public.renew_subscription(uuid, timestamptz, numeric)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.renew_subscription(uuid, timestamptz, numeric)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.renew_subscription(uuid, timestamptz, numeric)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: renew_subscription mudou de segurança ou de privilégios';
  END IF;
END $$;
