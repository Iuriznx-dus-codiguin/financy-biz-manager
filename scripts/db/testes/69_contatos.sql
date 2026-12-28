-- Fase 3 (Tarefa 5): clientes e fornecedores (contatos) e o vínculo automático pelo nome, como os roles da API.
-- Do seed: A = pessoal ativo, B = aguardando pagamento (perfil empresarial), C = empresarial ativo.

-- (dados de teste, pelo backend) um contato de B, que não tem assinatura
SET ROLE service_role;
SELECT set_config('request.jwt.claim.sub', '', false),
       set_config('request.jwt.claim.role', 'service_role', false);
INSERT INTO public.contatos (user_id, dashboard_id, nome)
VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000002', 'Cliente de B');
SELECT set_config('teste.contato_b', (SELECT id::text FROM public.contatos WHERE nome = 'Cliente de B'), false);
RESET ROLE;

-- anon não acessa a tabela; o backfill não é executável pela API
SET ROLE anon;
DO $$ BEGIN
  BEGIN
    PERFORM 1 FROM public.contatos;
    RAISE EXCEPTION 'FALHA: anon leu contatos';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF has_table_privilege('authenticated', 'public.contatos', 'TRUNCATE')
     OR has_function_privilege('anon', 'public._backfill_contatos()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._backfill_contatos()', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: privilégios de contatos';
  END IF;
END $$;
RESET ROLE;

-- C (empresarial, ativo): CRUD do dono
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$
DECLARE
  v_dash constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  v_c public.contatos;
  v_n integer;
  v_ruim text;
BEGIN
  INSERT INTO public.contatos (user_id, dashboard_id, nome, nome_normalizado, documento)
  VALUES (auth.uid(), v_dash, 'Maria', 'forjado', '123') RETURNING * INTO v_c;
  IF v_c.tipo <> 'cliente' OR v_c.nome_normalizado <> 'maria' THEN
    RAISE EXCEPTION 'FALHA: contato criado %', row_to_json(v_c);
  END IF;
  BEGIN
    INSERT INTO public.contatos (user_id, dashboard_id, nome) VALUES (auth.uid(), v_dash, ' maria ');
    RAISE EXCEPTION 'FALHA: nome repetido aceito';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  UPDATE public.contatos SET nome = '  José Antônio ', tipo = 'fornecedor', email = 'j@teste.com'
  WHERE id = v_c.id RETURNING * INTO v_c;
  IF v_c.nome <> 'José Antônio' OR v_c.nome_normalizado <> 'jose antonio' THEN
    RAISE EXCEPTION 'FALHA: contato alterado %', row_to_json(v_c);
  END IF;
  DELETE FROM public.contatos WHERE id = v_c.id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: dono não apagou o contato'; END IF;

  FOREACH v_ruim IN ARRAY ARRAY[
    $q$'   ', 'cliente', NULL$q$,
    $q$repeat('x', 121), 'cliente', NULL$q$,
    $q$'Tipo ruim', 'socio', NULL$q$,
    $q$'Documento longo', 'cliente', repeat('1', 21)$q$
  ] LOOP
    BEGIN
      EXECUTE format('INSERT INTO public.contatos (user_id, dashboard_id, nome, tipo, documento) VALUES (%L, %L, %s)',
                     auth.uid(), v_dash, v_ruim);
      RAISE EXCEPTION 'FALHA: aceitou %', v_ruim;
    EXCEPTION WHEN check_violation OR not_null_violation THEN NULL;
    END;
  END LOOP;
END $$;

-- C: o lançamento com nome cria o contato e liga; grafias diferentes caem no mesmo
DO $$
DECLARE
  v_dash constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  v_r public.receitas;
  v_r2 public.receitas;
  v_d public.despesas;
  v_c public.contatos;
BEGIN
  INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, cliente)
  VALUES (auth.uid(), v_dash, '2026-12-01', 'Venda 1', 'vendas', 100, 'pix', 'Maria Silva') RETURNING * INTO v_r;
  SELECT * INTO v_c FROM public.contatos WHERE id = v_r.contato_id;
  IF v_c.nome IS DISTINCT FROM 'Maria Silva' OR v_c.tipo <> 'cliente' OR v_c.dashboard_id <> v_dash THEN
    RAISE EXCEPTION 'FALHA: contato da receita %', row_to_json(v_c);
  END IF;

  INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, cliente)
  VALUES (auth.uid(), v_dash, '2026-12-02', 'Venda 2', 'vendas', 100, 'pix', 'MARIA SILVA ') RETURNING * INTO v_r2;
  IF v_r2.contato_id IS DISTINCT FROM v_c.id OR v_r2.cliente <> 'MARIA SILVA ' THEN
    RAISE EXCEPTION 'FALHA: segunda grafia %', row_to_json(v_r2);
  END IF;

  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, fornecedor, forma_pagamento)
  VALUES (auth.uid(), v_dash, '2026-12-03', 'Compra', 'fornecedores', 50, 'maria silva', 'pix') RETURNING * INTO v_d;
  IF v_d.contato_id IS DISTINCT FROM v_c.id
     OR (SELECT tipo FROM public.contatos WHERE id = v_c.id) <> 'ambos'
     OR (SELECT count(*) FROM public.contatos) <> 1 THEN
    RAISE EXCEPTION 'FALHA: despesa do mesmo nome %', row_to_json(v_d);
  END IF;

  -- só a grafia muda: continua o mesmo vínculo; outro nome religa; texto apagado desliga
  UPDATE public.receitas SET cliente = 'maria  silva' WHERE id = v_r.id RETURNING * INTO v_r;
  IF v_r.contato_id IS DISTINCT FROM v_c.id THEN RAISE EXCEPTION 'FALHA: grafia trocou o contato'; END IF;
  UPDATE public.receitas SET cliente = 'João Souza' WHERE id = v_r.id RETURNING * INTO v_r;
  IF (SELECT nome FROM public.contatos WHERE id = v_r.contato_id) IS DISTINCT FROM 'João Souza' THEN
    RAISE EXCEPTION 'FALHA: nome novo não religou %', row_to_json(v_r);
  END IF;
  UPDATE public.receitas SET cliente = '', contato_id = contato_id WHERE id = v_r.id RETURNING * INTO v_r;
  IF v_r.contato_id IS NOT NULL OR v_r.cliente <> '' THEN
    RAISE EXCEPTION 'FALHA: texto apagado %', row_to_json(v_r);
  END IF;

  -- contato escolhido com o texto vazio: o texto recebe o nome
  UPDATE public.receitas SET contato_id = v_c.id WHERE id = v_r.id RETURNING * INTO v_r;
  IF v_r.contato_id IS DISTINCT FROM v_c.id OR v_r.cliente IS DISTINCT FROM 'Maria Silva' THEN
    RAISE EXCEPTION 'FALHA: contato escolhido na alteração %', row_to_json(v_r);
  END IF;
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, contato_id, forma_pagamento)
  VALUES (auth.uid(), v_dash, '2026-12-04', 'Só o contato', 'fornecedores', 10, v_c.id, 'pix') RETURNING * INTO v_d;
  IF v_d.contato_id IS DISTINCT FROM v_c.id OR v_d.fornecedor IS DISTINCT FROM 'Maria Silva' THEN
    RAISE EXCEPTION 'FALHA: contato escolhido no insert %', row_to_json(v_d);
  END IF;

  -- contato de outro usuário vira NULL, no insert e na alteração
  INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, contato_id)
  VALUES (auth.uid(), v_dash, '2026-12-05', 'Alheio', 'vendas', 10, 'pix', current_setting('teste.contato_b')::uuid)
  RETURNING * INTO v_r2;
  IF v_r2.contato_id IS NOT NULL THEN RAISE EXCEPTION 'FALHA: contato alheio no insert'; END IF;
  UPDATE public.receitas SET contato_id = current_setting('teste.contato_b')::uuid WHERE id = v_r.id
  RETURNING * INTO v_r;
  IF v_r.contato_id IS DISTINCT FROM v_c.id THEN
    RAISE EXCEPTION 'FALHA: contato alheio na alteração %', row_to_json(v_r);
  END IF;

  -- a tela manda contato_id nulo com texto livre: resolve pelo nome, como no insert (nome novo ou o mesmo)
  UPDATE public.receitas SET cliente = 'Loja Nova', contato_id = NULL WHERE id = v_r.id RETURNING * INTO v_r;
  IF (SELECT nome FROM public.contatos WHERE id = v_r.contato_id) IS DISTINCT FROM 'Loja Nova' THEN
    RAISE EXCEPTION 'FALHA: contato nulo com texto novo %', row_to_json(v_r);
  END IF;
  UPDATE public.receitas SET contato_id = NULL WHERE id = v_r.id RETURNING * INTO v_r;
  IF (SELECT nome FROM public.contatos WHERE id = v_r.contato_id) IS DISTINCT FROM 'Loja Nova' THEN
    RAISE EXCEPTION 'FALHA: contato nulo com o mesmo texto %', row_to_json(v_r);
  END IF;
  -- escolher outro contato continua valendo, mesmo com o texto antigo
  UPDATE public.receitas SET contato_id = v_c.id WHERE id = v_r.id RETURNING * INTO v_r;
  IF v_r.contato_id IS DISTINCT FROM v_c.id OR v_r.cliente <> 'Loja Nova' THEN
    RAISE EXCEPTION 'FALHA: escolha explícita %', row_to_json(v_r);
  END IF;
  -- texto apagado com contato nulo desliga
  UPDATE public.receitas SET cliente = NULL, contato_id = NULL WHERE id = v_r.id RETURNING * INTO v_r;
  IF v_r.contato_id IS NOT NULL OR v_r.cliente IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: texto nulo %', row_to_json(v_r);
  END IF;

  -- excluir o contato: o vínculo some e o texto fica
  DELETE FROM public.contatos WHERE id = v_c.id;
  SELECT * INTO v_d FROM public.despesas WHERE id = v_d.id;
  IF v_d.contato_id IS NOT NULL OR v_d.fornecedor IS DISTINCT FROM 'Maria Silva' THEN
    RAISE EXCEPTION 'FALHA: exclusão do contato %', row_to_json(v_d);
  END IF;
  IF EXISTS (SELECT 1 FROM public.contatos WHERE nome_normalizado = 'maria silva') THEN
    RAISE EXCEPTION 'FALHA: exclusão recriou o contato';
  END IF;
END $$;

-- A (pessoal, ativo): não vê os contatos dos outros, não grava neles e o gatilho não cria contato
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
DO $$
DECLARE
  v_dash constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_r public.receitas;
  v_n integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.contatos) THEN RAISE EXCEPTION 'FALHA: A vê contatos de outros'; END IF;
  BEGIN
    INSERT INTO public.contatos (user_id, dashboard_id, nome)
    VALUES (auth.uid(), 'cccccccc-1111-0000-0000-000000000003', 'Intruso');
    RAISE EXCEPTION 'FALHA: contato em perfil alheio';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.contatos SET nome = 'Intruso';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: A alterou contatos alheios'; END IF;
  DELETE FROM public.contatos;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: A apagou contatos alheios'; END IF;

  INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, cliente)
  VALUES (auth.uid(), v_dash, '2026-12-01', 'Freela', 'freelance', 100, 'pix', 'Maria Silva') RETURNING * INTO v_r;
  IF v_r.contato_id IS NOT NULL OR EXISTS (SELECT 1 FROM public.contatos) THEN
    RAISE EXCEPTION 'FALHA: perfil pessoal criou contato';
  END IF;
END $$;

-- B (sem assinatura): lê o próprio contato e não grava
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false);
DO $$
DECLARE v_n integer;
BEGIN
  IF (SELECT count(*) FROM public.contatos) <> 1 THEN RAISE EXCEPTION 'FALHA: B não lê o próprio contato'; END IF;
  BEGIN
    INSERT INTO public.contatos (user_id, dashboard_id, nome)
    VALUES (auth.uid(), 'bbbbbbbb-1111-0000-0000-000000000002', 'Sem pagar');
    RAISE EXCEPTION 'FALHA: paywall no insert';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.contatos SET nome = 'Outro';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: paywall na alteração'; END IF;
END $$;
RESET ROLE;
