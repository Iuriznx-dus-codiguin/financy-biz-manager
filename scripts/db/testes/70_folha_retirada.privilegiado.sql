-- Fase 3 (Tarefa 6): backfill da folha, cópia dos vínculos pelo gerador de recorrências e exclusão de membro sem
-- assinatura, como postgres.

-- Backfill: só membro ativo, de perfil empresarial, com salário e sem despesa ligada ----------------------
INSERT INTO public.user_dashboards (id, user_id, name, type)
VALUES ('cccccccc-7171-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000003', 'Pessoal de C', 'personal');
INSERT INTO public.equipe_membros (user_id, dashboard_id, nome, email, cargo, salario, status, periodicidade)
SELECT 'cccccccc-0000-0000-0000-000000000003', t.dash::uuid, t.nome, '', 'Cargo', t.salario, t.status, 'mensal'
FROM (VALUES
  ('cccccccc-1111-0000-0000-000000000003', 'Antigo', 2000, 'ativo'),
  ('cccccccc-1111-0000-0000-000000000003', 'Inativo', 2000, 'inativo'),
  ('cccccccc-1111-0000-0000-000000000003', 'Sem salário', 0, 'ativo'),
  ('cccccccc-7171-0000-0000-000000000003', 'No pessoal', 2000, 'ativo')
) AS t(dash, nome, salario, status);

SELECT public._backfill_folha();
SELECT public._backfill_folha();

DO $$
DECLARE
  v_id uuid := (SELECT id FROM public.equipe_membros WHERE nome = 'Antigo');
  v_x public.despesas;
BEGIN
  SELECT * INTO v_x FROM public.despesas WHERE equipe_membro_id = v_id;
  IF (SELECT count(*) FROM public.despesas WHERE equipe_membro_id = v_id) <> 1 OR NOT v_x.recorrente
     OR v_x.data <> public.proximo_dia_de_pagamento(public.hoje_brasil(), 5) OR v_x.categoria <> 'salarios'
     OR v_x.status <> 'pendente' THEN
    RAISE EXCEPTION 'FALHA: backfill %', row_to_json(v_x);
  END IF;
  IF EXISTS (SELECT 1 FROM public.despesas d JOIN public.equipe_membros m ON m.id = d.equipe_membro_id
             WHERE m.nome <> 'Antigo') THEN
    RAISE EXCEPTION 'FALHA: backfill pegou membro que não devia';
  END IF;
END $$;

-- O gerador copia equipe_membro_id ------------------------------------------------------------------------
DO $$
DECLARE
  v_id uuid := (SELECT id FROM public.equipe_membros WHERE nome = 'Antigo');
  v_modelo integer;
BEGIN
  SELECT id INTO v_modelo FROM public.despesas WHERE equipe_membro_id = v_id;
  -- o modelo vai para antes de hoje: o gerador não repete uma data que o membro já tem
  UPDATE public.despesas SET data = public.hoje_brasil() - 30, proxima_data = public.hoje_brasil() WHERE id = v_modelo;
  PERFORM public._gerar_recorrencias_despesas('cccccccc-0000-0000-0000-000000000003');
  IF NOT EXISTS (SELECT 1 FROM public.despesas WHERE descricao = 'Salário — Antigo (Recorrente)')
     OR EXISTS (SELECT 1 FROM public.despesas WHERE descricao = 'Salário — Antigo (Recorrente)'
                AND equipe_membro_id IS DISTINCT FROM v_id) THEN
    RAISE EXCEPTION 'FALHA: cópia sem equipe_membro_id';
  END IF;
END $$;

-- O gerador copia contato_id (contato renomeado não volta com o nome antigo) -------------------------------
DO $$
DECLARE
  v_c constant uuid := 'cccccccc-0000-0000-0000-000000000003';
  v_r public.receitas;
  v_d public.despesas;
  v_n integer;
BEGIN
  INSERT INTO public.receitas (user_id, dashboard_id, data, valor, categoria, cliente, forma_pagamento, descricao,
                               recorrente, tipo_recorrencia, proxima_data)
  VALUES (v_c, 'cccccccc-1111-0000-0000-000000000003', public.hoje_brasil() - 40, 100, 'vendas', 'Cliente Antigo',
          'pix', 'mensalidade', true, 'mensal', public.hoje_brasil())
  RETURNING * INTO v_r;
  INSERT INTO public.despesas (user_id, dashboard_id, data, valor, categoria, fornecedor, forma_pagamento, descricao,
                               recorrente, tipo_recorrencia, proxima_data)
  VALUES (v_c, 'cccccccc-1111-0000-0000-000000000003', public.hoje_brasil() - 40, 50, 'fornecedores',
          'Fornecedor Antigo', 'pix', 'aluguel', true, 'mensal', public.hoje_brasil())
  RETURNING * INTO v_d;
  UPDATE public.contatos SET nome = 'Cliente Novo' WHERE id = v_r.contato_id;
  UPDATE public.contatos SET nome = 'Fornecedor Novo' WHERE id = v_d.contato_id;
  SELECT count(*) INTO v_n FROM public.contatos WHERE user_id = v_c;

  PERFORM public._gerar_recorrencias_receitas(v_c);
  PERFORM public._gerar_recorrencias_despesas(v_c);

  IF (SELECT contato_id FROM public.receitas WHERE descricao = 'mensalidade (Recorrente)')
     IS DISTINCT FROM v_r.contato_id OR v_r.contato_id IS NULL THEN
    RAISE EXCEPTION 'FALHA: cópia da receita com outro contato';
  END IF;
  IF (SELECT contato_id FROM public.despesas WHERE descricao = 'aluguel (Recorrente)')
     IS DISTINCT FROM v_d.contato_id OR v_d.contato_id IS NULL THEN
    RAISE EXCEPTION 'FALHA: cópia da despesa com outro contato';
  END IF;
  IF (SELECT count(*) FROM public.contatos WHERE user_id = v_c) <> v_n THEN
    RAISE EXCEPTION 'FALHA: o gerador criou contato com o nome antigo';
  END IF;
END $$;

-- Sem assinatura ainda dá para excluir o membro, e a recorrência é encerrada --------------------------------
INSERT INTO public.equipe_membros (user_id, dashboard_id, nome, email, cargo, salario)
VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000002', 'De B', '', 'Cargo', 900);
SELECT public._sincronizar_folha(id) FROM public.equipe_membros WHERE nome = 'De B';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', true),
       set_config('request.jwt.claim.role', 'authenticated', true);
DELETE FROM public.equipe_membros WHERE nome = 'De B';
RESET ROLE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.equipe_membros WHERE nome = 'De B')
     OR NOT EXISTS (SELECT 1 FROM public.despesas WHERE descricao = 'Salário — De B')
     OR EXISTS (SELECT 1 FROM public.despesas WHERE descricao = 'Salário — De B'
                AND (recorrente OR proxima_data IS NOT NULL OR equipe_membro_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'FALHA: excluir membro sem assinatura';
  END IF;
END $$;
