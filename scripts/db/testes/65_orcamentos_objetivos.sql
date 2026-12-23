-- Fase 2 (Tarefa 3): orçamentos, aportes de objetivos e conta do objetivo, como os roles da API.

-- (dados de teste, pelo backend) segundo perfil de A e objetivos de B e C. O insert estilo n8n (só as colunas
-- antigas) recebe perfil, progresso e status pelos gatilhos.
SET ROLE service_role;
SELECT set_config('request.jwt.claim.sub', '', false),
       set_config('request.jwt.claim.role', 'service_role', false);
INSERT INTO public.user_dashboards (id, user_id, name, type)
VALUES ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Pessoal 2', 'personal');
INSERT INTO public.metas (user_id, titulo, valor_meta, prazo, categoria) VALUES
  ('cccccccc-0000-0000-0000-000000000003', 'Meta de C', 5000, '2099-12-31', 'Financeira'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Meta de B', 800, '2099-12-31', 'Financeira');
-- B (sem assinatura) com aportes gravados pelo backend: um simples e um com transferência para o cofrinho
INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000002', 'Cofrinho', 'poupanca');
INSERT INTO public.metas (user_id, titulo, valor_meta, prazo, categoria, conta_id)
SELECT 'bbbbbbbb-0000-0000-0000-000000000002', 'Reserva de B', 800, '2099-12-31', 'Financeira', id
FROM public.contas_financeiras WHERE nome = 'Cofrinho';
INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data, tipo)
SELECT 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000002', p.id, c.id, 50, '2026-04-01',
       'aporte_objetivo'
FROM public.contas_financeiras p, public.contas_financeiras c
WHERE p.dashboard_id = 'bbbbbbbb-1111-0000-0000-000000000002' AND p.principal AND c.nome = 'Cofrinho';
INSERT INTO public.metas_aportes (meta_id, valor, data, transferencia_id)
SELECT m.id, 50, '2026-04-01', t.id FROM public.metas m, public.transferencias t
WHERE m.titulo = 'Reserva de B' AND t.user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
INSERT INTO public.metas_aportes (meta_id, valor, data)
SELECT id, 30, '2026-04-01' FROM public.metas WHERE titulo = 'Meta de B';
SELECT set_config('teste.meta_c', (SELECT id::text FROM public.metas WHERE titulo = 'Meta de C'), false),
       set_config('teste.meta_b', (SELECT id::text FROM public.metas WHERE titulo = 'Meta de B'), false),
       set_config('teste.reserva_b', (SELECT id::text FROM public.metas WHERE titulo = 'Reserva de B'), false),
       set_config('teste.principal_c', (SELECT id::text FROM public.contas_financeiras
                                        WHERE dashboard_id = 'cccccccc-1111-0000-0000-000000000003' AND principal), false),
       set_config('teste.principal_a2', (SELECT id::text FROM public.contas_financeiras
                                         WHERE dashboard_id = 'aaaaaaaa-2222-0000-0000-000000000001' AND principal), false);
DO $$
DECLARE v_m public.metas;
BEGIN
  SELECT * INTO v_m FROM public.metas WHERE titulo = 'Meta de C';
  IF v_m.dashboard_id IS DISTINCT FROM 'cccccccc-1111-0000-0000-000000000003'::uuid OR v_m.conta_id IS NOT NULL
     OR v_m.progresso <> 0 OR v_m.status <> 'em_andamento' THEN
    RAISE EXCEPTION 'FALHA: meta estilo n8n perfil=% conta=% progresso=% status=%',
      v_m.dashboard_id, v_m.conta_id, v_m.progresso, v_m.status;
  END IF;
END $$;

-- Privilégios: registrar_aporte só para authenticated e service_role; backfill e tabelas fora do alcance de anon
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.registrar_aporte(uuid, numeric, date, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.registrar_aporte(uuid, numeric, date, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.registrar_aporte(uuid, numeric, date, uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: privilégios de registrar_aporte';
  END IF;
  IF has_function_privilege('anon', 'public._backfill_aportes_metas()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._backfill_aportes_metas()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: backfill executável pela API';
  END IF;
  IF has_table_privilege('anon', 'public.orcamentos', 'SELECT') OR has_table_privilege('anon', 'public.metas_aportes', 'SELECT')
     OR has_table_privilege('authenticated', 'public.orcamentos', 'TRUNCATE')
     OR has_table_privilege('authenticated', 'public.metas_aportes', 'TRUNCATE') THEN
    RAISE EXCEPTION 'FALHA: privilégios das tabelas novas';
  END IF;
END $$;

-- A (Plus Pessoal ativo): orçamentos
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$
DECLARE
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_id uuid;
  v_o public.orcamentos;
BEGIN
  INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, valor_mensal)
  VALUES (auth.uid(), v_dash, 'alimentacao', 800) RETURNING * INTO v_o;
  IF v_o.categoria_personalizada IS DISTINCT FROM '' THEN
    RAISE EXCEPTION 'FALHA: personalizada padrão %', v_o.categoria_personalizada;
  END IF;
  v_id := v_o.id;

  -- upsert como o front (onConflict: 'dashboard_id,categoria,categoria_personalizada'): atualiza sem duplicar
  INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, categoria_personalizada, valor_mensal)
  VALUES (auth.uid(), v_dash, 'alimentacao', '', 950)
  ON CONFLICT (dashboard_id, categoria, categoria_personalizada) DO UPDATE SET valor_mensal = excluded.valor_mensal
  RETURNING * INTO v_o;
  IF v_o.id <> v_id OR v_o.valor_mensal <> 950
     OR (SELECT count(*) FROM public.orcamentos WHERE dashboard_id = v_dash AND categoria = 'alimentacao') <> 1 THEN
    RAISE EXCEPTION 'FALHA: upsert id=% valor=%', v_o.id, v_o.valor_mensal;
  END IF;

  -- outros + '' e outros + Pets convivem (e a restrição única tem o nome combinado)
  INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, valor_mensal)
  VALUES (auth.uid(), v_dash, 'outros', 200);
  INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, categoria_personalizada, valor_mensal)
  VALUES (auth.uid(), v_dash, 'outros', 'Pets', 150)
  ON CONFLICT ON CONSTRAINT orcamentos_perfil_categoria_key DO UPDATE SET valor_mensal = excluded.valor_mensal;
  IF (SELECT count(*) FROM public.orcamentos WHERE dashboard_id = v_dash AND categoria = 'outros') <> 2
     OR (SELECT valor_mensal FROM public.orcamentos WHERE categoria = 'outros' AND categoria_personalizada = '') <> 200 THEN
    RAISE EXCEPTION 'FALHA: outros e outros/Pets não convivem';
  END IF;

  -- A lista os próprios
  IF (SELECT count(*) FROM public.orcamentos) <> 3 THEN
    RAISE EXCEPTION 'FALHA: A lista % orçamentos', (SELECT count(*) FROM public.orcamentos);
  END IF;

  -- valor 0, valor alto demais e categoria vazia são recusados
  BEGIN
    INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, valor_mensal) VALUES (auth.uid(), v_dash, 'lazer', 0);
    RAISE EXCEPTION 'FALHA: orçamento de valor zero';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, valor_mensal)
    VALUES (auth.uid(), v_dash, 'lazer', 100000000);
    RAISE EXCEPTION 'FALHA: orçamento de 100 milhões';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, valor_mensal) VALUES (auth.uid(), v_dash, '  ', 10);
    RAISE EXCEPTION 'FALHA: orçamento sem categoria';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END $$;

-- A: objetivos, aportes, conta do objetivo e exclusões
DO $$
DECLARE
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_principal constant uuid := (SELECT id FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal);
  v_principal_a2 constant uuid := current_setting('teste.principal_a2')::uuid;
  v_principal_c constant uuid := current_setting('teste.principal_c')::uuid;
  v_poupanca uuid;
  v_cartao uuid;
  v_arquivada uuid;
  v_investimento uuid;
  v_viagem uuid;
  v_reserva uuid;
  v_vencida uuid;
  v_notebook uuid;
  v_antigo uuid;
  v_valor numeric;
  v_aporte uuid;
  v_simples uuid;
  v_transferencias uuid[];
  v_transferencia uuid;
  v_m public.metas;
  v_a public.metas_aportes;
  v_t public.transferencias;
BEGIN
  -- progresso e status calculados no insert (status e progresso informados são ignorados)
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, prazo, categoria, status, progresso)
  VALUES (auth.uid(), v_dash, 'Curso', 500, '2020-01-01', 'Financeira', 'concluida', 50) RETURNING * INTO v_m;
  IF v_m.progresso <> 0 OR v_m.status <> 'atrasada' THEN
    RAISE EXCEPTION 'FALHA: meta vencida progresso=% status=%', v_m.progresso, v_m.status;
  END IF;
  v_vencida := v_m.id;

  -- sem conta no objetivo: +300 grava só o aporte, com usuário e perfil da meta
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, prazo, categoria)
  VALUES (auth.uid(), v_dash, 'Viagem', 1000, '2099-12-31', 'Financeira') RETURNING id INTO v_viagem;
  v_aporte := public.registrar_aporte(v_viagem, 300, '2026-03-10');
  SELECT * INTO v_a FROM public.metas_aportes WHERE id = v_aporte;
  IF v_a.meta_id IS DISTINCT FROM v_viagem OR v_a.valor <> 300 OR v_a.data <> '2026-03-10'
     OR v_a.user_id <> auth.uid() OR v_a.dashboard_id <> v_dash OR v_a.transferencia_id IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: aporte sem conta %', row_to_json(v_a);
  END IF;
  SELECT * INTO v_m FROM public.metas WHERE id = v_viagem;
  IF v_m.valor_atual <> 300 OR v_m.progresso <> 30 OR v_m.status <> 'em_andamento' THEN
    RAISE EXCEPTION 'FALHA: depois de +300 atual=% progresso=% status=%', v_m.valor_atual, v_m.progresso, v_m.status;
  END IF;
  PERFORM public.registrar_aporte(v_viagem, 700, '2026-03-11');
  SELECT * INTO v_m FROM public.metas WHERE id = v_viagem;
  IF v_m.valor_atual <> 1000 OR v_m.progresso <> 100 OR v_m.status <> 'concluida' THEN
    RAISE EXCEPTION 'FALHA: depois de +700 atual=% progresso=% status=%', v_m.valor_atual, v_m.progresso, v_m.status;
  END IF;
  -- origem informada, mas objetivo sem conta: só o aporte
  v_aporte := public.registrar_aporte(v_viagem, -100, '2026-03-12', v_principal);
  IF (SELECT transferencia_id FROM public.metas_aportes WHERE id = v_aporte) IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.transferencias WHERE tipo = 'aporte_objetivo') THEN
    RAISE EXCEPTION 'FALHA: objetivo sem conta gerou transferência';
  END IF;
  SELECT * INTO v_m FROM public.metas WHERE id = v_viagem;
  IF v_m.valor_atual <> 900 OR v_m.progresso <> 90 OR v_m.status <> 'em_andamento' THEN
    RAISE EXCEPTION 'FALHA: depois de −100 atual=% progresso=% status=%', v_m.valor_atual, v_m.progresso, v_m.status;
  END IF;
  -- valor_meta alterado → progresso recalculado (e valor_meta ≤ 0 → progresso 0)
  UPDATE public.metas SET valor_meta = 1200 WHERE id = v_viagem RETURNING * INTO v_m;
  IF v_m.progresso <> 75 OR v_m.valor_atual <> 900 THEN
    RAISE EXCEPTION 'FALHA: progresso com meta 1200 = % (atual %)', v_m.progresso, v_m.valor_atual;
  END IF;
  UPDATE public.metas SET valor_meta = 0 WHERE id = v_viagem RETURNING * INTO v_m;
  IF v_m.progresso <> 0 OR v_m.status <> 'concluida' THEN
    RAISE EXCEPTION 'FALHA: meta zero progresso=% status=%', v_m.progresso, v_m.status;
  END IF;
  UPDATE public.metas SET valor_meta = 1200 WHERE id = v_viagem;
  PERFORM set_config('teste.meta_a', v_viagem::text, false);

  -- concluída vale com o prazo vencido; resgatar tudo é permitido e volta a atrasada
  PERFORM public.registrar_aporte(v_vencida, 500, '2026-03-01');
  SELECT * INTO v_m FROM public.metas WHERE id = v_vencida;
  IF v_m.progresso <> 100 OR v_m.status <> 'concluida' THEN
    RAISE EXCEPTION 'FALHA: vencida e completa progresso=% status=%', v_m.progresso, v_m.status;
  END IF;
  PERFORM public.registrar_aporte(v_vencida, -500, '2026-03-02');
  SELECT * INTO v_m FROM public.metas WHERE id = v_vencida;
  IF v_m.valor_atual <> 0 OR v_m.progresso <> 0 OR v_m.status <> 'atrasada' THEN
    RAISE EXCEPTION 'FALHA: resgate total atual=% progresso=% status=%', v_m.valor_atual, v_m.progresso, v_m.status;
  END IF;

  -- contas de A
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
  VALUES (auth.uid(), v_dash, 'Poupança', 'poupanca') RETURNING id INTO v_poupanca;
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, dia_fechamento, dia_vencimento)
  VALUES (auth.uid(), v_dash, 'Cartão', 'cartao_credito', 28, 5) RETURNING id INTO v_cartao;
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, arquivada)
  VALUES (auth.uid(), v_dash, 'Conta antiga', 'corrente', true) RETURNING id INTO v_arquivada;

  -- conta do objetivo: do mesmo perfil, não arquivada e que não seja cartão
  BEGIN
    INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, prazo, categoria, conta_id)
    VALUES (auth.uid(), v_dash, 'Intrusa', 100, '2099-12-31', 'Financeira', v_principal_a2);
    RAISE EXCEPTION 'FALHA: objetivo com conta de outro perfil';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta do objetivo precisa ser do mesmo perfil%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.metas SET conta_id = v_principal_c WHERE id = v_viagem;
    RAISE EXCEPTION 'FALHA: objetivo com conta de C';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta do objetivo precisa ser do mesmo perfil%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.metas SET conta_id = v_cartao WHERE id = v_viagem;
    RAISE EXCEPTION 'FALHA: objetivo com conta cartão';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta do objetivo não pode ser um cartão%' THEN RAISE; END IF;
  END;
  BEGIN
    UPDATE public.metas SET conta_id = v_arquivada WHERE id = v_viagem;
    RAISE EXCEPTION 'FALHA: objetivo com conta arquivada';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta do objetivo está arquivada%' THEN RAISE; END IF;
  END;

  -- com conta: +200 da corrente → transferência aporte_objetivo corrente → poupança
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, prazo, categoria, conta_id)
  VALUES (auth.uid(), v_dash, 'Reserva', 1000, '2099-12-31', 'Financeira', v_poupanca) RETURNING id INTO v_reserva;
  BEGIN
    UPDATE public.metas SET dashboard_id = 'aaaaaaaa-2222-0000-0000-000000000001' WHERE id = v_reserva;
    RAISE EXCEPTION 'FALHA: objetivo mudou de perfil levando a conta';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta do objetivo precisa ser do mesmo perfil%' THEN RAISE; END IF;
  END;
  v_aporte := public.registrar_aporte(v_reserva, 200, '2026-04-01', v_principal);
  SELECT t.* INTO v_t FROM public.transferencias t JOIN public.metas_aportes a ON a.transferencia_id = t.id
  WHERE a.id = v_aporte;
  IF v_t.id IS NULL OR v_t.tipo <> 'aporte_objetivo' OR v_t.conta_origem_id <> v_principal
     OR v_t.conta_destino_id <> v_poupanca OR v_t.valor <> 200 OR v_t.data <> '2026-04-01'
     OR v_t.descricao IS DISTINCT FROM 'Aporte: Reserva' OR v_t.dashboard_id <> v_dash THEN
    RAISE EXCEPTION 'FALHA: transferência do aporte %', row_to_json(v_t);
  END IF;
  -- resgate −50: transferência poupança → corrente de 50
  v_aporte := public.registrar_aporte(v_reserva, -50, '2026-04-05', v_principal);
  SELECT t.* INTO v_t FROM public.transferencias t JOIN public.metas_aportes a ON a.transferencia_id = t.id
  WHERE a.id = v_aporte;
  IF v_t.id IS NULL OR v_t.tipo <> 'aporte_objetivo' OR v_t.conta_origem_id <> v_poupanca
     OR v_t.conta_destino_id <> v_principal OR v_t.valor <> 50 OR v_t.descricao IS DISTINCT FROM 'Resgate: Reserva'
     OR (SELECT valor FROM public.metas_aportes WHERE id = v_aporte) <> -50 THEN
    RAISE EXCEPTION 'FALHA: transferência do resgate %', row_to_json(v_t);
  END IF;
  SELECT * INTO v_m FROM public.metas WHERE id = v_reserva;
  IF v_m.valor_atual <> 150 OR v_m.progresso <> 15 THEN
    RAISE EXCEPTION 'FALHA: reserva atual=% progresso=%', v_m.valor_atual, v_m.progresso;
  END IF;

  -- recusas da RPC (nada é gravado)
  BEGIN
    PERFORM public.registrar_aporte(v_reserva, -150.01, '2026-04-06', v_principal);
    RAISE EXCEPTION 'FALHA: resgate maior que o guardado';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'O resgate passa do valor guardado no objetivo%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.registrar_aporte(v_reserva, 10, '2026-04-06', v_cartao);
    RAISE EXCEPTION 'FALHA: aporte saindo do cartão';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta de origem não pode ser um cartão%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.registrar_aporte(v_reserva, 10, '2026-04-06', v_arquivada);
    RAISE EXCEPTION 'FALHA: aporte saindo de conta arquivada';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta de origem está arquivada%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.registrar_aporte(v_reserva, 10, '2026-04-06', v_poupanca);
    RAISE EXCEPTION 'FALHA: aporte saindo da própria conta do objetivo';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta de origem precisa ser diferente da conta do objetivo%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.registrar_aporte(v_reserva, 10, '2026-04-06', v_principal_a2);
    RAISE EXCEPTION 'FALHA: aporte saindo de conta de outro perfil';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta de origem precisa ser do mesmo perfil do objetivo%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.registrar_aporte(v_reserva, 10, '2026-04-06', v_principal_c);
    RAISE EXCEPTION 'FALHA: aporte saindo de conta de C';
  EXCEPTION WHEN no_data_found THEN
    IF SQLERRM NOT LIKE 'Conta de origem não encontrada%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.registrar_aporte(v_reserva, 0.004, '2026-04-06');
    RAISE EXCEPTION 'FALHA: aporte de valor zero';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Informe um valor diferente de zero%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.registrar_aporte(v_reserva, 1e20, '2026-04-06');
    RAISE EXCEPTION 'FALHA: aporte de valor enorme';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'O valor deve ser menor%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.registrar_aporte(v_reserva, 10, NULL);
    RAISE EXCEPTION 'FALHA: aporte sem data';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Informe a data%' THEN RAISE; END IF;
  END;
  BEGIN
    PERFORM public.registrar_aporte(current_setting('teste.meta_c')::uuid, 10, '2026-04-06');
    RAISE EXCEPTION 'FALHA: aporte no objetivo de C';
  EXCEPTION WHEN no_data_found THEN
    IF SQLERRM NOT LIKE 'Objetivo não encontrado%' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.metas_aportes WHERE meta_id = v_reserva) <> 2
     OR (SELECT count(*) FROM public.transferencias WHERE tipo = 'aporte_objetivo') <> 2 THEN
    RAISE EXCEPTION 'FALHA: recusa da RPC deixou registro';
  END IF;

  -- insert direto: preenche usuário e perfil pela meta; recusa meta de outro usuário e transferência alheia ao aporte
  INSERT INTO public.metas_aportes (meta_id, valor, data) VALUES (v_viagem, 10, '2026-04-07') RETURNING * INTO v_a;
  IF v_a.user_id <> auth.uid() OR v_a.dashboard_id <> v_dash
     OR (SELECT valor_atual FROM public.metas WHERE id = v_viagem) <> 910 THEN
    RAISE EXCEPTION 'FALHA: preenchimento do aporte direto %', row_to_json(v_a);
  END IF;
  v_simples := v_a.id;
  BEGIN
    INSERT INTO public.metas_aportes (meta_id, valor, data) VALUES (current_setting('teste.meta_c')::uuid, 10, '2026-04-07');
    RAISE EXCEPTION 'FALHA: A gravou aporte na meta de C';
  EXCEPTION WHEN no_data_found THEN
    IF SQLERRM NOT LIKE 'Objetivo não encontrado%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.metas_aportes (dashboard_id, meta_id, valor, data)
    VALUES ('aaaaaaaa-2222-0000-0000-000000000001', v_viagem, 10, '2026-04-07');
    RAISE EXCEPTION 'FALHA: aporte em perfil diferente do objetivo';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'O aporte precisa ser do mesmo usuário e perfil do objetivo%' THEN RAISE; END IF;
  END;
  INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data)
  VALUES (auth.uid(), v_dash, v_principal, v_poupanca, 10, '2026-04-07') RETURNING id INTO v_transferencia;
  BEGIN
    UPDATE public.metas_aportes SET transferencia_id = v_transferencia WHERE id = v_simples;
    RAISE EXCEPTION 'FALHA: aporte vinculado a transferência comum';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A transferência do aporte%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.metas_aportes (meta_id, valor, data) VALUES (v_viagem, 0, '2026-04-07');
    RAISE EXCEPTION 'FALHA: aporte direto de valor zero';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  -- alterar o valor do aporte recalcula o objetivo
  UPDATE public.metas_aportes SET valor = 30 WHERE id = v_simples;
  IF (SELECT valor_atual FROM public.metas WHERE id = v_viagem) <> 930 THEN
    RAISE EXCEPTION 'FALHA: alterar o aporte não recalculou (%)', (SELECT valor_atual FROM public.metas WHERE id = v_viagem);
  END IF;

  -- excluir o aporte → a transferência some e valor_atual volta
  v_aporte := public.registrar_aporte(v_reserva, 100, '2026-04-10', v_principal);
  v_transferencia := (SELECT transferencia_id FROM public.metas_aportes WHERE id = v_aporte);
  IF v_transferencia IS NULL OR (SELECT valor_atual FROM public.metas WHERE id = v_reserva) <> 250 THEN
    RAISE EXCEPTION 'FALHA: +100 na reserva';
  END IF;
  DELETE FROM public.metas_aportes WHERE id = v_aporte;
  IF EXISTS (SELECT 1 FROM public.transferencias WHERE id = v_transferencia) THEN
    RAISE EXCEPTION 'FALHA: excluir o aporte deixou a transferência';
  END IF;
  IF (SELECT valor_atual FROM public.metas WHERE id = v_reserva) <> 150 THEN
    RAISE EXCEPTION 'FALHA: excluir o aporte não devolveu o valor (%)', (SELECT valor_atual FROM public.metas WHERE id = v_reserva);
  END IF;

  -- excluir a transferência → o aporte some (e o valor volta)
  v_aporte := public.registrar_aporte(v_reserva, 40, '2026-04-11', v_principal);
  DELETE FROM public.transferencias WHERE id = (SELECT transferencia_id FROM public.metas_aportes WHERE id = v_aporte);
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: A não apagou a transferência do aporte'; END IF;
  IF EXISTS (SELECT 1 FROM public.metas_aportes WHERE id = v_aporte) THEN
    RAISE EXCEPTION 'FALHA: excluir a transferência deixou o aporte';
  END IF;
  IF (SELECT valor_atual FROM public.metas WHERE id = v_reserva) <> 150 THEN
    RAISE EXCEPTION 'FALHA: excluir a transferência não devolveu o valor';
  END IF;

  -- excluir o objetivo → os aportes somem e as transferências ficam
  v_transferencias := ARRAY(SELECT transferencia_id FROM public.metas_aportes WHERE meta_id = v_reserva);
  IF cardinality(v_transferencias) <> 2 OR array_position(v_transferencias, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: reserva deveria ter 2 aportes com transferência (%)', v_transferencias;
  END IF;
  DELETE FROM public.metas WHERE id = v_reserva;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: A não apagou o objetivo'; END IF;
  IF EXISTS (SELECT 1 FROM public.metas_aportes WHERE meta_id = v_reserva) THEN
    RAISE EXCEPTION 'FALHA: aportes sobraram depois de excluir o objetivo';
  END IF;
  IF (SELECT count(*) FROM public.transferencias WHERE id = ANY (v_transferencias)) <> 2 THEN
    RAISE EXCEPTION 'FALHA: excluir o objetivo apagou transferências';
  END IF;

  -- excluir a conta do objetivo → conta_id fica nulo e os aportes com transferência saem junto
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
  VALUES (auth.uid(), v_dash, 'Investimentos', 'investimento') RETURNING id INTO v_investimento;
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, prazo, categoria, conta_id)
  VALUES (auth.uid(), v_dash, 'Notebook', 4000, '2099-12-31', 'Financeira', v_investimento) RETURNING id INTO v_notebook;
  PERFORM public.registrar_aporte(v_notebook, 300, '2026-04-12', v_principal);
  PERFORM public.registrar_aporte(v_notebook, 100, '2026-04-12');
  DELETE FROM public.contas_financeiras WHERE id = v_investimento;
  SELECT * INTO v_m FROM public.metas WHERE id = v_notebook;
  IF v_m.conta_id IS NOT NULL OR v_m.valor_atual <> 100
     OR (SELECT count(*) FROM public.metas_aportes WHERE meta_id = v_notebook) <> 1 THEN
    RAISE EXCEPTION 'FALHA: excluir a conta do objetivo conta=% atual=%', v_m.conta_id, v_m.valor_atual;
  END IF;

  -- valor_atual gravado direto (telas antigas e n8n): vira um aporte de ajuste e o próximo aporte soma em cima
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, valor_atual, prazo, categoria)
  VALUES (auth.uid(), v_dash, 'Antigo', 1000, 500, '2099-12-31', 'Financeira') RETURNING id INTO v_antigo;
  SELECT * INTO v_a FROM public.metas_aportes WHERE meta_id = v_antigo;
  IF v_a.valor IS DISTINCT FROM 500 OR v_a.data <> public.hoje_brasil() OR v_a.transferencia_id IS NOT NULL
     OR v_a.dashboard_id <> v_dash OR v_a.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'FALHA: ajuste do insert com valor_atual %', row_to_json(v_a);
  END IF;
  PERFORM public.registrar_aporte(v_antigo, 10, '2026-04-13');
  SELECT * INTO v_m FROM public.metas WHERE id = v_antigo;
  IF v_m.valor_atual <> 510 OR v_m.progresso <> 51 THEN
    RAISE EXCEPTION 'FALHA: aporte sobrescreveu o valor guardado atual=% progresso=%', v_m.valor_atual, v_m.progresso;
  END IF;
  -- o aporte pelo RPC não gera ajuste
  IF (SELECT count(*) FROM public.metas_aportes WHERE meta_id = v_antigo) <> 2 THEN
    RAISE EXCEPTION 'FALHA: aporte pelo RPC criou ajuste';
  END IF;
  -- update direto para baixo: ajuste negativo; gravar o mesmo valor de novo não cria nada
  UPDATE public.metas SET valor_atual = 200 WHERE id = v_antigo;
  UPDATE public.metas SET valor_atual = 200, titulo = 'Antigo 2' WHERE id = v_antigo;
  IF (SELECT count(*) FROM public.metas_aportes WHERE meta_id = v_antigo) <> 3
     OR NOT EXISTS (SELECT 1 FROM public.metas_aportes WHERE meta_id = v_antigo AND valor = -310)
     OR (SELECT valor_atual FROM public.metas WHERE id = v_antigo) <> 200 THEN
    RAISE EXCEPTION 'FALHA: ajuste do update direto';
  END IF;
  -- valor que não cabe num aporte: a meta é gravada mesmo assim
  UPDATE public.metas SET valor_atual = 1000000000 WHERE id = v_antigo;
  IF (SELECT valor_atual FROM public.metas WHERE id = v_antigo) <> 1000000000
     OR (SELECT count(*) FROM public.metas_aportes WHERE meta_id = v_antigo) <> 3 THEN
    RAISE EXCEPTION 'FALHA: ajuste impossível deveria deixar a meta passar sem aporte';
  END IF;

  -- progresso arredondado para baixo e limitado a 100, como progressoDoObjetivo
  UPDATE public.metas SET valor_meta = 1000, valor_atual = 996 WHERE id = v_antigo RETURNING * INTO v_m;
  IF v_m.progresso <> 99 OR v_m.status <> 'em_andamento' THEN
    RAISE EXCEPTION 'FALHA: 99,6%% deveria gravar 99 (%)', v_m.progresso;
  END IF;
  UPDATE public.metas SET valor_atual = 1500 WHERE id = v_antigo RETURNING * INTO v_m;
  IF v_m.progresso <> 100 THEN
    RAISE EXCEPTION 'FALHA: progresso acima de 100 (%)', v_m.progresso;
  END IF;

  -- conta do objetivo arquivada depois de escolhida: não movimenta dinheiro para ela (nem tira)
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
  VALUES (auth.uid(), v_dash, 'Cofre velho', 'poupanca') RETURNING id INTO v_investimento;
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, prazo, categoria, conta_id)
  VALUES (auth.uid(), v_dash, 'Cofre', 1000, '2099-12-31', 'Financeira', v_investimento) RETURNING id INTO v_antigo;
  PERFORM public.registrar_aporte(v_antigo, 50, '2026-04-14', v_principal);
  UPDATE public.contas_financeiras SET arquivada = true WHERE id = v_investimento;
  FOREACH v_valor IN ARRAY ARRAY[10, -10]::numeric[] LOOP
    BEGIN
      PERFORM public.registrar_aporte(v_antigo, v_valor, '2026-04-15', v_principal);
      RAISE EXCEPTION 'FALHA: movimentou conta de objetivo arquivada (%)', v_valor;
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM NOT LIKE 'A conta do objetivo está arquivada. Escolha outra conta no objetivo.' THEN RAISE; END IF;
    END;
  END LOOP;
  -- sem conta de origem não há transferência: o aporte simples continua valendo
  PERFORM public.registrar_aporte(v_antigo, 5, '2026-04-15');
  IF (SELECT valor_atual FROM public.metas WHERE id = v_antigo) <> 55 THEN
    RAISE EXCEPTION 'FALHA: aporte sem transferência em objetivo com conta arquivada';
  END IF;

  -- o backfill não é RPC pública
  BEGIN
    PERFORM public._backfill_aportes_metas();
    RAISE EXCEPTION 'FALHA: authenticated executou o backfill';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;

-- C (PRO Empresarial ativo): não vê nem altera orçamentos e aportes de A
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false);
DO $$
DECLARE
  v_dash_a constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_meta_a constant uuid := current_setting('teste.meta_a')::uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.orcamentos) OR EXISTS (SELECT 1 FROM public.metas_aportes) THEN
    RAISE EXCEPTION 'FALHA: C vê orçamentos ou aportes de A';
  END IF;
  UPDATE public.orcamentos SET valor_mensal = 1 WHERE dashboard_id = v_dash_a;
  IF FOUND THEN RAISE EXCEPTION 'FALHA: C alterou orçamento de A'; END IF;
  DELETE FROM public.orcamentos WHERE dashboard_id = v_dash_a;
  IF FOUND THEN RAISE EXCEPTION 'FALHA: C apagou orçamento de A'; END IF;
  BEGIN
    INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, valor_mensal) VALUES (auth.uid(), v_dash_a, 'lazer', 10);
    RAISE EXCEPTION 'FALHA: C criou orçamento no perfil de A';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, categoria_personalizada, valor_mensal)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000001', v_dash_a, 'alimentacao', '', 1)
    ON CONFLICT (dashboard_id, categoria, categoria_personalizada) DO UPDATE SET valor_mensal = excluded.valor_mensal;
    RAISE EXCEPTION 'FALHA: C fez upsert no orçamento de A';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.registrar_aporte(v_meta_a, 10, '2026-04-06');
    RAISE EXCEPTION 'FALHA: C registrou aporte no objetivo de A';
  EXCEPTION WHEN no_data_found THEN
    IF SQLERRM NOT LIKE 'Objetivo não encontrado%' THEN RAISE; END IF;
  END;
  UPDATE public.metas_aportes SET valor = 1 WHERE meta_id = v_meta_a;
  IF FOUND THEN RAISE EXCEPTION 'FALHA: C alterou aporte de A'; END IF;
  DELETE FROM public.metas_aportes WHERE meta_id = v_meta_a;
  IF FOUND THEN RAISE EXCEPTION 'FALHA: C apagou aporte de A'; END IF;
END $$;

-- B (sem assinatura): não vê os de A e não grava orçamento nem aporte; excluir continua valendo, com o banco
-- mantendo valor_atual e as transferências
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false);
DO $$
DECLARE
  v_dash constant uuid := 'bbbbbbbb-1111-0000-0000-000000000002';
  v_meta_b constant uuid := current_setting('teste.meta_b')::uuid;
  v_reserva_b constant uuid := current_setting('teste.reserva_b')::uuid;
  v_transferencia uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM public.orcamentos) OR EXISTS (SELECT 1 FROM public.metas_aportes WHERE user_id <> auth.uid()) THEN
    RAISE EXCEPTION 'FALHA: B vê orçamentos ou aportes de A';
  END IF;
  UPDATE public.orcamentos SET valor_mensal = 1 WHERE dashboard_id = 'aaaaaaaa-1111-0000-0000-000000000001';
  IF FOUND THEN RAISE EXCEPTION 'FALHA: B alterou orçamento de A'; END IF;
  BEGIN
    INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, valor_mensal) VALUES (auth.uid(), v_dash, 'lazer', 100);
    RAISE EXCEPTION 'FALHA: B criou orçamento sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.registrar_aporte(v_meta_b, 10, '2026-04-06');
    RAISE EXCEPTION 'FALHA: B registrou aporte sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN
    IF SQLERRM NOT LIKE 'Sua assinatura não está ativa%' THEN RAISE; END IF;
  END;
  BEGIN
    INSERT INTO public.metas_aportes (meta_id, valor, data) VALUES (v_meta_b, 10, '2026-04-06');
    RAISE EXCEPTION 'FALHA: B gravou aporte direto sem assinatura';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- sem assinatura, excluir o aporte ainda recalcula o objetivo
  IF (SELECT valor_atual FROM public.metas WHERE id = v_meta_b) <> 30 THEN
    RAISE EXCEPTION 'FALHA: meta de B com valor_atual %', (SELECT valor_atual FROM public.metas WHERE id = v_meta_b);
  END IF;
  DELETE FROM public.metas_aportes WHERE meta_id = v_meta_b;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: B não apagou o próprio aporte'; END IF;
  IF (SELECT valor_atual FROM public.metas WHERE id = v_meta_b) <> 0 THEN
    RAISE EXCEPTION 'FALHA: sem assinatura o valor_atual ficou %', (SELECT valor_atual FROM public.metas WHERE id = v_meta_b);
  END IF;
  -- sem assinatura, excluir o objetivo mantém as transferências
  v_transferencia := (SELECT transferencia_id FROM public.metas_aportes WHERE meta_id = v_reserva_b);
  IF v_transferencia IS NULL THEN RAISE EXCEPTION 'FALHA: reserva de B sem transferência'; END IF;
  DELETE FROM public.metas WHERE id = v_reserva_b;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHA: B não apagou o próprio objetivo'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.transferencias WHERE id = v_transferencia) THEN
    RAISE EXCEPTION 'FALHA: sem assinatura, excluir o objetivo apagou a transferência';
  END IF;
END $$;

-- A exclui o segundo perfil: orçamentos e aportes vão junto (pelas FKs); as transferências do perfil também
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
DO $$
DECLARE
  v_dash2 constant uuid := 'aaaaaaaa-2222-0000-0000-000000000001';
  v_poupanca uuid;
  v_meta uuid;
BEGIN
  INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, valor_mensal) VALUES (auth.uid(), v_dash2, 'lazer', 300);
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
  VALUES (auth.uid(), v_dash2, 'Poupança 2', 'poupanca') RETURNING id INTO v_poupanca;
  INSERT INTO public.metas (user_id, dashboard_id, titulo, valor_meta, prazo, categoria, conta_id)
  VALUES (auth.uid(), v_dash2, 'Reforma', 2000, '2099-12-31', 'Financeira', v_poupanca) RETURNING id INTO v_meta;
  PERFORM public.registrar_aporte(v_meta, 120, '2026-05-01', current_setting('teste.principal_a2')::uuid);
  PERFORM public.registrar_aporte(v_meta, 80, '2026-05-02');
  IF (SELECT count(*) FROM public.orcamentos WHERE dashboard_id = v_dash2) <> 1
     OR (SELECT count(*) FROM public.metas_aportes WHERE dashboard_id = v_dash2) <> 2 THEN
    RAISE EXCEPTION 'FALHA: dados do segundo perfil não foram criados';
  END IF;
  PERFORM public.excluir_dashboard(v_dash2);
END $$;

-- conferido sem RLS (um perfil apagado some da RLS de qualquer jeito)
RESET ROLE; SET ROLE service_role;
SELECT set_config('request.jwt.claim.sub', '', false),
       set_config('request.jwt.claim.role', 'service_role', false);
DO $$
DECLARE v_dash2 constant uuid := 'aaaaaaaa-2222-0000-0000-000000000001';
BEGIN
  IF EXISTS (SELECT 1 FROM public.orcamentos WHERE dashboard_id = v_dash2)
     OR EXISTS (SELECT 1 FROM public.metas_aportes WHERE dashboard_id = v_dash2)
     OR EXISTS (SELECT 1 FROM public.transferencias WHERE dashboard_id = v_dash2)
     OR EXISTS (SELECT 1 FROM public.metas WHERE dashboard_id = v_dash2) THEN
    RAISE EXCEPTION 'FALHA: excluir_dashboard deixou orçamentos, aportes, transferências ou metas';
  END IF;
  IF (SELECT count(*) FROM public.orcamentos WHERE dashboard_id = 'aaaaaaaa-1111-0000-0000-000000000001') <> 3 THEN
    RAISE EXCEPTION 'FALHA: excluir_dashboard mexeu nos orçamentos do perfil padrão';
  END IF;
END $$;
