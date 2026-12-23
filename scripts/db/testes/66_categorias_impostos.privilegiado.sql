-- Fase 2 (Tarefa 4): categorias por perfil e "Contas e Compromissos" dos perfis pessoais convertidas em despesas,
-- como postgres. A migração já rodou o backfill e a conversão sobre o banco vazio; aqui as duas funções rodam de
-- novo sobre linhas gravadas como antes (categoria sem perfil, imposto sem despesa convertida).

-- (dados de teste) segundo perfil de A, empresarial, criado pelo backend (sem limite de plano)
INSERT INTO public.user_dashboards (id, user_id, name, type, is_default)
VALUES ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Freela de A', 'business', false);

-- (dados de teste) categorias antigas, gravadas sem perfil: o gatilho fica desligado só para estes inserts.
-- D não tem perfil nenhum.
ALTER TABLE public.categorias_personalizadas DISABLE TRIGGER ensure_categoria_dashboard_trigger;
INSERT INTO public.categorias_personalizadas (id, user_id, nome, tipo) VALUES
  ('aaaaaaaa-cccc-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Pets', 'despesa'),
  ('dddddddd-cccc-0000-0000-000000000004', 'dddddddd-0000-0000-0000-000000000004', 'Pets', 'despesa');
ALTER TABLE public.categorias_personalizadas ENABLE TRIGGER ensure_categoria_dashboard_trigger;

-- Categorias: backfill para o perfil padrão e único por perfil
DO $$
DECLARE
  v_a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_d constant uuid := 'dddddddd-0000-0000-0000-000000000004';
  v_pessoal constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_freela constant uuid := 'aaaaaaaa-2222-0000-0000-000000000001';
  v_n integer;
BEGIN
  v_n := public._preencher_perfil_das_categorias();
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: backfill preencheu % categorias (esperada 1)', v_n; END IF;
  IF (SELECT dashboard_id FROM public.categorias_personalizadas WHERE id = 'aaaaaaaa-cccc-0000-0000-000000000001')
     IS DISTINCT FROM v_pessoal THEN
    RAISE EXCEPTION 'FALHA: categoria antiga de A não foi para o perfil padrão';
  END IF;
  -- usuário sem perfil padrão: a linha continua sem perfil
  IF (SELECT dashboard_id FROM public.categorias_personalizadas WHERE id = 'dddddddd-cccc-0000-0000-000000000004')
     IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: categoria de usuário sem perfil ganhou perfil';
  END IF;
  -- reaplicar não muda nada
  v_n := public._preencher_perfil_das_categorias();
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: backfill reaplicado preencheu % categorias', v_n; END IF;

  -- mesmo nome e tipo no outro perfil de A: aceito
  INSERT INTO public.categorias_personalizadas (user_id, dashboard_id, nome, tipo) VALUES (v_a, v_freela, 'Pets', 'despesa');
  IF (SELECT count(*) FROM public.categorias_personalizadas WHERE user_id = v_a AND nome = 'Pets') <> 2 THEN
    RAISE EXCEPTION 'FALHA: o mesmo nome nos dois perfis de A';
  END IF;

  -- repetido no mesmo perfil: recusado (23505), com o perfil escolhido ou preenchido pelo gatilho
  BEGIN
    INSERT INTO public.categorias_personalizadas (user_id, dashboard_id, nome, tipo) VALUES (v_a, v_freela, 'Pets', 'despesa');
    RAISE EXCEPTION 'FALHA: nome repetido no mesmo perfil foi aceito';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.categorias_personalizadas (user_id, nome, tipo) VALUES (v_a, 'Pets', 'despesa');
    RAISE EXCEPTION 'FALHA: nome repetido no perfil padrão (sem dashboard_id) foi aceito';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- sem perfil (D): continua único por usuário
  BEGIN
    INSERT INTO public.categorias_personalizadas (user_id, nome, tipo) VALUES (v_d, 'Pets', 'despesa');
    RAISE EXCEPTION 'FALHA: nome repetido sem perfil foi aceito';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
END $$;

-- Insert sem dashboard_id pela API (app ou n8n): cai no perfil padrão
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true),
       set_config('request.jwt.claim.role', 'authenticated', true);
DO $$
DECLARE
  v_c public.categorias_personalizadas;
BEGIN
  INSERT INTO public.categorias_personalizadas (user_id, nome, tipo) VALUES (auth.uid(), 'Academia', 'despesa')
  RETURNING * INTO v_c;
  IF v_c.dashboard_id IS DISTINCT FROM 'aaaaaaaa-1111-0000-0000-000000000001'::uuid THEN
    RAISE EXCEPTION 'FALHA: insert sem dashboard_id foi para %', v_c.dashboard_id;
  END IF;

  -- as funções da migração não são RPC pública
  BEGIN
    PERFORM public._migrar_impostos_legados('personal');
    RAISE EXCEPTION 'FALHA: authenticated executou a conversão dos impostos';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public._preencher_perfil_das_categorias();
    RAISE EXCEPTION 'FALHA: authenticated executou o backfill das categorias';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true);

DO $$ BEGIN
  IF has_function_privilege('anon', 'public._migrar_impostos_legados(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._migrar_impostos_legados(text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public._preencher_perfil_das_categorias()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._preencher_perfil_das_categorias()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._gerar_recorrencias_impostos(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: função interna executável por anon/authenticated';
  END IF;
END $$;

-- Conversão dos impostos. "Hoje" fixo só nesta transação (como em 32_imposto_antecedencia).
CREATE OR REPLACE FUNCTION public.hoje_brasil() RETURNS date LANGUAGE sql STABLE AS $f$ SELECT date '2026-12-05' $f$;

-- (dados de teste) imposto antigo sem perfil: o gatilho que preenche o perfil fica desligado só para este insert
-- O gatilho que converte na inserção também: estas linhas são as que já existiam quando a migração rodou.
ALTER TABLE public.impostos DISABLE TRIGGER converter_imposto_inserido;
ALTER TABLE public.impostos DISABLE TRIGGER ensure_imposto_dashboard_trigger;
INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago)
VALUES ('aaaaaaaa-0000-0000-0000-000000000001', NULL, 'taxa', 'Taxa sem perfil', 45, '2026-10-05', false);
ALTER TABLE public.impostos ENABLE TRIGGER ensure_imposto_dashboard_trigger;

DO $$
DECLARE
  v_a constant uuid := 'aaaaaaaa-0000-0000-0000-000000000001';
  v_c constant uuid := 'cccccccc-0000-0000-0000-000000000003';
  v_pessoal constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_freela constant uuid := 'aaaaaaaa-2222-0000-0000-000000000001';
  v_empresa constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  v_principal constant uuid := (SELECT id FROM public.contas_financeiras WHERE dashboard_id = v_pessoal AND principal);
  v_sem_perfil constant bigint := (SELECT id FROM public.impostos WHERE descricao = 'Taxa sem perfil');
  v_pago bigint;
  v_pendente bigint;
  v_percentual bigint;
  v_do_freela bigint;
  v_da_empresa bigint;
  v_recorrente bigint;
  v_sem_regra bigint;
  v_sem_data bigint;
  v_apagado bigint;
  v_impostos_antes text;
  v_n integer;
  v_d public.despesas;
BEGIN
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago)
  VALUES (v_a, v_pessoal, 'imposto', 'IPTU parcela 11', 120.50, '2026-11-10', true) RETURNING id INTO v_pago;
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago)
  VALUES (v_a, v_pessoal, 'taxa', 'Condomínio', 650, '2026-12-10', false) RETURNING id INTO v_pendente;
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, valor_tipo, vencimento, pago)
  VALUES (v_a, v_pessoal, 'imposto', 'Alíquota antiga', 6, 'porcentagem', '2026-12-20', false) RETURNING id INTO v_percentual;
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago)
  VALUES (v_a, v_freela, 'imposto', 'DAS do freela', 75, '2026-12-20', false) RETURNING id INTO v_do_freela;
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago)
  VALUES (v_c, v_empresa, 'imposto', 'ISS', 300, '2026-12-15', false) RETURNING id INTO v_da_empresa;
  -- recorrente com regra (o gerador antigo recorria): a despesa passa a recorrer
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago, recorrente,
                               tipo_recorrencia, proxima_data)
  VALUES (v_a, v_pessoal, 'taxa', 'Internet', 99.90, '2026-11-20', true, true, 'mensal', '2026-12-20')
  RETURNING id INTO v_recorrente;
  -- recorrente antigo sem regra (sem periodicidade; ou sem próxima data): o gerador antigo ignorava, vira despesa simples
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago, recorrente)
  VALUES (v_a, v_pessoal, 'taxa', 'Seguro antigo', 210, '2026-09-15', false, true) RETURNING id INTO v_sem_regra;
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago, recorrente,
                               tipo_recorrencia)
  VALUES (v_a, v_pessoal, 'taxa', 'Mensalidade', 80, '2026-08-01', false, true, 'mensal') RETURNING id INTO v_sem_data;

  -- retrato de impostos sem migrado_em (a única coluna que a conversão preenche)
  SELECT string_agg((to_jsonb(i) - 'migrado_em')::text, ',' ORDER BY i.id) INTO v_impostos_antes FROM public.impostos i;

  v_n := public._migrar_impostos_legados('personal');
  IF v_n <> 6 THEN RAISE EXCEPTION 'FALHA: conversão criou % despesas (esperadas 6)', v_n; END IF;

  -- pessoal fixo pago → despesa paga em impostos-taxas, mesma data, descrição e valor
  SELECT * INTO v_d FROM public.despesas WHERE legado_imposto_id = v_pago;
  IF v_d.id IS NULL OR v_d.user_id <> v_a OR v_d.dashboard_id <> v_pessoal OR v_d.categoria <> 'impostos-taxas'
     OR v_d.categoria_personalizada IS NOT NULL OR v_d.descricao <> 'IPTU parcela 11' OR v_d.valor <> 120.50
     OR v_d.data <> '2026-11-10' OR v_d.status <> 'paga' OR v_d.data_pagamento IS DISTINCT FROM '2026-11-10'::date
     OR v_d.competencia <> '2026-11-01' OR v_d.conta_id IS DISTINCT FROM v_principal OR v_d.origem <> 'app'
     OR v_d.recorrente OR v_d.tipo_recorrencia IS NOT NULL OR v_d.proxima_data IS NOT NULL
     OR v_d.status_recorrencia IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: despesa do imposto pago %', row_to_json(v_d);
  END IF;

  -- pessoal pendente → pendente, sem data de pagamento
  SELECT * INTO v_d FROM public.despesas WHERE legado_imposto_id = v_pendente;
  IF v_d.id IS NULL OR v_d.status <> 'pendente' OR v_d.data_pagamento IS NOT NULL OR v_d.data <> '2026-12-10'
     OR v_d.valor <> 650 OR v_d.categoria <> 'impostos-taxas' OR v_d.recorrente THEN
    RAISE EXCEPTION 'FALHA: despesa do imposto pendente %', row_to_json(v_d);
  END IF;

  -- imposto sem perfil → perfil padrão do usuário
  SELECT * INTO v_d FROM public.despesas WHERE legado_imposto_id = v_sem_perfil;
  IF v_d.id IS NULL OR v_d.dashboard_id IS DISTINCT FROM v_pessoal OR v_d.conta_id IS DISTINCT FROM v_principal THEN
    RAISE EXCEPTION 'FALHA: imposto sem perfil %', row_to_json(v_d);
  END IF;

  -- percentual, perfil empresarial (de A ou de C): não convertidos
  IF EXISTS (SELECT 1 FROM public.despesas WHERE legado_imposto_id IN (v_percentual, v_do_freela, v_da_empresa)) THEN
    RAISE EXCEPTION 'FALHA: percentual ou imposto de perfil empresarial foi convertido';
  END IF;

  -- recorrente com regra → despesa recorrente com a mesma próxima data, "a pagar", âncora no dia do vencimento
  SELECT * INTO v_d FROM public.despesas WHERE legado_imposto_id = v_recorrente;
  IF v_d.id IS NULL OR NOT v_d.recorrente OR v_d.tipo_recorrencia <> 'mensal' OR v_d.proxima_data <> '2026-12-20'
     OR v_d.status_recorrencia <> 'pendente' OR v_d.status <> 'paga' OR v_d.data <> '2026-11-20'
     OR (v_d.configuracao_recorrencia ->> 'dia_ancora')::integer IS DISTINCT FROM 20 THEN
    RAISE EXCEPTION 'FALHA: despesa do imposto recorrente %', row_to_json(v_d);
  END IF;

  -- recorrente antigo sem regra → despesa simples, sem nenhuma coluna de recorrência
  IF EXISTS (SELECT 1 FROM public.despesas
             WHERE legado_imposto_id IN (v_sem_regra, v_sem_data)
               AND (recorrente OR tipo_recorrencia IS NOT NULL OR proxima_data IS NOT NULL
                    OR status_recorrencia IS NOT NULL OR configuracao_recorrencia IS NOT NULL))
     OR (SELECT count(*) FROM public.despesas WHERE legado_imposto_id IN (v_sem_regra, v_sem_data)) <> 2 THEN
    RAISE EXCEPTION 'FALHA: recorrente sem regra deveria virar despesa simples';
  END IF;

  -- em impostos, só migrado_em mudou: preenchido nos convertidos, nulo no percentual e nos empresariais
  IF (SELECT string_agg((to_jsonb(i) - 'migrado_em')::text, ',' ORDER BY i.id) FROM public.impostos i)
     IS DISTINCT FROM v_impostos_antes THEN
    RAISE EXCEPTION 'FALHA: a conversão alterou a tabela impostos além de migrado_em';
  END IF;
  IF (SELECT count(*) FROM public.impostos
      WHERE id IN (v_pago, v_pendente, v_sem_perfil, v_recorrente, v_sem_regra, v_sem_data) AND migrado_em IS NOT NULL) <> 6
     OR EXISTS (SELECT 1 FROM public.impostos
                WHERE id IN (v_percentual, v_do_freela, v_da_empresa) AND migrado_em IS NOT NULL) THEN
    RAISE EXCEPTION 'FALHA: migrado_em deveria marcar só os impostos convertidos';
  END IF;

  -- rodar de novo: 0 e sem duplicatas
  v_n := public._migrar_impostos_legados('personal');
  IF v_n <> 0 THEN RAISE EXCEPTION 'FALHA: conversão reaplicada criou % despesas', v_n; END IF;
  IF (SELECT count(*) FROM public.despesas WHERE legado_imposto_id IS NOT NULL) <> 6 THEN
    RAISE EXCEPTION 'FALHA: conversão reaplicada duplicou despesas';
  END IF;

  -- tipo de perfil desconhecido é recusado (não converte nada em silêncio)
  BEGIN
    PERFORM public._migrar_impostos_legados('pessoal');
    RAISE EXCEPTION 'FALHA: tipo de perfil inválido aceito';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- Recorrência (hoje 05/12). C tem um imposto recorrente de perfil empresarial, não convertido.
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, recorrente,
                               tipo_recorrencia, proxima_data)
  VALUES (v_c, v_empresa, 'imposto', 'DAS', 80, '2026-11-25', true, 'mensal', '2026-12-25');

  -- Imposto recorrente convertido cuja despesa o usuário apagou: o imposto continua migrado
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago, recorrente,
                               tipo_recorrencia, proxima_data)
  VALUES (v_a, v_pessoal, 'taxa', 'Streaming', 39.90, '2026-11-28', false, true, 'mensal', '2026-12-28')
  RETURNING id INTO v_apagado;
  v_n := public._migrar_impostos_legados('personal');
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: conversão do Streaming criou % despesas (esperada 1)', v_n; END IF;
  DELETE FROM public.despesas WHERE legado_imposto_id = v_apagado;

  PERFORM public.processar_transacoes_recorrentes_usuario(v_a);  -- app
  PERFORM public.processar_impostos_recorrentes(), public.processar_despesas_recorrentes();  -- cron

  -- apagar a despesa convertida não reativa o gerador de impostos, e a conversão não a recria
  IF (SELECT count(*) FROM public.impostos WHERE user_id = v_a AND descricao = 'Streaming') <> 1
     OR (SELECT proxima_data FROM public.impostos WHERE id = v_apagado) <> '2026-12-28' THEN
    RAISE EXCEPTION 'FALHA: apagar a despesa convertida reativou o gerador de impostos';
  END IF;
  v_n := public._migrar_impostos_legados('personal');
  IF v_n <> 0 OR EXISTS (SELECT 1 FROM public.despesas WHERE descricao LIKE 'Streaming%') THEN
    RAISE EXCEPTION 'FALHA: a conversão recriou a despesa apagada (criou %)', v_n;
  END IF;

  -- o imposto convertido não gera mais cópias em impostos nem avança
  IF (SELECT count(*) FROM public.impostos WHERE user_id = v_a AND descricao = 'Internet') <> 1
     OR (SELECT proxima_data FROM public.impostos WHERE id = v_recorrente) <> '2026-12-20' THEN
    RAISE EXCEPTION 'FALHA: o imposto convertido gerou cópia em impostos';
  END IF;
  -- a despesa convertida gera a próxima "a pagar" (uma, até um período à frente) na conta principal
  IF (SELECT count(*) FROM public.despesas
      WHERE descricao = 'Internet (Recorrente)' AND data = '2026-12-20' AND status = 'pendente' AND valor = 99.90
        AND categoria = 'impostos-taxas' AND dashboard_id = v_pessoal AND conta_id = v_principal
        AND origem = 'recorrencia' AND legado_imposto_id IS NULL) <> 1
     OR (SELECT count(*) FROM public.despesas WHERE descricao LIKE 'Internet%') <> 2 THEN
    RAISE EXCEPTION 'FALHA: a despesa convertida não gerou a próxima ocorrência pendente';
  END IF;
  IF (SELECT proxima_data FROM public.despesas WHERE legado_imposto_id = v_recorrente) <> '2027-01-20' THEN
    RAISE EXCEPTION 'FALHA: próxima data da despesa convertida deveria ir para 20/01';
  END IF;
  -- recorrente sem regra não gera nada, nem em despesas nem em impostos
  IF EXISTS (SELECT 1 FROM public.despesas WHERE descricao IN ('Seguro antigo (Recorrente)', 'Mensalidade (Recorrente)'))
     OR (SELECT count(*) FROM public.impostos WHERE descricao IN ('Seguro antigo', 'Mensalidade')) <> 2 THEN
    RAISE EXCEPTION 'FALHA: recorrente sem regra gerou ocorrência';
  END IF;
  -- o imposto não convertido (empresarial) continua no gerador antigo
  IF NOT EXISTS (SELECT 1 FROM public.impostos
                 WHERE user_id = v_c AND descricao = 'DAS' AND vencimento = '2026-12-25' AND NOT recorrente AND NOT pago) THEN
    RAISE EXCEPTION 'FALHA: imposto não convertido deixou de gerar a próxima obrigação';
  END IF;
END $$;

-- Depois da migração: imposto fixo inserido no perfil pessoal vira despesa na hora --------------------
ALTER TABLE public.impostos ENABLE TRIGGER converter_imposto_inserido;

-- (dados de teste) um imposto de C, alvo do legado_imposto_id alheio
SELECT set_config('teste.imposto_c', (SELECT min(id)::text FROM public.impostos
                                      WHERE user_id = 'cccccccc-0000-0000-0000-000000000003'), true);

-- como o app/n8n, pela API
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true),
       set_config('request.jwt.claim.role', 'authenticated', true);
DO $$
DECLARE
  v_pessoal constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_freela constant uuid := 'aaaaaaaa-2222-0000-0000-000000000001';
  v_fixo bigint;
  v_percentual bigint;
  v_empresarial bigint;
  v_d public.despesas;
BEGIN
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago)
  VALUES (auth.uid(), v_pessoal, 'taxa', 'IPVA novo', 900, '2026-12-22', false) RETURNING id INTO v_fixo;
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, valor_tipo, vencimento)
  VALUES (auth.uid(), v_pessoal, 'imposto', 'Percentual novo', 5, 'porcentagem', '2026-12-22')
  RETURNING id INTO v_percentual;
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento)
  VALUES (auth.uid(), v_freela, 'imposto', 'DAS novo', 70, '2026-12-22') RETURNING id INTO v_empresarial;

  SELECT * INTO v_d FROM public.despesas WHERE legado_imposto_id = v_fixo;
  IF v_d.id IS NULL OR v_d.dashboard_id <> v_pessoal OR v_d.valor <> 900 OR v_d.status <> 'pendente'
     OR v_d.categoria <> 'impostos-taxas'
     OR (SELECT migrado_em FROM public.impostos WHERE id = v_fixo) IS NULL THEN
    RAISE EXCEPTION 'FALHA: imposto fixo novo do pessoal não virou despesa %', row_to_json(v_d);
  END IF;
  IF EXISTS (SELECT 1 FROM public.despesas WHERE legado_imposto_id IN (v_percentual, v_empresarial))
     OR EXISTS (SELECT 1 FROM public.impostos WHERE id IN (v_percentual, v_empresarial) AND migrado_em IS NOT NULL) THEN
    RAISE EXCEPTION 'FALHA: percentual ou empresarial convertido na inserção';
  END IF;

  BEGIN
    PERFORM public._converter_imposto_legado(v_empresarial, 'business');
    RAISE EXCEPTION 'FALHA: authenticated executou a conversão de uma linha';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  -- legado_imposto_id é do backend: o cliente não grava o imposto de outra pessoa nem troca a marca
  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, legado_imposto_id)
  VALUES (auth.uid(), v_pessoal, '2026-12-22', 'Intrusa', 'outros', 1, 'pix',
          current_setting('teste.imposto_c')::bigint) RETURNING * INTO v_d;
  IF v_d.legado_imposto_id IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: cliente gravou legado_imposto_id %', v_d.legado_imposto_id;
  END IF;
  UPDATE public.despesas SET legado_imposto_id = current_setting('teste.imposto_c')::bigint
  WHERE id = v_d.id RETURNING * INTO v_d;
  IF v_d.legado_imposto_id IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: cliente alterou legado_imposto_id para %', v_d.legado_imposto_id;
  END IF;
  UPDATE public.despesas SET legado_imposto_id = NULL WHERE legado_imposto_id = v_fixo;
  IF NOT EXISTS (SELECT 1 FROM public.despesas WHERE legado_imposto_id = v_fixo) THEN
    RAISE EXCEPTION 'FALHA: cliente apagou a marca da despesa convertida';
  END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true);

-- Conversão que falha não recusa o imposto
ALTER TABLE public.despesas ADD CONSTRAINT teste_recusa CHECK (descricao <> 'Recusado') NOT VALID;
DO $$
DECLARE
  v_id bigint;
BEGIN
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'taxa', 'Recusado', 10,
          '2026-12-22') RETURNING id INTO v_id;
  IF NOT EXISTS (SELECT 1 FROM public.impostos WHERE id = v_id AND migrado_em IS NULL) THEN
    RAISE EXCEPTION 'FALHA: o imposto que não converteu deveria ficar em impostos';
  END IF;
END $$;
ALTER TABLE public.despesas DROP CONSTRAINT teste_recusa;

-- Orçamento acompanha a categoria -------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true),
       set_config('request.jwt.claim.role', 'authenticated', true);
DO $$
DECLARE
  v_pessoal constant uuid := 'aaaaaaaa-1111-0000-0000-000000000001';
  v_freela constant uuid := 'aaaaaaaa-2222-0000-0000-000000000001';
  v_despesa uuid;
  v_receita uuid;
  v_n integer;
BEGIN
  INSERT INTO public.categorias_personalizadas (user_id, dashboard_id, nome, tipo)
  VALUES (auth.uid(), v_pessoal, 'Horta', 'despesa') RETURNING id INTO v_despesa;
  INSERT INTO public.categorias_personalizadas (user_id, dashboard_id, nome, tipo)
  VALUES (auth.uid(), v_pessoal, 'Horta', 'receita') RETURNING id INTO v_receita;
  INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, categoria_personalizada, valor_mensal) VALUES
    (auth.uid(), v_pessoal, 'outros', 'Horta', 100),
    (auth.uid(), v_freela, 'outros', 'Horta', 70);

  -- renomear a categoria de entrada com o mesmo nome não mexe no limite
  UPDATE public.categorias_personalizadas SET nome = 'Feira' WHERE id = v_receita;
  IF NOT EXISTS (SELECT 1 FROM public.orcamentos WHERE dashboard_id = v_pessoal AND categoria_personalizada = 'Horta') THEN
    RAISE EXCEPTION 'FALHA: renomear a categoria de entrada moveu o limite';
  END IF;
  -- renomear a de gasto leva o limite, só no perfil dela
  UPDATE public.categorias_personalizadas SET nome = 'Jardim' WHERE id = v_despesa;
  IF (SELECT valor_mensal FROM public.orcamentos WHERE dashboard_id = v_pessoal AND categoria_personalizada = 'Jardim')
     IS DISTINCT FROM 100
     OR NOT EXISTS (SELECT 1 FROM public.orcamentos WHERE dashboard_id = v_freela AND categoria_personalizada = 'Horta') THEN
    RAISE EXCEPTION 'FALHA: o limite não seguiu a categoria renomeada';
  END IF;
  -- renomear para um nome que já tem limite (órfão): a categoria é renomeada e os dois limites ficam
  INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, categoria_personalizada, valor_mensal)
  VALUES (auth.uid(), v_pessoal, 'outros', 'Quintal', 30);
  UPDATE public.categorias_personalizadas SET nome = 'Quintal' WHERE id = v_despesa;
  IF (SELECT count(*) FROM public.orcamentos WHERE dashboard_id = v_pessoal
      AND categoria_personalizada IN ('Jardim', 'Quintal')) <> 2
     OR (SELECT nome FROM public.categorias_personalizadas WHERE id = v_despesa) <> 'Quintal' THEN
    RAISE EXCEPTION 'FALHA: conflito de nome no orçamento';
  END IF;
  -- remover como o app (ativo = false) apaga o limite
  UPDATE public.categorias_personalizadas SET ativo = false WHERE id = v_despesa;
  IF EXISTS (SELECT 1 FROM public.orcamentos WHERE dashboard_id = v_pessoal AND categoria_personalizada = 'Quintal') THEN
    RAISE EXCEPTION 'FALHA: desativar a categoria deixou o limite';
  END IF;
  -- apagar de vez (DELETE) também
  INSERT INTO public.categorias_personalizadas (user_id, dashboard_id, nome, tipo)
  VALUES (auth.uid(), v_pessoal, 'Aquário', 'ambos') RETURNING id INTO v_despesa;
  INSERT INTO public.orcamentos (user_id, dashboard_id, categoria, categoria_personalizada, valor_mensal)
  VALUES (auth.uid(), v_pessoal, 'outros', 'Aquário', 40);
  DELETE FROM public.categorias_personalizadas WHERE id = v_despesa;
  IF EXISTS (SELECT 1 FROM public.orcamentos WHERE categoria_personalizada = 'Aquário') THEN
    RAISE EXCEPTION 'FALHA: apagar a categoria deixou o limite';
  END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true);
