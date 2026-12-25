-- Fase 3 (Tarefa 6): folha (salvar_membro_folha) e retirada do sócio, como os roles da API.

-- (dados de teste, pelo backend) perfil pessoal de C, um cartão na empresa e outro no pessoal
SET ROLE service_role;
SELECT set_config('request.jwt.claim.sub', '', false),
       set_config('request.jwt.claim.role', 'service_role', false);
INSERT INTO public.user_dashboards (id, user_id, name, type)
VALUES ('cccccccc-7070-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000003', 'Pessoal de C', 'personal');
INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, dia_fechamento, dia_vencimento) VALUES
  ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', 'Cartão PJ', 'cartao_credito', 1, 10),
  ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-7070-0000-0000-000000000003', 'Cartão PF', 'cartao_credito', 1, 10);

-- Datas e privilégios
DO $$ BEGIN
  IF public.proximo_dia_de_pagamento('2026-12-24', 5) <> '2027-01-05'
     OR public.proximo_dia_de_pagamento('2026-12-05', 5) <> '2026-12-05'
     OR public.proximo_dia_de_pagamento('2027-02-01', 31) <> '2027-02-28'
     OR public.proximo_dia_de_pagamento('2027-01-31', 30) <> '2027-02-28' THEN
    RAISE EXCEPTION 'FALHA: proximo_dia_de_pagamento';
  END IF;
  IF has_function_privilege('anon', 'public.salvar_membro_folha(uuid, uuid, text, text, numeric, text, integer, boolean)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.registrar_retirada(uuid, text, numeric, date, uuid, text, uuid, uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.excluir_retirada(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._sincronizar_folha(uuid, boolean)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._folha_data_livre(uuid, uuid, text, date, integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public._backfill_folha()', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.salvar_membro_folha(uuid, uuid, text, text, numeric, text, integer, boolean)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.registrar_retirada(uuid, text, numeric, date, uuid, text, uuid, uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.excluir_retirada(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FALHA: privilégios das funções novas';
  END IF;
END $$;

-- C (PRO Empresarial): folha
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$
DECLARE
  v_dash constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  v_hoje date := public.hoje_brasil();
  v_d date := public.proximo_dia_de_pagamento(public.hoje_brasil(), 5);
  v_d10 date := public.proximo_dia_de_pagamento(public.hoje_brasil(), 10);
  v_id uuid;
  v_m public.equipe_membros;
  v_x public.despesas;
  v_n integer;
BEGIN
  -- membro novo
  v_id := public.salvar_membro_folha(v_dash, NULL, '  João Lima ', 'funcionario', 3000, 'mensal', 5);
  SELECT * INTO v_m FROM public.equipe_membros WHERE id = v_id;
  IF v_m.nome <> 'João Lima' OR v_m.status <> 'ativo' OR v_m.tipo <> 'funcionario' OR v_m.dia_pagamento <> 5
     OR v_m.salario <> 3000 OR v_m.cargo <> 'Funcionário' OR v_m.email <> '' THEN
    RAISE EXCEPTION 'FALHA: membro novo %', row_to_json(v_m);
  END IF;
  IF (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id) <> 1 THEN
    RAISE EXCEPTION 'FALHA: esperava uma despesa do membro';
  END IF;
  SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id;
  IF v_x.status <> 'pendente' OR v_x.categoria <> 'salarios' OR v_x.descricao <> 'Salário — João Lima'
     OR v_x.data <> v_d OR v_x.competencia <> date_trunc('month', v_d)::date OR v_x.valor <> 3000
     OR v_x.dashboard_id <> v_dash OR v_x.fornecedor IS NOT NULL OR v_x.contato_id IS NOT NULL
     OR v_x.forma_pagamento <> 'pix' OR v_x.origem <> 'app' OR NOT v_x.recorrente
     OR v_x.tipo_recorrencia <> 'mensal' OR v_x.status_recorrencia <> 'pendente'
     OR v_x.proxima_data <> public.proxima_ocorrencia(v_d, 'mensal', 5)
     OR (v_x.configuracao_recorrencia ->> 'dia_ancora') <> '5'
     OR v_x.conta_id IS DISTINCT FROM (SELECT id FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal) THEN
    RAISE EXCEPTION 'FALHA: conta a pagar do membro novo %', row_to_json(v_x);
  END IF;

  -- salvar de novo com outro valor
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'João Lima', 'funcionario', 3500, 'mensal', 5);
  IF EXISTS (SELECT 1 FROM public.despesas WHERE equipe_membro_id = v_id AND valor <> 3500)
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id) <> 1
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente) <> 1 THEN
    RAISE EXCEPTION 'FALHA: reprogramar o valor';
  END IF;

  -- mudar o dia de pagamento
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'João Lima', 'funcionario', 3500, 'mensal', 10);
  SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id;
  IF v_x.data <> v_d10 OR v_x.competencia <> date_trunc('month', v_d10)::date OR NOT v_x.recorrente
     OR v_x.proxima_data <> public.proxima_ocorrencia(v_d10, 'mensal', 10)
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente) <> 1 THEN
    RAISE EXCEPTION 'FALHA: mudar o dia %', row_to_json(v_x);
  END IF;

  -- desligar: encerra a recorrência e mantém a pendente
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'João Lima', 'funcionario', 3500, 'mensal', 10, false);
  IF (SELECT status FROM public.equipe_membros WHERE id = v_id) <> 'inativo'
     OR EXISTS (SELECT 1 FROM public.despesas WHERE equipe_membro_id = v_id AND (recorrente OR proxima_data IS NOT NULL))
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND status = 'pendente') <> 1 THEN
    RAISE EXCEPTION 'FALHA: desligar';
  END IF;

  -- religar
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'João Lima', 'funcionario', 3500, 'mensal', 10, true);
  IF (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente) <> 1
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id) <> 1 THEN
    RAISE EXCEPTION 'FALHA: religar duplicou';
  END IF;

  -- mês já pago: salvar de novo não cria outra conta no mesmo mês
  SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id;
  PERFORM public.marcar_como_pago('despesa', v_x.id, v_hoje);
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'João Lima', 'funcionario', 3600, 'mensal', 10);
  SELECT count(*) INTO v_n FROM public.despesas WHERE equipe_membro_id = v_id;
  SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id AND status = 'pendente';
  IF v_n <> 2 OR v_x.data <> public.proxima_ocorrencia(v_d10, 'mensal', 10) OR NOT v_x.recorrente
     OR (SELECT count(DISTINCT competencia) FROM public.despesas WHERE equipe_membro_id = v_id) <> 2
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente) <> 1
     OR (SELECT valor FROM public.despesas WHERE equipe_membro_id = v_id AND status = 'paga') <> 3500 THEN
    RAISE EXCEPTION 'FALHA: salvar depois de pago (% linhas) %', v_n, row_to_json(v_x);
  END IF;

  -- excluir o membro encerra a recorrência
  DELETE FROM public.equipe_membros WHERE id = v_id;
  IF EXISTS (SELECT 1 FROM public.despesas WHERE descricao = 'Salário — João Lima'
             AND (recorrente OR proxima_data IS NOT NULL OR equipe_membro_id IS NOT NULL))
     OR (SELECT count(*) FROM public.despesas WHERE descricao = 'Salário — João Lima') <> 2 THEN
    RAISE EXCEPTION 'FALHA: excluir o membro';
  END IF;

  -- pró-labore
  v_id := public.salvar_membro_folha(v_dash, NULL, 'Ana Sócia', 'pro_labore', 4000, 'quinzenal', 5);
  SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id;
  IF v_x.categoria <> 'pro-labore' OR v_x.descricao <> 'Pró-labore — Ana Sócia' OR v_x.tipo_recorrencia <> 'quinzenal'
     OR v_x.proxima_data <> v_x.data + 15
     OR (SELECT cargo FROM public.equipe_membros WHERE id = v_id) <> 'Sócio (pró-labore)' THEN
    RAISE EXCEPTION 'FALHA: pró-labore %', row_to_json(v_x);
  END IF;
END $$;

-- entradas inválidas
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY[
    $q$'  ', 'funcionario', 10, 'mensal', 5$q$,
    $q$repeat('a', 121), 'funcionario', 10, 'mensal', 5$q$,
    $q$'X', 'estagiario', 10, 'mensal', 5$q$,
    $q$'X', 'funcionario', 0, 'mensal', 5$q$,
    $q$'X', 'funcionario', 'Infinity', 'mensal', 5$q$,
    $q$'X', 'funcionario', 'NaN', 'mensal', 5$q$,
    $q$'X', 'funcionario', 100000000, 'mensal', 5$q$,
    $q$'X', 'funcionario', NULL, 'mensal', 5$q$,
    $q$'X', 'funcionario', 10, 'anual', 5$q$,
    $q$'X', 'funcionario', 10, 'mensal', 32$q$,
    $q$'X', 'funcionario', 10, 'mensal', 0$q$
  ] LOOP
    BEGIN
      EXECUTE format('SELECT public.salvar_membro_folha(%L, NULL, %s)', 'cccccccc-1111-0000-0000-000000000003', r);
      RAISE EXCEPTION 'FALHA: aceitou %', r;
    EXCEPTION WHEN invalid_parameter_value THEN NULL;
    END;
  END LOOP;
  -- perfil de outro usuário, membro de outro perfil e perfil pessoal
  BEGIN
    PERFORM public.salvar_membro_folha('aaaaaaaa-1111-0000-0000-000000000001', NULL, 'X', 'funcionario', 10, 'mensal', 5);
    RAISE EXCEPTION 'FALHA: gravou no perfil de outro';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.salvar_membro_folha('cccccccc-1111-0000-0000-000000000003', gen_random_uuid(), 'X', 'funcionario', 10, 'mensal', 5);
    RAISE EXCEPTION 'FALHA: alterou membro que não é do perfil';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.salvar_membro_folha('cccccccc-7070-0000-0000-000000000003', NULL, 'X', 'funcionario', 10, 'mensal', 5);
    RAISE EXCEPTION 'FALHA: folha em perfil pessoal';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
END $$;

-- Correção 1 (R-F3-9): salvar sem mudar a agenda preserva as datas; meses pagos não ganham segunda conta
DO $$
DECLARE
  v_dash constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  v_user constant uuid := 'cccccccc-0000-0000-0000-000000000003';
  v_hoje date := public.hoje_brasil();
  v_dia integer := extract(day FROM public.hoje_brasil())::integer;
  v_outro_dia integer := extract(day FROM public.hoje_brasil() + 1)::integer;
  v_id uuid;
  v_x public.despesas;
  v_datas date[];
  v_proxima date;
  v_modelo integer;
BEGIN
  -- (a) mês seguinte pago adiantado + reprogramação (religar) + gerador: nenhuma segunda conta no mês
  v_id := public.salvar_membro_folha(v_dash, NULL, 'Adiantado', 'funcionario', 1000, 'mensal', v_dia);
  PERFORM public.processar_transacoes_recorrentes_usuario(v_user);
  SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id AND NOT recorrente;
  IF v_x.id IS NULL THEN RAISE EXCEPTION 'FALHA: o gerador não criou o mês seguinte'; END IF;
  PERFORM public.marcar_como_pago('despesa', v_x.id, v_hoje);
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'Adiantado', 'funcionario', 1000, 'mensal', v_dia, false);
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'Adiantado', 'funcionario', 1000, 'mensal', v_dia, true);
  PERFORM public.processar_transacoes_recorrentes_usuario(v_user);
  IF EXISTS (SELECT 1 FROM public.despesas WHERE equipe_membro_id = v_id GROUP BY competencia HAVING count(*) > 1)
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente) <> 1 THEN
    RAISE EXCEPTION 'FALHA: segunda conta no mês pago %', (SELECT jsonb_agg(jsonb_build_array(data, competencia, status))
                                                          FROM public.despesas WHERE equipe_membro_id = v_id);
  END IF;

  -- (d) mensal mudando só o nome: datas e proxima_data iguais (data ajustada à mão continua)
  v_id := public.salvar_membro_folha(v_dash, NULL, 'Nome Velho', 'funcionario', 1000, 'mensal', v_outro_dia);
  UPDATE public.despesas SET data = data + 1 WHERE equipe_membro_id = v_id;
  SELECT data, proxima_data INTO v_x.data, v_proxima FROM public.despesas WHERE equipe_membro_id = v_id;
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'Nome Novo', 'pro_labore', 1000, 'mensal', v_outro_dia);
  IF (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente AND data = v_x.data
        AND proxima_data = v_proxima AND descricao = 'Pró-labore — Nome Novo' AND categoria = 'pro-labore') <> 1
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id) <> 1 THEN
    RAISE EXCEPTION 'FALHA: mudar o nome mexeu na agenda';
  END IF;

  -- (b) semanal com pendentes futuras, mudando só o valor: mesmas datas, valor novo, 1 recorrente
  v_id := public.salvar_membro_folha(v_dash, NULL, 'Semanal', 'funcionario', 300, 'semanal', v_dia);
  PERFORM public.processar_transacoes_recorrentes_usuario(v_user);
  UPDATE public.despesas SET data = data + 1 WHERE equipe_membro_id = v_id;
  SELECT array_agg(data ORDER BY data) INTO v_datas FROM public.despesas WHERE equipe_membro_id = v_id;
  SELECT proxima_data INTO v_proxima FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente;
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'Semanal', 'funcionario', 350, 'semanal', v_dia);
  IF array_length(v_datas, 1) < 2
     OR (SELECT array_agg(data ORDER BY data) FROM public.despesas WHERE equipe_membro_id = v_id) <> v_datas
     OR EXISTS (SELECT 1 FROM public.despesas WHERE equipe_membro_id = v_id AND valor <> 350)
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente
           AND proxima_data = v_proxima) <> 1 THEN
    RAISE EXCEPTION 'FALHA: semanal mudando o valor %', v_datas;
  END IF;

  -- modelo já pago: a recorrência passa para a pendente, sem recriar a paga nem mudar a proxima_data
  SELECT id INTO v_modelo FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente;
  PERFORM public.marcar_como_pago('despesa', v_modelo, v_hoje);
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'Semanal', 'funcionario', 400, 'semanal', v_dia);
  SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente;
  IF v_x.id = v_modelo OR v_x.status <> 'pendente' OR v_x.valor <> 400 OR v_x.proxima_data <> v_proxima
     OR v_x.tipo_recorrencia <> 'semanal' OR v_x.status_recorrencia <> 'pendente'
     OR (SELECT valor FROM public.despesas WHERE id = v_modelo) <> 350
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id) <> array_length(v_datas, 1)
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente) <> 1 THEN
    RAISE EXCEPTION 'FALHA: modelo pago %', row_to_json(v_x);
  END IF;

  -- tudo pago: a próxima ocorrência (a da proxima_data) nasce com o valor novo
  PERFORM public.marcar_como_pago('despesa', v_x.id, v_hoje);
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'Semanal', 'funcionario', 450, 'semanal', v_dia);
  SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente;
  IF v_x.status <> 'pendente' OR v_x.data <> v_proxima OR v_x.valor <> 450 OR v_x.proxima_data <> v_proxima + 7
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND status = 'pendente') <> 1
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente) <> 1 THEN
    RAISE EXCEPTION 'FALHA: tudo pago %', row_to_json(v_x);
  END IF;

  -- (c) semanal mudando o dia: reprograma
  PERFORM public.salvar_membro_folha(v_dash, v_id, 'Semanal', 'funcionario', 450, 'semanal', v_outro_dia);
  SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente;
  IF v_x.data <> public.proximo_dia_de_pagamento(v_hoje, v_outro_dia) OR v_x.proxima_data <> v_x.data + 7
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND status = 'pendente') <> 1
     OR (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente) <> 1 THEN
    RAISE EXCEPTION 'FALHA: semanal mudando o dia %', row_to_json(v_x);
  END IF;
END $$;

-- C: retirada do sócio
DO $$
DECLARE
  v_emp constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  v_pes constant uuid := 'cccccccc-7070-0000-0000-000000000003';
  v_hoje date := public.hoje_brasil();
  v_outro_mes date := (date_trunc('month', public.hoje_brasil()) - interval '2 months')::date + 2;
  v_v uuid;
  v_d public.despesas;
  v_r public.receitas;
BEGIN
  v_v := public.registrar_retirada(v_emp, 'pro_labore', 5000, v_hoje, v_pes, '  Ana Sócia ');
  SELECT * INTO v_d FROM public.despesas WHERE vinculo_id = v_v;
  SELECT * INTO v_r FROM public.receitas WHERE vinculo_id = v_v;
  IF v_d.dashboard_id <> v_emp OR v_d.categoria <> 'pro-labore' OR v_d.descricao <> 'Pró-labore — Ana Sócia'
     OR v_d.fornecedor <> 'Ana Sócia' OR v_d.status <> 'paga' OR v_d.data_pagamento <> v_hoje
     OR v_d.origem <> 'app' OR v_d.forma_pagamento <> 'pix' OR v_d.valor <> 5000 OR v_d.contato_id IS NULL THEN
    RAISE EXCEPTION 'FALHA: despesa da retirada %', row_to_json(v_d);
  END IF;
  IF v_r.dashboard_id <> v_pes OR v_r.categoria <> 'pro-labore-lucros' OR v_r.descricao <> 'Pró-labore de Empresa'
     OR v_r.status <> 'paga' OR v_r.data_pagamento <> v_hoje OR v_r.valor <> 5000 THEN
    RAISE EXCEPTION 'FALHA: receita da retirada %', row_to_json(v_r);
  END IF;

  -- editar um lado propaga para o outro
  UPDATE public.despesas SET valor = 6000 WHERE vinculo_id = v_v;
  IF (SELECT valor FROM public.receitas WHERE vinculo_id = v_v) <> 6000 THEN
    RAISE EXCEPTION 'FALHA: valor não propagou';
  END IF;
  UPDATE public.receitas SET data = v_outro_mes WHERE vinculo_id = v_v;
  SELECT * INTO v_d FROM public.despesas WHERE vinculo_id = v_v;
  IF v_d.data <> v_outro_mes OR v_d.data_pagamento <> v_outro_mes
     OR v_d.competencia <> date_trunc('month', v_outro_mes)::date THEN
    RAISE EXCEPTION 'FALHA: data não propagou %', row_to_json(v_d);
  END IF;
  UPDATE public.despesas SET competencia = date_trunc('month', v_hoje)::date WHERE vinculo_id = v_v;
  SELECT * INTO v_r FROM public.receitas WHERE vinculo_id = v_v;
  IF v_r.competencia <> date_trunc('month', v_hoje)::date OR v_r.data <> v_outro_mes THEN
    RAISE EXCEPTION 'FALHA: competência não propagou %', row_to_json(v_r);
  END IF;
  -- baixa em outro mês mantém a competência dos dois lados
  PERFORM public.marcar_como_pago('despesa', v_d.id, v_hoje - 62);
  IF (SELECT count(*) FROM (
        SELECT competencia, data, data_pagamento FROM public.despesas WHERE vinculo_id = v_v
        UNION SELECT competencia, data, data_pagamento FROM public.receitas WHERE vinculo_id = v_v) t) <> 1
     OR (SELECT competencia FROM public.receitas WHERE vinculo_id = v_v) <> date_trunc('month', v_hoje)::date THEN
    RAISE EXCEPTION 'FALHA: par divergiu depois da baixa';
  END IF;

  IF public.excluir_retirada(v_v) <> 2 THEN
    RAISE EXCEPTION 'FALHA: excluir_retirada';
  END IF;
  IF EXISTS (SELECT 1 FROM public.despesas WHERE vinculo_id = v_v)
     OR EXISTS (SELECT 1 FROM public.receitas WHERE vinculo_id = v_v) THEN
    RAISE EXCEPTION 'FALHA: a retirada não foi apagada';
  END IF;

  -- sem perfil pessoal: só a despesa
  v_v := public.registrar_retirada(v_emp, 'distribuicao_lucros', 700, v_hoje);
  SELECT * INTO v_d FROM public.despesas WHERE vinculo_id = v_v;
  IF v_d.categoria <> 'distribuicao-lucros' OR v_d.descricao <> 'Distribuição de lucros' OR v_d.fornecedor IS NOT NULL
     OR EXISTS (SELECT 1 FROM public.receitas WHERE vinculo_id = v_v) OR public.excluir_retirada(v_v) <> 1 THEN
    RAISE EXCEPTION 'FALHA: retirada sem perfil pessoal';
  END IF;
  v_v := public.registrar_retirada(v_emp, 'distribuicao_lucros', 700, v_hoje, v_pes);
  IF (SELECT descricao FROM public.receitas WHERE vinculo_id = v_v) <> 'Lucros de Empresa' THEN
    RAISE EXCEPTION 'FALHA: descrição dos lucros';
  END IF;
  PERFORM set_config('teste.vinculo', v_v::text, false);
END $$;

-- retirada: entradas inválidas e perfis/contas de outros
DO $$
DECLARE
  r record;
  v_estado text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ($q$'cccccccc-1111-0000-0000-000000000003', 'pro_labore', 10, '2026-01-01', 'aaaaaaaa-1111-0000-0000-000000000001'$q$, '42501'),
    ($q$'aaaaaaaa-1111-0000-0000-000000000001', 'pro_labore', 10, '2026-01-01'$q$, '42501'),
    ($q$'cccccccc-7070-0000-0000-000000000003', 'pro_labore', 10, '2026-01-01'$q$, '22023'),
    ($q$'cccccccc-1111-0000-0000-000000000003', 'pro_labore', 10, '2026-01-01', 'cccccccc-1111-0000-0000-000000000003'$q$, '22023'),
    ($q$'cccccccc-1111-0000-0000-000000000003', 'salario', 10, '2026-01-01'$q$, '22023'),
    ($q$'cccccccc-1111-0000-0000-000000000003', 'pro_labore', 0, '2026-01-01'$q$, '22023'),
    ($q$'cccccccc-1111-0000-0000-000000000003', 'pro_labore', 'Infinity', '2026-01-01'$q$, '22023'),
    ($q$'cccccccc-1111-0000-0000-000000000003', 'pro_labore', 10, NULL$q$, '22023'),
    ($q$'cccccccc-1111-0000-0000-000000000003', 'pro_labore', 10, '2026-01-01', NULL, NULL,
        (SELECT id FROM public.contas_financeiras WHERE nome = 'Cartão PJ')$q$, '22023'),
    ($q$'cccccccc-1111-0000-0000-000000000003', 'pro_labore', 10, '2026-01-01', 'cccccccc-7070-0000-0000-000000000003', NULL,
        NULL, (SELECT id FROM public.contas_financeiras WHERE nome = 'Cartão PF')$q$, '22023'),
    ($q$'cccccccc-1111-0000-0000-000000000003', 'pro_labore', 10, '2026-01-01', 'cccccccc-7070-0000-0000-000000000003', NULL,
        (SELECT id FROM public.contas_financeiras WHERE dashboard_id = 'cccccccc-7070-0000-0000-000000000003' AND principal)$q$, '22023')
  ) AS t(args, codigo) LOOP
    v_estado := 'aceitou';
    BEGIN
      EXECUTE 'SELECT public.registrar_retirada(' || r.args || ')';
    EXCEPTION WHEN OTHERS THEN v_estado := SQLSTATE;
    END;
    IF v_estado <> r.codigo THEN
      RAISE EXCEPTION 'FALHA: retirada (%) deu % em vez de %', r.args, v_estado, r.codigo;
    END IF;
  END LOOP;
END $$;

-- retirada com data não finita ou depois de hoje (hoje de São Paulo)
DO $$
DECLARE
  r record;
  v_msg text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('infinity'::date, 'Informe uma data válida.'),
    ('-infinity'::date, 'Informe uma data válida.'),
    (public.hoje_brasil() + 1, 'A data da retirada não pode ser depois de hoje.')
  ) AS t(data, mensagem) LOOP
    BEGIN
      PERFORM public.registrar_retirada('cccccccc-1111-0000-0000-000000000003', 'pro_labore', 10, r.data);
      v_msg := 'aceitou';
    EXCEPTION WHEN invalid_parameter_value THEN v_msg := SQLERRM;
    END;
    IF v_msg <> r.mensagem THEN
      RAISE EXCEPTION 'FALHA: retirada com data %: %', r.data, v_msg;
    END IF;
  END LOOP;
END $$;

-- A não apaga a retirada de C
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
DO $$ BEGIN
  IF public.excluir_retirada(current_setting('teste.vinculo')::uuid) <> 0 THEN
    RAISE EXCEPTION 'FALHA: apagou a retirada de outro usuário';
  END IF;
END $$;

-- B (sem assinatura): as três RPCs recusam com a mensagem de registrar_aporte
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', false);
DO $$
DECLARE v_sql text;
BEGIN
  FOREACH v_sql IN ARRAY ARRAY[
    $q$SELECT public.salvar_membro_folha('bbbbbbbb-1111-0000-0000-000000000002', NULL, 'X', 'funcionario', 10, 'mensal', 5)$q$,
    $q$SELECT public.registrar_retirada('bbbbbbbb-1111-0000-0000-000000000002', 'pro_labore', 10, '2026-01-01')$q$,
    $q$SELECT public.excluir_retirada(gen_random_uuid())$q$
  ] LOOP
    BEGIN
      EXECUTE v_sql;
      RAISE EXCEPTION 'FALHA: sem assinatura executou %', v_sql;
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM NOT LIKE 'Sua assinatura não está ativa.%' THEN
        RAISE EXCEPTION 'FALHA: mensagem sem assinatura: %', SQLERRM;
      END IF;
    END;
  END LOOP;
END $$;
RESET ROLE;

-- Semanal e quinzenal: reprogramar e gerar não repetem a data de uma conta do membro, paga ou não -------------
RESET ROLE; SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', false),
       set_config('request.jwt.claim.role', 'authenticated', false);
DO $$
DECLARE
  v_dash constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  v_user constant uuid := 'cccccccc-0000-0000-0000-000000000003';
  v_hoje date := public.hoje_brasil();
  v_dia integer := extract(day FROM public.hoje_brasil())::integer;
  v_periodo text;
  v_passo integer;
  v_id uuid;
  v_x public.despesas;
  v_datas date[];
BEGIN
  FOR v_periodo, v_passo IN VALUES ('semanal', 7), ('quinzenal', 15) LOOP
    -- a única conta, de hoje, está paga: religar não cria outra hoje
    v_id := public.salvar_membro_folha(v_dash, NULL, 'Paga hoje ' || v_periodo, 'funcionario', 500, v_periodo, v_dia);
    SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id;
    PERFORM public.marcar_como_pago('despesa', v_x.id, v_hoje);
    PERFORM public.salvar_membro_folha(v_dash, v_id, 'Paga hoje ' || v_periodo, 'funcionario', 500, v_periodo, v_dia, false);
    PERFORM public.salvar_membro_folha(v_dash, v_id, 'Paga hoje ' || v_periodo, 'funcionario', 500, v_periodo, v_dia, true);
    SELECT array_agg(data ORDER BY data) INTO v_datas FROM public.despesas WHERE equipe_membro_id = v_id;
    IF v_datas IS DISTINCT FROM ARRAY[v_hoje, v_hoje + v_passo] THEN
      RAISE EXCEPTION 'FALHA: % paga hoje, datas %', v_periodo, v_datas;
    END IF;

    -- a seguinte paga adiantado: a proxima_data pula a data dela
    v_id := public.salvar_membro_folha(v_dash, NULL, 'Adiantada ' || v_periodo, 'funcionario', 500, v_periodo, v_dia);
    PERFORM public.processar_transacoes_recorrentes_usuario(v_user);
    SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id AND data = v_hoje + v_passo;
    IF v_x.id IS NULL THEN RAISE EXCEPTION 'FALHA: o gerador não criou a seguinte (%)', v_periodo; END IF;
    PERFORM public.marcar_como_pago('despesa', v_x.id, v_hoje);
    PERFORM public.salvar_membro_folha(v_dash, v_id, 'Adiantada ' || v_periodo, 'funcionario', 500, v_periodo, v_dia, false);
    PERFORM public.salvar_membro_folha(v_dash, v_id, 'Adiantada ' || v_periodo, 'funcionario', 500, v_periodo, v_dia, true);
    PERFORM public.processar_transacoes_recorrentes_usuario(v_user);
    IF EXISTS (SELECT 1 FROM public.despesas WHERE equipe_membro_id = v_id GROUP BY data HAVING count(*) > 1)
       OR (SELECT proxima_data FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente)
          IS DISTINCT FROM v_hoje + 2 * v_passo THEN
      RAISE EXCEPTION 'FALHA: % adiantada %', v_periodo, (SELECT jsonb_agg(jsonb_build_array(data, status, proxima_data))
        FROM public.despesas WHERE equipe_membro_id = v_id);
    END IF;

    -- já existe uma conta na proxima_data (data ajustada à mão): o gerador pula e segue a série
    v_id := public.salvar_membro_folha(v_dash, NULL, 'Na data ' || v_periodo, 'funcionario', 500, v_periodo, v_dia);
    INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, status,
                                 equipe_membro_id)
    VALUES (v_user, v_dash, v_hoje + v_passo, 'avulsa', 'salarios', 500, 'pix', 'pendente', v_id);
    PERFORM public.processar_transacoes_recorrentes_usuario(v_user);
    IF (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id AND data = v_hoje + v_passo) <> 1
       OR (SELECT proxima_data FROM public.despesas WHERE equipe_membro_id = v_id AND recorrente)
          IS DISTINCT FROM v_hoje + 2 * v_passo THEN
      RAISE EXCEPTION 'FALHA: % o gerador repetiu a data %', v_periodo, (SELECT jsonb_agg(jsonb_build_array(data, descricao, proxima_data))
        FROM public.despesas WHERE equipe_membro_id = v_id);
    END IF;
  END LOOP;
END $$;
