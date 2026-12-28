-- Fase 1 (Tarefa 6): RPCs de cartão e pagamento (fatura_da_compra, criar_compra_parcelada, pagar_fatura,
-- marcar_como_pago), como os roles da API. Mesmos exemplos de supabase/functions/_shared/cartao.test.ts.

-- (dados de teste, pelo backend) cartão e despesa pendente de C; segundo perfil de A com uma conta
SET ROLE service_role;
SELECT set_config('request.jwt.claim.sub', '', false),
       set_config('request.jwt.claim.role', 'service_role', false);
INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, dia_fechamento, dia_vencimento)
VALUES ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', 'Cartão da empresa',
        'cartao_credito', 10, 20);
INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, status)
VALUES ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-12-20',
        'Fornecedor de C', 'fornecedores', 500, 'boleto', 'pendente');
INSERT INTO public.user_dashboards (id, user_id, name, type)
VALUES ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Pessoal 2', 'personal');
INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-2222-0000-0000-000000000001', 'Conta do perfil 2', 'corrente');
SELECT set_config('teste.cartao_c', (SELECT id::text FROM public.contas_financeiras WHERE nome = 'Cartão da empresa'), false),
       set_config('teste.principal_c', (SELECT id::text FROM public.contas_financeiras
                                        WHERE dashboard_id = 'cccccccc-1111-0000-0000-000000000003' AND principal), false),
       set_config('teste.despesa_c', (SELECT id::text FROM public.despesas WHERE descricao = 'Fornecedor de C'), false),
       set_config('teste.conta_perfil2_a', (SELECT id::text FROM public.contas_financeiras WHERE nome = 'Conta do perfil 2'), false);

-- Privilégios: fatura_da_compra é pública; as RPCs só para authenticated
DO $$ BEGIN
  IF NOT has_function_privilege('anon', 'public.fatura_da_compra(date, integer, integer)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.fatura_da_compra(date, integer, integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: fatura_da_compra deveria ser pública';
  END IF;
  IF has_function_privilege('anon', 'public.criar_compra_parcelada(uuid, text, text, numeric, integer, date, text, text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.pagar_fatura(uuid, uuid, numeric, date)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.marcar_como_pago(text, bigint, date, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: anon executa RPC de lançamento';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.criar_compra_parcelada(uuid, text, text, numeric, integer, date, text, text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.pagar_fatura(uuid, uuid, numeric, date)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.marcar_como_pago(text, bigint, date, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: authenticated não executa as RPCs';
  END IF;
END $$;

-- fatura_da_compra (anon): espelho de faturaDaCompra
RESET ROLE; SET ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'anon', false);
DO $$
DECLARE f record;
BEGIN
  SELECT * INTO f FROM public.fatura_da_compra('2027-02-28', 31, 10);
  IF (f.referencia, f.fechamento, f.vencimento) IS DISTINCT FROM ('2027-03-01'::date, '2027-03-31'::date, '2027-04-10'::date) THEN
    RAISE EXCEPTION 'FALHA: fechamento 31 em fevereiro %', f;
  END IF;
  SELECT * INTO f FROM public.fatura_da_compra('2027-02-27', 31, 10);
  IF (f.referencia, f.fechamento, f.vencimento) IS DISTINCT FROM ('2027-02-01'::date, '2027-02-28'::date, '2027-03-10'::date) THEN
    RAISE EXCEPTION 'FALHA: antes do fechamento 31 em fevereiro %', f;
  END IF;
  SELECT * INTO f FROM public.fatura_da_compra('2026-12-01', 10, 10);
  IF (f.referencia, f.fechamento, f.vencimento) IS DISTINCT FROM ('2026-12-01'::date, '2026-12-10'::date, '2027-01-10'::date) THEN
    RAISE EXCEPTION 'FALHA: vencimento igual ao fechamento %', f;
  END IF;
  SELECT * INTO f FROM public.fatura_da_compra('2026-12-10', 28, 5);
  IF (f.referencia, f.fechamento, f.vencimento) IS DISTINCT FROM ('2026-12-01'::date, '2026-12-28'::date, '2027-01-05'::date) THEN
    RAISE EXCEPTION 'FALHA: antes do fechamento %', f;
  END IF;
  SELECT * INTO f FROM public.fatura_da_compra('2026-12-28', 28, 5);
  IF (f.referencia, f.fechamento, f.vencimento) IS DISTINCT FROM ('2027-01-01'::date, '2027-01-28'::date, '2027-02-05'::date) THEN
    RAISE EXCEPTION 'FALHA: no dia do fechamento %', f;
  END IF;
  IF (SELECT vencimento FROM public.fatura_da_compra('2026-12-02', 3, 10)) <> '2026-12-10' THEN
    RAISE EXCEPTION 'FALHA: vencimento depois do fechamento é no mesmo mês';
  END IF;
  IF (SELECT vencimento FROM public.fatura_da_compra('2027-02-01', 5, 31)) <> '2027-02-28' THEN
    RAISE EXCEPTION 'FALHA: vencimento 31 limitado ao fim do mês';
  END IF;
  BEGIN
    PERFORM public.fatura_da_compra('2027-01-10', 0, 10);
    RAISE EXCEPTION 'FALHA: dia de fechamento 0 aceito';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Os dias de fechamento e de vencimento%' THEN RAISE; END IF;
  END;
  -- RPCs de lançamento não são para anon
  BEGIN
    PERFORM public.marcar_como_pago('despesa', 1, '2027-01-03');
    RAISE EXCEPTION 'FALHA: anon executou marcar_como_pago';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- A (Plus Pessoal ativo)
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$
DECLARE
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_cartao_c constant uuid := current_setting('teste.cartao_c')::uuid;
  v_principal_c constant uuid := current_setting('teste.principal_c')::uuid;
  v_conta_perfil2 constant uuid := current_setting('teste.conta_perfil2_a')::uuid;
  v_principal uuid;
  v_corrente uuid;
  v_cartao uuid;
  v_outro_cartao uuid;
  v_grupo uuid;
  v_id uuid;
  v_t public.transferencias;
BEGIN
  SELECT id INTO v_principal FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal;
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
  VALUES (auth.uid(), v_dash, 'Banco', 'corrente') RETURNING id INTO v_corrente;
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, dia_fechamento, dia_vencimento, conta_pagamento_id)
  VALUES (auth.uid(), v_dash, 'Cartão', 'cartao_credito', 30, 10, v_corrente) RETURNING id INTO v_cartao;
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, dia_fechamento, dia_vencimento)
  VALUES (auth.uid(), v_dash, 'Outro cartão', 'cartao_credito', 5, 15) RETURNING id INTO v_outro_cartao;

  -- compra parcelada: parcelas não pulam fatura e os centavos somam o total
  v_grupo := public.criar_compra_parcelada(v_cartao, 'Geladeira', 'compras', 100, 3, '2027-01-29');
  IF v_grupo IS NULL OR (SELECT count(*) FROM public.despesas WHERE grupo_parcelamento = v_grupo) <> 3 THEN
    RAISE EXCEPTION 'FALHA: compra parcelada não gerou 3 despesas no mesmo grupo';
  END IF;
  IF (SELECT array_agg(data ORDER BY parcela_numero) FROM public.despesas WHERE grupo_parcelamento = v_grupo)
       <> ARRAY['2027-01-29', '2027-02-28', '2027-03-29']::date[] THEN
    RAISE EXCEPTION 'FALHA: datas das parcelas %',
      (SELECT array_agg(data ORDER BY parcela_numero) FROM public.despesas WHERE grupo_parcelamento = v_grupo);
  END IF;
  IF (SELECT array_agg(competencia ORDER BY parcela_numero) FROM public.despesas WHERE grupo_parcelamento = v_grupo)
       <> ARRAY['2027-01-01', '2027-02-01', '2027-03-01']::date[] THEN
    RAISE EXCEPTION 'FALHA: competências das parcelas %',
      (SELECT array_agg(competencia ORDER BY parcela_numero) FROM public.despesas WHERE grupo_parcelamento = v_grupo);
  END IF;
  IF (SELECT array_agg(valor ORDER BY parcela_numero) FROM public.despesas WHERE grupo_parcelamento = v_grupo)
       <> ARRAY[33.34, 33.33, 33.33]::numeric[] THEN
    RAISE EXCEPTION 'FALHA: valores das parcelas %',
      (SELECT array_agg(valor ORDER BY parcela_numero) FROM public.despesas WHERE grupo_parcelamento = v_grupo);
  END IF;
  IF (SELECT array_agg(parcela_numero ORDER BY parcela_numero) FROM public.despesas WHERE grupo_parcelamento = v_grupo)
       <> ARRAY[1, 2, 3]::smallint[] THEN
    RAISE EXCEPTION 'FALHA: números das parcelas';
  END IF;
  IF EXISTS (SELECT 1 FROM public.despesas WHERE grupo_parcelamento = v_grupo
             AND (parcela_total <> 3 OR status <> 'paga' OR forma_pagamento <> 'cartao_credito' OR origem <> 'app'
                  OR conta_id <> v_cartao OR user_id <> auth.uid() OR dashboard_id <> v_dash
                  OR descricao <> 'Geladeira' OR categoria <> 'compras' OR data_pagamento IS DISTINCT FROM data)) THEN
    RAISE EXCEPTION 'FALHA: campos das parcelas';
  END IF;

  -- compra no dia do fechamento cai na fatura seguinte; 1 parcela; fornecedor e categoria personalizada
  v_grupo := public.criar_compra_parcelada(v_cartao, 'Tênis', 'vestuario', 59.9, 1, '2027-01-30', 'Loja X', 'Esporte');
  IF (SELECT (count(*), min(competencia), min(data), min(valor), min(fornecedor), min(categoria_personalizada),
              min(parcela_numero), min(parcela_total))
      FROM public.despesas WHERE grupo_parcelamento = v_grupo)
     IS DISTINCT FROM (1::bigint, '2027-02-01'::date, '2027-01-30'::date, 59.90::numeric, 'Loja X'::text, 'Esporte'::text,
                       1::smallint, 1::smallint) THEN
    RAISE EXCEPTION 'FALHA: compra no dia do fechamento / 1 parcela';
  END IF;
  -- centavos: 0,05 em 3 → 0,03 + 0,01 + 0,01
  v_grupo := public.criar_compra_parcelada(v_cartao, 'Chiclete', 'alimentacao', 0.05, 3, '2027-01-10');
  IF (SELECT array_agg(valor ORDER BY parcela_numero) FROM public.despesas WHERE grupo_parcelamento = v_grupo)
       <> ARRAY[0.03, 0.01, 0.01]::numeric[] THEN
    RAISE EXCEPTION 'FALHA: resto dos centavos fora da primeira parcela';
  END IF;

  -- regras da compra parcelada
  BEGIN
    PERFORM public.criar_compra_parcelada(v_corrente, 'Mesa', 'casa', 100, 2, '2027-01-10');
    RAISE EXCEPTION 'FALHA: compra parcelada em conta corrente';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'A compra parcelada precisa ser lançada em um cartão de crédito%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.criar_compra_parcelada(v_cartao, 'Mesa', 'casa', 100, 49, '2027-01-10');
    RAISE EXCEPTION 'FALHA: 49 parcelas aceitas';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'O número de parcelas deve ser de 1 a 48%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.criar_compra_parcelada(v_cartao, 'Mesa', 'casa', 100, 0, '2027-01-10');
    RAISE EXCEPTION 'FALHA: 0 parcelas aceitas';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'O número de parcelas deve ser de 1 a 48%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.criar_compra_parcelada(v_cartao, 'Mesa', 'casa', 0, 2, '2027-01-10');
    RAISE EXCEPTION 'FALHA: valor zero aceito';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'O valor da compra deve ser maior que zero%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.criar_compra_parcelada(v_cartao, '  ', 'casa', 10, 2, '2027-01-10');
    RAISE EXCEPTION 'FALHA: compra sem descrição aceita';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Informe a descrição%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.criar_compra_parcelada(v_cartao_c, 'Intrusa', 'casa', 10, 2, '2027-01-10');
    RAISE EXCEPTION 'FALHA: A lançou no cartão de C';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  BEGIN
    PERFORM public.criar_compra_parcelada(gen_random_uuid(), 'Fantasma', 'casa', 10, 2, '2027-01-10');
    RAISE EXCEPTION 'FALHA: cartão inexistente aceito';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM public.despesas WHERE descricao IN ('Mesa', 'Intrusa', 'Fantasma')) THEN
    RAISE EXCEPTION 'FALHA: compra recusada deixou despesa';
  END IF;

  -- pagar fatura: transferência da conta de pagamento para o cartão
  v_id := public.pagar_fatura(v_cartao, v_corrente, 150, '2026-12-03');
  SELECT * INTO v_t FROM public.transferencias WHERE id = v_id;
  IF v_t.id IS NULL OR v_t.tipo <> 'pagamento_fatura' OR v_t.conta_origem_id <> v_corrente OR v_t.conta_destino_id <> v_cartao
     OR v_t.valor <> 150 OR v_t.data <> '2026-12-03' OR v_t.user_id <> auth.uid() OR v_t.dashboard_id <> v_dash THEN
    RAISE EXCEPTION 'FALHA: pagamento de fatura %', v_t;
  END IF;
  BEGIN
    PERFORM public.pagar_fatura(v_cartao, v_cartao, 150, '2026-12-03');
    RAISE EXCEPTION 'FALHA: fatura paga com o próprio cartão';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'A fatura não pode ser paga com um cartão de crédito%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.pagar_fatura(v_cartao, v_outro_cartao, 150, '2026-12-03');
    RAISE EXCEPTION 'FALHA: fatura paga com outro cartão';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'A fatura não pode ser paga com um cartão de crédito%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.pagar_fatura(v_corrente, v_principal, 150, '2026-12-03');
    RAISE EXCEPTION 'FALHA: fatura de uma conta corrente';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Escolha um cartão de crédito%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.pagar_fatura(v_cartao, v_corrente, 0, '2026-12-03');
    RAISE EXCEPTION 'FALHA: pagamento de valor zero';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'O valor do pagamento deve ser maior que zero%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.pagar_fatura(v_cartao, v_conta_perfil2, 150, '2026-12-03');
    RAISE EXCEPTION 'FALHA: fatura paga com conta de outro perfil';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'A conta de pagamento precisa ser do mesmo perfil do cartão%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.pagar_fatura(v_cartao_c, v_corrente, 150, '2026-12-03');
    RAISE EXCEPTION 'FALHA: A pagou o cartão de C';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  BEGIN
    PERFORM public.pagar_fatura(v_cartao, v_principal_c, 150, '2026-12-03');
    RAISE EXCEPTION 'FALHA: A pagou com a conta de C';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  IF (SELECT count(*) FROM public.transferencias) <> 1 THEN
    RAISE EXCEPTION 'FALHA: pagamento recusado deixou transferência';
  END IF;
END $$;

-- A: marcar como pago
DO $$
DECLARE
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_despesa_c constant bigint := current_setting('teste.despesa_c')::bigint;
  v_principal_c constant uuid := current_setting('teste.principal_c')::uuid;
  v_conta_perfil2 constant uuid := current_setting('teste.conta_perfil2_a')::uuid;
  v_principal uuid;
  v_banco uuid;
  v_d public.despesas;
  v_r public.receitas;
BEGIN
  SELECT id INTO v_principal FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal;
  SELECT id INTO v_banco FROM public.contas_financeiras WHERE dashboard_id = v_dash AND nome = 'Banco';

  -- pendente → paga em outro dia e outra conta; a competência original fica
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, status)
  VALUES (auth.uid(), v_dash, '2026-12-20', 'Aluguel', 'moradia', 1500, 'boleto', 'pendente') RETURNING * INTO v_d;
  IF v_d.conta_id IS DISTINCT FROM v_principal OR v_d.competencia <> '2026-12-01' THEN
    RAISE EXCEPTION 'FALHA: preparação da despesa pendente';
  END IF;
  PERFORM public.marcar_como_pago('despesa', v_d.id, '2027-01-03', v_banco);
  SELECT * INTO v_d FROM public.despesas WHERE id = v_d.id;
  IF v_d.status <> 'paga' OR v_d.data <> '2027-01-03' OR v_d.data_pagamento IS DISTINCT FROM '2027-01-03'::date
     OR v_d.conta_id IS DISTINCT FROM v_banco OR v_d.competencia <> '2026-12-01' THEN
    RAISE EXCEPTION 'FALHA: marcar como pago status=% data=% pagamento=% conta=% competência=%',
      v_d.status, v_d.data, v_d.data_pagamento, v_d.conta_id, v_d.competencia;
  END IF;

  -- já paga, outra data e sem conta: a conta e a competência não mudam
  PERFORM public.marcar_como_pago('despesa', v_d.id, '2027-02-10');
  SELECT * INTO v_d FROM public.despesas WHERE id = v_d.id;
  IF v_d.data <> '2027-02-10' OR v_d.data_pagamento IS DISTINCT FROM '2027-02-10'::date
     OR v_d.conta_id IS DISTINCT FROM v_banco OR v_d.competencia <> '2026-12-01' THEN
    RAISE EXCEPTION 'FALHA: remarcar como pago data=% pagamento=% conta=% competência=%',
      v_d.data, v_d.data_pagamento, v_d.conta_id, v_d.competencia;
  END IF;

  -- já paga com a competência padrão (mês da data): mudar a data pela RPC não leva a competência junto
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento)
  VALUES (auth.uid(), v_dash, '2026-12-10', 'Luz', 'moradia', 200, 'pix') RETURNING * INTO v_d;
  PERFORM public.marcar_como_pago('despesa', v_d.id, '2027-01-05');
  SELECT * INTO v_d FROM public.despesas WHERE id = v_d.id;
  IF v_d.data <> '2027-01-05' OR v_d.data_pagamento IS DISTINCT FROM '2027-01-05'::date OR v_d.competencia <> '2026-12-01'
     OR v_d.conta_id IS DISTINCT FROM v_principal THEN
    RAISE EXCEPTION 'FALHA: paga com competência padrão data=% pagamento=% competência=% conta=%',
      v_d.data, v_d.data_pagamento, v_d.competencia, v_d.conta_id;
  END IF;
  SELECT * INTO v_d FROM public.despesas WHERE descricao = 'Aluguel';

  -- receita pendente sem conta informada: fica na conta que tinha
  INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, status)
  VALUES (auth.uid(), v_dash, '2026-12-15', 'Freela', 'freelance', 800, 'pix', 'pendente') RETURNING * INTO v_r;
  PERFORM public.marcar_como_pago('receita', v_r.id, '2026-12-16');
  SELECT * INTO v_r FROM public.receitas WHERE id = v_r.id;
  IF v_r.status <> 'paga' OR v_r.data <> '2026-12-16' OR v_r.data_pagamento IS DISTINCT FROM '2026-12-16'::date
     OR v_r.conta_id IS DISTINCT FROM v_principal OR v_r.competencia <> '2026-12-01' THEN
    RAISE EXCEPTION 'FALHA: receita marcada como paga %', v_r;
  END IF;

  -- erros
  BEGIN
    PERFORM public.marcar_como_pago('imposto', v_d.id, '2027-01-03');
    RAISE EXCEPTION 'FALHA: tipo inválido aceito';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Tipo de lançamento inválido%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.marcar_como_pago('despesa', v_despesa_c, '2027-01-03');
    RAISE EXCEPTION 'FALHA: A marcou como paga a despesa de C';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  BEGIN
    PERFORM public.marcar_como_pago('despesa', -1, '2027-01-03');
    RAISE EXCEPTION 'FALHA: lançamento inexistente aceito';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  BEGIN
    PERFORM public.marcar_como_pago('despesa', v_d.id, '2027-01-03', v_principal_c);
    RAISE EXCEPTION 'FALHA: A pagou com a conta de C';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;
  BEGIN
    PERFORM public.marcar_como_pago('despesa', v_d.id, '2027-01-03', v_conta_perfil2);
    RAISE EXCEPTION 'FALHA: A pagou com a conta de outro perfil';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'A conta escolhida não pertence ao perfil do lançamento%' THEN RAISE; END IF;
  END;
  IF (SELECT data FROM public.despesas WHERE id = v_d.id) <> '2027-02-10' THEN
    RAISE EXCEPTION 'FALHA: chamada recusada alterou a despesa';
  END IF;
END $$;

-- C continua com a despesa pendente
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false);
DO $$ BEGIN
  IF (SELECT status FROM public.despesas WHERE id = current_setting('teste.despesa_c')::bigint) <> 'pendente' THEN
    RAISE EXCEPTION 'FALHA: despesa de C mudou';
  END IF;
END $$;

-- B (sem assinatura): as três RPCs recusam com insufficient_privilege antes de qualquer outra regra
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false);
DO $$
DECLARE
  v_principal constant uuid := (SELECT id FROM public.contas_financeiras
                                WHERE dashboard_id = 'bbbbbbbb-1111-0000-0000-000000000002' AND principal);
BEGIN
  BEGIN
    PERFORM public.criar_compra_parcelada(v_principal, 'Mesa', 'casa', 100, 2, '2027-01-10');
    RAISE EXCEPTION 'FALHA: B criou compra parcelada sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.pagar_fatura(v_principal, v_principal, 100, '2027-01-10');
    RAISE EXCEPTION 'FALHA: B pagou fatura sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.marcar_como_pago('despesa', 1, '2027-01-10');
    RAISE EXCEPTION 'FALHA: B marcou como pago sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
