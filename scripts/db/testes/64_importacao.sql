-- Fase 1 (Tarefa 7): conexões bancárias, transações externas (área de revisão da importação de extrato e do
-- Open Finance) e confirmar_importacao, como os roles da API.

-- (dados de teste, pelo backend) segundo perfil de A com uma conta; transação de B (sem assinatura); conexões de A
-- nos dois perfis (só o backend cria conexão)
SET ROLE service_role;
SELECT set_config('request.jwt.claim.sub', '', false),
       set_config('request.jwt.claim.role', 'service_role', false);
INSERT INTO public.user_dashboards (id, user_id, name, type)
VALUES ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Pessoal 2', 'personal');
INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-2222-0000-0000-000000000001', 'Conta do perfil 2', 'corrente');
INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
SELECT id, 'ofx', 'B1', '2026-12-05', 'Depósito de B', 70
FROM public.contas_financeiras WHERE dashboard_id = 'bbbbbbbb-1111-0000-0000-000000000002' AND principal;
INSERT INTO public.conexoes_bancarias (user_id, dashboard_id, provedor, item_id_externo, instituicao)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'pluggy', 'item-a1', 'Nubank'),
       ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-2222-0000-0000-000000000001', 'pluggy', 'item-a2', NULL);
SELECT set_config('teste.principal_c', (SELECT id::text FROM public.contas_financeiras
                                        WHERE dashboard_id = 'cccccccc-1111-0000-0000-000000000003' AND principal), false),
       set_config('teste.conta_perfil2_a', (SELECT id::text FROM public.contas_financeiras WHERE nome = 'Conta do perfil 2'), false),
       set_config('teste.conexao_a1', (SELECT id::text FROM public.conexoes_bancarias WHERE item_id_externo = 'item-a1'), false),
       set_config('teste.conexao_perfil2', (SELECT id::text FROM public.conexoes_bancarias WHERE item_id_externo = 'item-a2'), false);

-- Privilégios: RPC só para authenticated; tabelas com RLS, sem nada para anon e sem TRUNCATE; conexões só leitura e
-- exclusão para authenticated (o par provedor + item é único no banco todo: quem o gravasse tomaria o de outra pessoa)
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.confirmar_importacao(jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.confirmar_importacao(jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: privilégios de confirmar_importacao';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p
             WHERE NOT has_table_privilege('authenticated', 'public.transacoes_externas', p)
                OR has_table_privilege('anon', 'public.transacoes_externas', p)
                OR has_table_privilege('anon', 'public.conexoes_bancarias', p)) THEN
    RAISE EXCEPTION 'FALHA: privilégios das tabelas para authenticated/anon';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.conexoes_bancarias', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.conexoes_bancarias', 'DELETE')
     OR has_any_column_privilege('authenticated', 'public.conexoes_bancarias', 'INSERT')
     OR has_any_column_privilege('authenticated', 'public.conexoes_bancarias', 'UPDATE')
     OR NOT has_table_privilege('service_role', 'public.conexoes_bancarias', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.conexoes_bancarias', 'UPDATE') THEN
    RAISE EXCEPTION 'FALHA: conexões bancárias deveriam ser só leitura e exclusão para authenticated e escrita do backend';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'conexoes_bancarias'
             AND cmd IN ('INSERT', 'UPDATE', 'ALL')) THEN
    RAISE EXCEPTION 'FALHA: policy de escrita em conexoes_bancarias sem privilégio que a use';
  END IF;
  IF has_table_privilege('authenticated', 'public.transacoes_externas', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.conexoes_bancarias', 'TRUNCATE') THEN
    RAISE EXCEPTION 'FALHA: authenticated pode truncar';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class
             WHERE oid IN ('public.transacoes_externas'::regclass, 'public.conexoes_bancarias'::regclass)
               AND NOT relrowsecurity) THEN
    RAISE EXCEPTION 'FALHA: tabela sem RLS';
  END IF;
END $$;

-- A (Plus Pessoal ativo): extrato, duplicados, confirmação e conexões
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$
DECLARE
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_dash2 constant uuid := 'aaaaaaaa-2222-0000-0000-000000000001';
  v_principal_c constant uuid := current_setting('teste.principal_c')::uuid;
  v_principal uuid;
  v_conta uuid;
  v_linhas integer;
  v_criados integer;
  v_f1 uuid;
  v_f2 uuid;
  v_f3 uuid;
  v_r public.receitas;
  v_d public.despesas;
  v_c public.conexoes_bancarias;
BEGIN
  SELECT id INTO v_principal FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal;
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
  VALUES (auth.uid(), v_dash, 'Banco do extrato', 'corrente') RETURNING id INTO v_conta;
  PERFORM set_config('teste.conta_extrato', v_conta::text, false);

  -- extrato OFX com 3 transações, sem dono nem perfil: vêm da conta
  INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor, categoria_sugerida, payload)
  VALUES (v_conta, 'ofx', 'F1', '2026-12-01', 'PIX RECEBIDO CLIENTE', 1200, 'vendas', '{"TRNTYPE": "CREDIT"}'),
         (v_conta, 'ofx', 'F2', '2026-12-02', 'PADARIA SÃO JOÃO', -35.90, NULL, NULL),
         (v_conta, 'ofx', 'F3', '2026-12-03', 'TARIFA', -10, NULL, NULL);
  IF (SELECT count(*) FROM public.transacoes_externas WHERE conta_id = v_conta) <> 3 THEN
    RAISE EXCEPTION 'FALHA: o extrato não gravou 3 transações';
  END IF;
  IF EXISTS (SELECT 1 FROM public.transacoes_externas WHERE conta_id = v_conta
             AND (user_id IS DISTINCT FROM auth.uid() OR dashboard_id IS DISTINCT FROM v_dash OR status <> 'pendente'
                  OR lancamento_tipo IS NOT NULL OR lancamento_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'FALHA: dono, perfil ou status das transações importadas';
  END IF;
  SELECT id INTO v_f1 FROM public.transacoes_externas WHERE conta_id = v_conta AND id_externo = 'F1';
  SELECT id INTO v_f2 FROM public.transacoes_externas WHERE conta_id = v_conta AND id_externo = 'F2';
  SELECT id INTO v_f3 FROM public.transacoes_externas WHERE conta_id = v_conta AND id_externo = 'F3';
  PERFORM set_config('teste.f3', v_f3::text, false);

  -- o mesmo extrato de novo: nenhum duplicado
  INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
  VALUES (v_conta, 'ofx', 'F1', '2026-12-01', 'PIX RECEBIDO CLIENTE', 1200)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  IF v_linhas <> 0 OR (SELECT count(*) FROM public.transacoes_externas WHERE conta_id = v_conta) <> 3 THEN
    RAISE EXCEPTION 'FALHA: extrato repetido duplicou F1 (inseridas %)', v_linhas;
  END IF;
  -- como o front envia (upsert com ignoreDuplicates em conta_id, provedor, id_externo)
  INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
  VALUES (v_conta, 'ofx', 'F2', '2026-12-02', 'PADARIA SÃO JOÃO', -35.90),
         (v_conta, 'ofx', 'F3', '2026-12-03', 'TARIFA', -10)
  ON CONFLICT (conta_id, provedor, id_externo) DO NOTHING;
  GET DIAGNOSTICS v_linhas = ROW_COUNT;
  IF v_linhas <> 0 OR (SELECT count(*) FROM public.transacoes_externas WHERE conta_id = v_conta) <> 3 THEN
    RAISE EXCEPTION 'FALHA: upsert repetido duplicou transações (inseridas %)', v_linhas;
  END IF;
  BEGIN
    INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
    VALUES (v_conta, 'ofx', 'F1', '2026-12-01', 'PIX RECEBIDO CLIENTE', 1200);
    RAISE EXCEPTION 'FALHA: F1 repetida aceita sem ON CONFLICT';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  -- o mesmo id em outra conta, ou de outro provedor, é outra transação
  INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
  VALUES (v_principal, 'ofx', 'F1', '2026-12-01', 'Outra conta', 5),
         (v_principal, 'csv', 'F1', '2026-12-01', 'Outro provedor', 6);
  IF (SELECT count(*) FROM public.transacoes_externas WHERE conta_id = v_principal) <> 2 THEN
    RAISE EXCEPTION 'FALHA: id externo repetido em outra conta/provedor recusado';
  END IF;

  -- regras da tabela
  BEGIN
    INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
    VALUES (v_conta, 'ofx', 'Z0', '2026-12-01', 'Zero', 0);
    RAISE EXCEPTION 'FALHA: transação de valor zero aceita';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE '%transacoes_externas_valor_check%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
    VALUES (v_conta, 'ofx', '  ', '2026-12-01', 'Sem id', 1);
    RAISE EXCEPTION 'FALHA: transação sem id externo aceita';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE '%transacoes_externas_id_externo_check%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor, status)
    VALUES (v_conta, 'ofx', 'S1', '2026-12-01', 'Status', 1, 'aprovada');
    RAISE EXCEPTION 'FALHA: status inválido aceito';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE '%transacoes_externas_status_check%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
    VALUES (v_principal_c, 'ofx', 'X1', '2026-12-01', 'Na conta de C', 1);
    RAISE EXCEPTION 'FALHA: A gravou transação na conta de C';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta da transação não pertence a este perfil%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.transacoes_externas (dashboard_id, conta_id, provedor, id_externo, data, descricao, valor)
    VALUES (v_dash2, v_conta, 'ofx', 'X2', '2026-12-01', 'Perfil trocado', 1);
    RAISE EXCEPTION 'FALHA: transação num perfil com a conta de outro perfil';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta da transação não pertence a este perfil%' THEN RAISE; END IF;
  END;

  -- confirmar F1 (receita) e F2 (despesa)
  v_criados := public.confirmar_importacao(jsonb_build_array(
    jsonb_build_object('id', v_f1, 'categoria', 'vendas', 'categoria_personalizada', 'Loja'),
    jsonb_build_object('id', v_f2, 'categoria', 'alimentacao', 'descricao', ' Padaria ')));
  IF v_criados IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'FALHA: confirmar_importacao devolveu % (esperado 2)', v_criados;
  END IF;
  IF (SELECT count(*) FROM public.receitas WHERE id_externo = 'F1') <> 1
     OR (SELECT count(*) FROM public.despesas WHERE id_externo = 'F2') <> 1 THEN
    RAISE EXCEPTION 'FALHA: lançamentos de F1/F2 não criados uma vez';
  END IF;
  SELECT * INTO v_r FROM public.receitas WHERE id_externo = 'F1';
  IF (v_r.valor, v_r.status, v_r.data, v_r.data_pagamento, v_r.competencia, v_r.conta_id, v_r.dashboard_id, v_r.user_id,
      v_r.origem, v_r.forma_pagamento, v_r.categoria, v_r.categoria_personalizada, v_r.descricao)
     IS DISTINCT FROM (1200::numeric, 'paga'::text, '2026-12-01'::date, '2026-12-01'::date, '2026-12-01'::date, v_conta,
                       v_dash, auth.uid(), 'importacao'::text, 'transferencia'::text, 'vendas'::text, 'Loja'::text,
                       'PIX RECEBIDO CLIENTE'::text) THEN
    RAISE EXCEPTION 'FALHA: receita importada %', v_r;
  END IF;
  SELECT * INTO v_d FROM public.despesas WHERE id_externo = 'F2';
  IF (v_d.valor, v_d.status, v_d.data, v_d.data_pagamento, v_d.competencia, v_d.conta_id, v_d.dashboard_id, v_d.user_id,
      v_d.origem, v_d.forma_pagamento, v_d.categoria, v_d.categoria_personalizada, v_d.descricao)
     IS DISTINCT FROM (35.90::numeric, 'paga'::text, '2026-12-02'::date, '2026-12-02'::date, '2026-12-01'::date, v_conta,
                       v_dash, auth.uid(), 'importacao'::text, 'transferencia'::text, 'alimentacao'::text, NULL::text,
                       'Padaria'::text) THEN
    RAISE EXCEPTION 'FALHA: despesa importada %', v_d;
  END IF;
  IF (SELECT (status, lancamento_tipo, lancamento_id) FROM public.transacoes_externas WHERE id = v_f1)
       IS DISTINCT FROM ('importada'::text, 'receita'::text, v_r.id::bigint)
     OR (SELECT (status, lancamento_tipo, lancamento_id) FROM public.transacoes_externas WHERE id = v_f2)
       IS DISTINCT FROM ('importada'::text, 'despesa'::text, v_d.id::bigint) THEN
    RAISE EXCEPTION 'FALHA: F1/F2 não marcadas como importadas com o lançamento';
  END IF;
  IF (SELECT (status, lancamento_tipo, lancamento_id) FROM public.transacoes_externas WHERE id = v_f3)
       IS DISTINCT FROM ('pendente'::text, NULL::text, NULL::bigint) THEN
    RAISE EXCEPTION 'FALHA: F3 deixou de estar pendente';
  END IF;

  -- confirmar F1 de novo: já importada, é pulada
  v_criados := public.confirmar_importacao(jsonb_build_array(jsonb_build_object('id', v_f1, 'categoria', 'vendas')));
  IF v_criados IS DISTINCT FROM 0 OR (SELECT count(*) FROM public.receitas WHERE id_externo = 'F1') <> 1 THEN
    RAISE EXCEPTION 'FALHA: F1 confirmada de novo (devolveu %, receitas %)', v_criados,
      (SELECT count(*) FROM public.receitas WHERE id_externo = 'F1');
  END IF;
  -- o dono pode voltar o status de F1 para pendente (a RLS deixa), mas o lancamento_id a mantém importada
  UPDATE public.transacoes_externas SET status = 'pendente' WHERE id = v_f1;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: A não voltou F1 para pendente'; END IF;
  v_criados := public.confirmar_importacao(jsonb_build_array(jsonb_build_object('id', v_f1, 'categoria', 'vendas')));
  IF v_criados IS DISTINCT FROM 0 OR (SELECT count(*) FROM public.receitas WHERE id_externo = 'F1') <> 1 THEN
    RAISE EXCEPTION 'FALHA: F1 voltada para pendente foi importada de novo (devolveu %, receitas %)', v_criados,
      (SELECT count(*) FROM public.receitas WHERE id_externo = 'F1');
  END IF;

  -- conexões bancárias: A lê a sua (criada pelo backend), mas não cria nem altera conexão
  SELECT * INTO v_c FROM public.conexoes_bancarias WHERE id = current_setting('teste.conexao_a1')::uuid;
  IF v_c.id IS NULL OR v_c.status <> 'ativa' OR v_c.instituicao IS DISTINCT FROM 'Nubank'
     OR v_c.ultimo_sync IS NOT NULL OR v_c.consentimento_expira_em IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: A não lê a própria conexão como o backend a criou %', v_c;
  END IF;
  BEGIN
    INSERT INTO public.conexoes_bancarias (user_id, dashboard_id, provedor, item_id_externo)
    VALUES (auth.uid(), v_dash, 'pluggy', 'item-a9');
    RAISE EXCEPTION 'FALHA: A criou conexão bancária (só o backend cria)';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'permission denied for table conexoes_bancarias%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.conexoes_bancarias SET status = 'expirada', ultimo_sync = now() WHERE id = v_c.id;
    RAISE EXCEPTION 'FALHA: A alterou a conexão bancária (só o backend altera)';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'permission denied for table conexoes_bancarias%' THEN RAISE; END IF;
  END;
  IF (SELECT (status, ultimo_sync) FROM public.conexoes_bancarias WHERE id = v_c.id)
       IS DISTINCT FROM ('ativa'::text, NULL::timestamptz) THEN
    RAISE EXCEPTION 'FALHA: a conexão mudou depois das tentativas de A';
  END IF;
  -- a conta de A pode ser vinculada à conexão do mesmo perfil, não à de outro perfil
  UPDATE public.contas_financeiras SET conexao_id = v_c.id WHERE id = v_conta;
  IF (SELECT conexao_id FROM public.contas_financeiras WHERE id = v_conta) IS DISTINCT FROM v_c.id THEN
    RAISE EXCEPTION 'FALHA: conta não ficou vinculada à conexão';
  END IF;
  BEGIN
    UPDATE public.contas_financeiras SET conexao_id = current_setting('teste.conexao_perfil2')::uuid WHERE id = v_conta;
    RAISE EXCEPTION 'FALHA: conta vinculada à conexão de outro perfil';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conexão bancária precisa ser do mesmo perfil da conta%' THEN RAISE; END IF;
  END;
  -- apagar (desconectar) a própria conexão é permitido e desvincula a conta
  DELETE FROM public.conexoes_bancarias WHERE id = v_c.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: A não apagou a própria conexão'; END IF;
  IF (SELECT conexao_id FROM public.contas_financeiras WHERE id = v_conta) IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: conta ficou presa à conexão apagada';
  END IF;
END $$;

-- C (PRO Empresarial) não vê, não altera nem confirma o que é de A
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false);
DO $$
DECLARE
  v_f3 constant uuid := current_setting('teste.f3')::uuid;
  v_conta_a constant uuid := current_setting('teste.conta_extrato')::uuid;
  v_criados integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.transacoes_externas) OR EXISTS (SELECT 1 FROM public.conexoes_bancarias) THEN
    RAISE EXCEPTION 'FALHA: C vê transações ou conexões de outra pessoa';
  END IF;
  v_criados := public.confirmar_importacao(jsonb_build_array(jsonb_build_object('id', v_f3, 'categoria', 'outros')));
  IF v_criados IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'FALHA: C confirmou a transação de A (devolveu %)', v_criados;
  END IF;
  UPDATE public.transacoes_externas SET status = 'ignorada' WHERE id = v_f3;
  IF FOUND THEN RAISE EXCEPTION 'FALHA: C alterou a transação de A'; END IF;
  DELETE FROM public.transacoes_externas WHERE id = v_f3;
  IF FOUND THEN RAISE EXCEPTION 'FALHA: C apagou a transação de A'; END IF;
  DELETE FROM public.conexoes_bancarias WHERE id = current_setting('teste.conexao_perfil2')::uuid;
  IF FOUND THEN RAISE EXCEPTION 'FALHA: C apagou a conexão de A'; END IF;
  BEGIN
    INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
    VALUES (v_conta_a, 'ofx', 'C1', '2026-12-01', 'Na conta de A', 1);
    RAISE EXCEPTION 'FALHA: C gravou transação na conta de A';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta da transação não pertence a este perfil%' THEN RAISE; END IF;
  END;
END $$;

-- A: ignoradas, repetidas na mesma chamada, atomicidade, Open Finance, entradas inválidas e contas
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
DO $$
DECLARE
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_dash2 constant uuid := 'aaaaaaaa-2222-0000-0000-000000000001';
  v_f3 constant uuid := current_setting('teste.f3')::uuid;
  v_conta constant uuid := current_setting('teste.conta_extrato')::uuid;
  v_conta_perfil2 constant uuid := current_setting('teste.conta_perfil2_a')::uuid;
  v_principal uuid;
  v_f4 uuid;
  v_p1 uuid;
  v_s1 uuid;
  v_movida public.transacoes_externas;
  v_criados integer;
  v_r public.receitas;
BEGIN
  SELECT id INTO v_principal FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal;
  IF (SELECT status FROM public.transacoes_externas WHERE id = v_f3) IS DISTINCT FROM 'pendente' THEN
    RAISE EXCEPTION 'FALHA: F3 mudou depois das tentativas de C';
  END IF;

  -- ignorada (como o front ignora): não vira lançamento
  INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
  VALUES (v_conta, 'ofx', 'F4', '2026-12-04', 'ESTORNO', 15) RETURNING id INTO v_f4;
  UPDATE public.transacoes_externas SET status = 'ignorada' WHERE id = v_f4;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: A não ignorou a própria transação'; END IF;
  v_criados := public.confirmar_importacao(jsonb_build_array(jsonb_build_object('id', v_f4, 'categoria', 'outros')));
  IF v_criados IS DISTINCT FROM 0 OR EXISTS (SELECT 1 FROM public.receitas WHERE id_externo = 'F4')
     OR (SELECT status FROM public.transacoes_externas WHERE id = v_f4) <> 'ignorada' THEN
    RAISE EXCEPTION 'FALHA: transação ignorada foi importada (devolveu %)', v_criados;
  END IF;

  -- erro num item desfaz a chamada inteira
  INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
  VALUES (v_conta, 'ofx', 'S1', '2026-12-06', 'SEM CATEGORIA', -20) RETURNING id INTO v_s1;
  BEGIN
    PERFORM public.confirmar_importacao(jsonb_build_array(
      jsonb_build_object('id', v_f3, 'categoria', 'tarifas'),
      jsonb_build_object('id', v_s1, 'categoria', '  ')));
    RAISE EXCEPTION 'FALHA: transação sem categoria aceita';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Informe a categoria de cada transação%' THEN RAISE; END IF;
  END;
  IF (SELECT status FROM public.transacoes_externas WHERE id = v_f3) <> 'pendente'
     OR EXISTS (SELECT 1 FROM public.despesas WHERE id_externo IN ('F3', 'S1')) THEN
    RAISE EXCEPTION 'FALHA: chamada recusada deixou lançamento ou transação importada';
  END IF;

  -- o mesmo item duas vezes na lista cria um lançamento só
  v_criados := public.confirmar_importacao(jsonb_build_array(
    jsonb_build_object('id', v_f3, 'categoria', 'tarifas'),
    jsonb_build_object('id', v_f3, 'categoria', 'tarifas')));
  IF v_criados IS DISTINCT FROM 1 OR (SELECT count(*) FROM public.despesas WHERE id_externo = 'F3') <> 1
     OR (SELECT valor FROM public.despesas WHERE id_externo = 'F3') <> 10 THEN
    RAISE EXCEPTION 'FALHA: item repetido na lista (devolveu %)', v_criados;
  END IF;

  -- Open Finance: origem open_finance; id desconhecido é pulado
  INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
  VALUES (v_conta, 'pluggy', 'P1', '2026-12-07', 'TED RECEBIDA', 50) RETURNING id INTO v_p1;
  v_criados := public.confirmar_importacao(jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'categoria', 'outros'),
    jsonb_build_object('id', v_p1, 'categoria', 'outros')));
  SELECT * INTO v_r FROM public.receitas WHERE id_externo = 'P1';
  IF v_criados IS DISTINCT FROM 1 OR v_r.origem IS DISTINCT FROM 'open_finance' OR v_r.valor <> 50
     OR v_r.conta_id IS DISTINCT FROM v_conta THEN
    RAISE EXCEPTION 'FALHA: transação do Open Finance (devolveu %, receita %)', v_criados, v_r;
  END IF;

  -- entradas inválidas
  IF public.confirmar_importacao('[]'::jsonb) IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'FALHA: lista vazia';
  END IF;
  BEGIN
    PERFORM public.confirmar_importacao(jsonb_build_object('id', v_s1, 'categoria', 'outros'));
    RAISE EXCEPTION 'FALHA: objeto aceito no lugar da lista';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Envie a lista de transações a importar%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.confirmar_importacao(NULL);
    RAISE EXCEPTION 'FALHA: lista nula aceita';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Envie a lista de transações a importar%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.confirmar_importacao('[{"id": "nao-e-uuid", "categoria": "outros"}]'::jsonb);
    RAISE EXCEPTION 'FALHA: id inválido aceito';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Transação inválida na lista de importação%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.confirmar_importacao('[42]'::jsonb);
    RAISE EXCEPTION 'FALHA: item que não é objeto aceito';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE 'Transação inválida na lista de importação%' THEN RAISE; END IF;
  END;

  -- trocar a conta de uma transação: dono e perfil acompanham a conta
  UPDATE public.transacoes_externas SET conta_id = v_conta_perfil2
  WHERE conta_id = v_principal AND provedor = 'ofx' AND id_externo = 'F1'
  RETURNING * INTO v_movida;
  IF v_movida.id IS NULL OR v_movida.dashboard_id IS DISTINCT FROM v_dash2 OR v_movida.user_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'FALHA: transação movida para a conta do perfil 2 %', v_movida;
  END IF;
  BEGIN
    UPDATE public.transacoes_externas SET dashboard_id = v_dash WHERE id = v_movida.id;
    RAISE EXCEPTION 'FALHA: transação ficou em perfil diferente do da conta';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta da transação não pertence a este perfil%' THEN RAISE; END IF;
  END;

  -- apagar a conta leva as transações; os lançamentos importados ficam, sem conta
  DELETE FROM public.contas_financeiras WHERE id = v_conta;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: A não apagou a conta do extrato'; END IF;
  IF EXISTS (SELECT 1 FROM public.transacoes_externas WHERE conta_id = v_conta) THEN
    RAISE EXCEPTION 'FALHA: transações da conta apagada sobraram';
  END IF;
  IF (SELECT count(*) FROM public.receitas WHERE id_externo = 'F1' AND conta_id IS NULL) <> 1 THEN
    RAISE EXCEPTION 'FALHA: receita importada sumiu ou ficou presa à conta apagada';
  END IF;
END $$;

-- B (sem assinatura) lê o que é seu, mas não grava, não altera nem confirma
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false);
DO $$
DECLARE
  v_dash constant uuid := 'bbbbbbbb-1111-0000-0000-000000000002';
  v_principal constant uuid := (SELECT id FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal);
  v_b1 uuid;
BEGIN
  SELECT id INTO v_b1 FROM public.transacoes_externas WHERE id_externo = 'B1';
  IF v_b1 IS NULL THEN RAISE EXCEPTION 'FALHA: B não lê a própria transação'; END IF;
  BEGIN
    INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
    VALUES (v_principal, 'ofx', 'B2', '2026-12-06', 'Sem assinatura', 10);
    RAISE EXCEPTION 'FALHA: B gravou transação sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.conexoes_bancarias (user_id, dashboard_id, provedor, item_id_externo)
    VALUES (auth.uid(), v_dash, 'pluggy', 'item-b1');
    RAISE EXCEPTION 'FALHA: B criou conexão';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'permission denied for table conexoes_bancarias%' THEN RAISE; END IF;
  END;
  UPDATE public.transacoes_externas SET status = 'ignorada' WHERE id = v_b1;
  IF FOUND THEN RAISE EXCEPTION 'FALHA: B alterou transação sem assinatura'; END IF;
  BEGIN
    PERFORM public.confirmar_importacao(jsonb_build_array(jsonb_build_object('id', v_b1, 'categoria', 'outros')));
    RAISE EXCEPTION 'FALHA: B confirmou importação sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'Sua assinatura não está ativa%' THEN RAISE; END IF;
  END;
  IF EXISTS (SELECT 1 FROM public.receitas WHERE id_externo = 'B1') THEN
    RAISE EXCEPTION 'FALHA: B ganhou lançamento sem assinatura';
  END IF;
END $$;

-- Backend (futuro agregador): dono e perfil vêm da conta; dono trocado é recusado; cria e atualiza conexões com as
-- regras da tabela; apagar o perfil leva tudo
RESET ROLE; SET ROLE service_role;
SELECT set_config('request.jwt.claim.sub', '', false),
       set_config('request.jwt.claim.role', 'service_role', false);
DO $$
DECLARE
  v_dash2 constant uuid := 'aaaaaaaa-2222-0000-0000-000000000001';
  v_conta_perfil2 constant uuid := current_setting('teste.conta_perfil2_a')::uuid;
  v_conexao2 constant uuid := current_setting('teste.conexao_perfil2')::uuid;
  v_t public.transacoes_externas;
  v_c public.conexoes_bancarias;
BEGIN
  INSERT INTO public.transacoes_externas (conta_id, provedor, id_externo, data, descricao, valor)
  VALUES (v_conta_perfil2, 'pluggy', 'P9', '2026-12-08', 'PIX ENVIADO', -12.5) RETURNING * INTO v_t;
  IF v_t.user_id IS DISTINCT FROM 'aaaaaaaa-0000-0000-0000-000000000001'::uuid OR v_t.dashboard_id IS DISTINCT FROM v_dash2 THEN
    RAISE EXCEPTION 'FALHA: backend sem dono/perfil preenchidos %', v_t;
  END IF;
  BEGIN
    INSERT INTO public.transacoes_externas (user_id, conta_id, provedor, id_externo, data, descricao, valor)
    VALUES ('cccccccc-0000-0000-0000-000000000003', v_conta_perfil2, 'pluggy', 'P8', '2026-12-08', 'Dono trocado', 1);
    RAISE EXCEPTION 'FALHA: transação com dono diferente do da conta';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta da transação não pertence a este perfil%' THEN RAISE; END IF;
  END;

  -- conexões: status válido, um item do provedor uma vez só, perfil do próprio dono e sem mudar de perfil
  INSERT INTO public.conexoes_bancarias (user_id, dashboard_id, provedor, item_id_externo, instituicao)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', v_dash2, 'pluggy', 'item-a3', 'Itaú') RETURNING * INTO v_c;
  IF v_c.status <> 'ativa' OR v_c.ultimo_sync IS NOT NULL OR v_c.consentimento_expira_em IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: conexão nova pelo backend %', v_c;
  END IF;
  BEGIN
    INSERT INTO public.conexoes_bancarias (user_id, dashboard_id, provedor, item_id_externo, status)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000001', v_dash2, 'pluggy', 'item-a9', 'pausada');
    RAISE EXCEPTION 'FALHA: status de conexão inválido aceito';
  EXCEPTION WHEN check_violation THEN
    IF SQLERRM NOT LIKE '%conexoes_bancarias_status_check%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.conexoes_bancarias (user_id, dashboard_id, provedor, item_id_externo)
    VALUES ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', 'pluggy', 'item-a2');
    RAISE EXCEPTION 'FALHA: mesmo item do provedor conectado duas vezes';
  EXCEPTION WHEN unique_violation THEN
    IF SQLERRM NOT LIKE '%conexoes_bancarias_provedor_item_key%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.conexoes_bancarias (user_id, dashboard_id, provedor, item_id_externo)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'cccccccc-1111-0000-0000-000000000003', 'pluggy', 'item-a8');
    RAISE EXCEPTION 'FALHA: conexão de A no perfil de C';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Perfil não encontrado para esta conexão%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.conexoes_bancarias SET dashboard_id = 'aaaaaaaa-1111-0000-0000-000000000001' WHERE id = v_conexao2;
    RAISE EXCEPTION 'FALHA: conexão mudou de perfil';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Uma conexão bancária não pode mudar de perfil%' THEN RAISE; END IF;
  END;
  UPDATE public.conexoes_bancarias SET status = 'expirada', ultimo_sync = now() WHERE id = v_conexao2;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: backend não atualizou a conexão'; END IF;

  UPDATE public.contas_financeiras SET conexao_id = v_conexao2 WHERE id = v_conta_perfil2;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: backend não vinculou a conta do perfil 2 à conexão'; END IF;

  DELETE FROM public.user_dashboards WHERE id = v_dash2;
  IF EXISTS (SELECT 1 FROM public.contas_financeiras WHERE dashboard_id = v_dash2)
     OR EXISTS (SELECT 1 FROM public.conexoes_bancarias WHERE dashboard_id = v_dash2)
     OR EXISTS (SELECT 1 FROM public.transacoes_externas WHERE dashboard_id = v_dash2) THEN
    RAISE EXCEPTION 'FALHA: apagar o perfil deixou contas, conexões ou transações';
  END IF;
END $$;
