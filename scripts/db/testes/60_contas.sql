-- Fase 1 (Tarefa 5): contas, transferências e colunas novas dos lançamentos, como os roles da API.

-- C (PRO Empresarial): uma conta principal no perfil; guarda o id para os testes de A.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$ BEGIN
  IF (SELECT count(*) FROM public.contas_financeiras
      WHERE dashboard_id = 'cccccccc-1111-0000-0000-000000000003' AND principal) <> 1 THEN
    RAISE EXCEPTION 'FALHA: C sem exatamente 1 conta principal';
  END IF;
END $$;
SELECT set_config('teste.principal_c', id::text, false)
FROM public.contas_financeiras WHERE dashboard_id = 'cccccccc-1111-0000-0000-000000000003' AND principal;

-- A (Plus Pessoal ativo)
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
DO $$
DECLARE
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_principal_c constant uuid := current_setting('teste.principal_c')::uuid;
  v_principal public.contas_financeiras;
  v_corrente uuid;
  v_cartao uuid;
  v_id integer;
  v_d public.despesas;
BEGIN
  -- conta principal do perfil (criada pelo gatilho/backfill)
  IF (SELECT count(*) FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal) <> 1 THEN
    RAISE EXCEPTION 'FALHA: A sem exatamente 1 conta principal';
  END IF;
  SELECT * INTO v_principal FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal;
  IF v_principal.nome <> 'Conta principal' OR v_principal.tipo <> 'corrente' OR v_principal.saldo_inicial <> 0 THEN
    RAISE EXCEPTION 'FALHA: conta principal %/%/%', v_principal.nome, v_principal.tipo, v_principal.saldo_inicial;
  END IF;

  -- conta corrente e cartão
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
  VALUES (auth.uid(), v_dash, 'Nubank', 'corrente') RETURNING id INTO v_corrente;
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, limite, dia_fechamento, dia_vencimento, conta_pagamento_id)
  VALUES (auth.uid(), v_dash, 'Cartão Roxo', 'cartao_credito', 3000, 28, 5, v_corrente) RETURNING id INTO v_cartao;
  BEGIN
    INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, dia_vencimento)
    VALUES (auth.uid(), v_dash, 'Cartão sem fechamento', 'cartao_credito', 5);
    RAISE EXCEPTION 'FALHA: cartão sem dia de fechamento';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo) VALUES (auth.uid(), v_dash, '', 'corrente');
    RAISE EXCEPTION 'FALHA: conta sem nome';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    UPDATE public.contas_financeiras SET tipo = 'cartao_credito', dia_fechamento = 1, dia_vencimento = 10
    WHERE id = v_principal.id;
    RAISE EXCEPTION 'FALHA: conta principal virou cartão';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, dia_fechamento, dia_vencimento, conta_pagamento_id)
    VALUES (auth.uid(), v_dash, 'Pago por C', 'cartao_credito', 28, 5, v_principal_c);
    RAISE EXCEPTION 'FALHA: cartão pago por conta de outro perfil';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta de pagamento%' THEN RAISE; END IF;
  END;

  -- despesa sem conta/competência/origem: preenchidas pelo gatilho
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento)
  VALUES (auth.uid(), v_dash, '2026-03-15', 'Feira', 'alimentacao', 80, 'pix') RETURNING * INTO v_d;
  IF v_d.conta_id IS DISTINCT FROM v_principal.id OR v_d.competencia <> '2026-03-01'
     OR v_d.data_pagamento IS DISTINCT FROM '2026-03-15'::date OR v_d.origem IS DISTINCT FROM 'app' THEN
    RAISE EXCEPTION 'FALHA: preenchimento conta=% competência=% pagamento=% origem=%',
      v_d.conta_id, v_d.competencia, v_d.data_pagamento, v_d.origem;
  END IF;
  -- competência informada é normalizada para o dia 1
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, competencia, conta_id)
  VALUES (auth.uid(), v_dash, '2026-03-05', 'Luz de fevereiro', 'moradia', 120, 'boleto', '2026-02-17', v_corrente)
  RETURNING * INTO v_d;
  IF v_d.competencia <> '2026-02-01' OR v_d.conta_id <> v_corrente THEN
    RAISE EXCEPTION 'FALHA: competência informada % / conta %', v_d.competencia, v_d.conta_id;
  END IF;

  -- pendente → paga com data nova → pendente: data_pagamento acompanha, competência não muda
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, status)
  VALUES (auth.uid(), v_dash, '2026-04-10', 'Internet', 'moradia', 100, 'boleto', 'pendente') RETURNING * INTO v_d;
  IF v_d.data_pagamento IS NOT NULL OR v_d.competencia <> '2026-04-01' THEN
    RAISE EXCEPTION 'FALHA: pendente pagamento=% competência=%', v_d.data_pagamento, v_d.competencia;
  END IF;
  UPDATE public.despesas SET status = 'paga', data = '2026-05-02' WHERE id = v_d.id RETURNING * INTO v_d;
  IF v_d.data_pagamento IS DISTINCT FROM '2026-05-02'::date OR v_d.competencia <> '2026-04-01' THEN
    RAISE EXCEPTION 'FALHA: ao pagar pagamento=% competência=%', v_d.data_pagamento, v_d.competencia;
  END IF;
  UPDATE public.despesas SET status = 'pendente' WHERE id = v_d.id RETURNING * INTO v_d;
  IF v_d.data_pagamento IS NOT NULL OR v_d.competencia <> '2026-04-01' THEN
    RAISE EXCEPTION 'FALHA: ao voltar a pendente pagamento=% competência=%', v_d.data_pagamento, v_d.competencia;
  END IF;

  -- R3/R8: mudar só a data de uma paga com competência padrão → competência e data_pagamento acompanham
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento)
  VALUES (auth.uid(), v_dash, '2026-06-10', 'Academia', 'saude', 90, 'pix') RETURNING id INTO v_id;
  UPDATE public.despesas SET data = '2026-07-05' WHERE id = v_id RETURNING * INTO v_d;
  IF v_d.competencia <> '2026-07-01' OR v_d.data_pagamento IS DISTINCT FROM '2026-07-05'::date THEN
    RAISE EXCEPTION 'FALHA: edição de data competência=% pagamento=%', v_d.competencia, v_d.data_pagamento;
  END IF;
  -- data_pagamento informada junto com a data nova é respeitada
  UPDATE public.despesas SET data = '2026-07-08', data_pagamento = '2026-07-09' WHERE id = v_id RETURNING * INTO v_d;
  IF v_d.data_pagamento IS DISTINCT FROM '2026-07-09'::date THEN
    RAISE EXCEPTION 'FALHA: data_pagamento informada virou %', v_d.data_pagamento;
  END IF;
  -- competência diferente da padrão fica onde está quando só a data muda
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, competencia)
  VALUES (auth.uid(), v_dash, '2026-02-10', 'Aluguel de janeiro', 'moradia', 1500, 'pix', '2026-01-01') RETURNING id INTO v_id;
  UPDATE public.despesas SET data = '2026-03-10' WHERE id = v_id RETURNING * INTO v_d;
  IF v_d.competencia <> '2026-01-01' THEN
    RAISE EXCEPTION 'FALHA: competência escolhida mudou para %', v_d.competencia;
  END IF;

  -- conta de outro perfil
  BEGIN
    INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, conta_id)
    VALUES (auth.uid(), v_dash, current_date, 'Intrusa', 'outros', 1, 'pix', v_principal_c);
    RAISE EXCEPTION 'FALHA: A lançou na conta de C';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta escolhida não pertence%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.despesas SET conta_id = v_principal_c WHERE id = v_id;
    RAISE EXCEPTION 'FALHA: A moveu despesa para a conta de C';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta escolhida não pertence%' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM public.contas_financeiras WHERE user_id <> auth.uid())
     OR EXISTS (SELECT 1 FROM public.contas_financeiras WHERE id = v_principal_c) THEN
    RAISE EXCEPTION 'FALHA: A vê contas de outra pessoa';
  END IF;

  -- conta principal protegida
  BEGIN
    DELETE FROM public.contas_financeiras WHERE id = v_principal.id;
    RAISE EXCEPTION 'FALHA: A apagou a conta principal';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta principal%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.contas_financeiras SET principal = false WHERE id = v_principal.id;
    RAISE EXCEPTION 'FALHA: A desmarcou a conta principal';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta principal do perfil não pode deixar de ser%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.contas_financeiras SET arquivada = true WHERE id = v_principal.id;
    RAISE EXCEPTION 'FALHA: A arquivou a conta principal';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta principal do perfil não pode ser arquivada%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.contas_financeiras SET principal = true WHERE id = v_corrente;
    RAISE EXCEPTION 'FALHA: segunda conta principal no perfil';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  UPDATE public.contas_financeiras SET nome = 'Conta do dia a dia', cor = '#16a34a' WHERE id = v_principal.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: A não renomeou a conta principal'; END IF;

  -- transferências
  INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data, tipo)
  VALUES (auth.uid(), v_dash, v_corrente, v_cartao, 250, '2026-03-20', 'pagamento_fatura');
  INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data)
  VALUES (auth.uid(), v_dash, v_principal.id, v_corrente, 100, '2026-03-21');
  IF (SELECT tipo FROM public.transferencias WHERE valor = 100) <> 'transferencia' THEN
    RAISE EXCEPTION 'FALHA: tipo padrão da transferência';
  END IF;
  BEGIN
    INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data)
    VALUES (auth.uid(), v_dash, v_principal.id, v_principal_c, 10, current_date);
    RAISE EXCEPTION 'FALHA: transferência para conta de C';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'As contas da transferência%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data)
    VALUES (auth.uid(), v_dash, v_corrente, v_corrente, 10, current_date);
    RAISE EXCEPTION 'FALHA: transferência para a mesma conta';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data)
    VALUES (auth.uid(), v_dash, v_principal.id, v_corrente, 0, current_date);
    RAISE EXCEPTION 'FALHA: transferência de valor zero';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  -- apagar uma conta comum: lançamentos ficam sem conta, cartão fica sem conta de pagamento
  DELETE FROM public.contas_financeiras WHERE id = v_corrente;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: A não apagou a conta comum'; END IF;
  IF (SELECT conta_id FROM public.despesas WHERE descricao = 'Luz de fevereiro') IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: despesa ficou presa à conta apagada';
  END IF;
  IF (SELECT conta_pagamento_id FROM public.contas_financeiras WHERE id = v_cartao) IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: cartão ficou com conta de pagamento apagada';
  END IF;
  IF EXISTS (SELECT 1 FROM public.transferencias WHERE conta_origem_id = v_corrente OR conta_destino_id = v_corrente) THEN
    RAISE EXCEPTION 'FALHA: transferência da conta apagada sobrou';
  END IF;

  -- o backfill não é RPC pública
  BEGIN
    PERFORM public._criar_contas_principais_faltantes();
    RAISE EXCEPTION 'FALHA: authenticated executou o backfill';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- Lançamento do n8n pela API com a chave service_role: só as colunas atuais
RESET ROLE; SET ROLE service_role;
SELECT set_config('request.jwt.claim.sub', '', false),
       set_config('request.jwt.claim.role', 'service_role', false);
DO $$
DECLARE v_r public.receitas;
BEGIN
  INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', '2026-03-18',
          'Pix recebido', 'pix do joão', 45, 'pix')
  RETURNING * INTO v_r;
  IF v_r.origem IS DISTINCT FROM 'whatsapp' OR v_r.competencia <> '2026-03-01'
     OR v_r.data_pagamento IS DISTINCT FROM '2026-03-18'::date
     OR v_r.conta_id IS DISTINCT FROM (SELECT id FROM public.contas_financeiras
                                       WHERE dashboard_id = 'aaaaaaaa-1111-0000-0000-000000000001' AND principal) THEN
    RAISE EXCEPTION 'FALHA: insert do n8n origem=% competência=% conta=%', v_r.origem, v_r.competencia, v_r.conta_id;
  END IF;
END $$;
-- (dados de teste) segunda conta de B e segundo perfil de A, criados pelo backend
INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000002', 'Carteira', 'dinheiro');
INSERT INTO public.user_dashboards (id, user_id, name, type)
VALUES ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Pessoal 2', 'personal');

-- A muda um lançamento de perfil sem escolher conta: o gatilho só preenche (vai para a principal do perfil novo)
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$
DECLARE
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_dash2 constant uuid := 'aaaaaaaa-2222-0000-0000-000000000001';
  v_principal constant uuid := (SELECT id FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal);
  v_principal2 constant uuid := (SELECT id FROM public.contas_financeiras WHERE dashboard_id = v_dash2 AND principal);
  v_d public.despesas;
BEGIN
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento)
  VALUES (auth.uid(), v_dash, '2026-03-12', 'Troca de perfil', 'outros', 30, 'pix') RETURNING * INTO v_d;
  IF v_d.conta_id IS DISTINCT FROM v_principal THEN RAISE EXCEPTION 'FALHA: despesa fora da principal'; END IF;

  UPDATE public.despesas SET dashboard_id = v_dash2 WHERE id = v_d.id RETURNING * INTO v_d;
  IF v_principal2 IS NULL OR v_d.conta_id IS DISTINCT FROM v_principal2 THEN
    RAISE EXCEPTION 'FALHA: ao trocar de perfil a conta ficou % (esperada %)', v_d.conta_id, v_principal2;
  END IF;

  -- trocando de perfil e escolhendo a conta do perfil novo, a escolha vale
  UPDATE public.despesas SET dashboard_id = v_dash, conta_id = v_principal WHERE id = v_d.id RETURNING * INTO v_d;
  IF v_d.conta_id IS DISTINCT FROM v_principal THEN RAISE EXCEPTION 'FALHA: conta escolhida na troca de perfil'; END IF;
END $$;

-- B (sem assinatura) lê as próprias contas, mas não cria conta nem transferência
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$
DECLARE
  v_dash constant uuid := 'bbbbbbbb-1111-0000-0000-000000000002';
  v_principal uuid;
  v_carteira uuid;
BEGIN
  SELECT id INTO v_principal FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal;
  SELECT id INTO v_carteira FROM public.contas_financeiras WHERE dashboard_id = v_dash AND nome = 'Carteira';
  IF v_principal IS NULL OR v_carteira IS NULL THEN RAISE EXCEPTION 'FALHA: B não lê as próprias contas'; END IF;
  BEGIN
    INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo) VALUES (auth.uid(), v_dash, 'Poupança', 'poupanca');
    RAISE EXCEPTION 'FALHA: B criou conta sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data)
    VALUES (auth.uid(), v_dash, v_principal, v_carteira, 50, current_date);
    RAISE EXCEPTION 'FALHA: B criou transferência sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.contas_financeiras SET nome = 'Bolso' WHERE id = v_carteira;
  IF FOUND THEN RAISE EXCEPTION 'FALHA: B alterou conta sem assinatura'; END IF;
END $$;
