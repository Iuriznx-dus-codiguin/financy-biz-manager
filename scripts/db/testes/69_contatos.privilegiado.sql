-- Fase 3 (Tarefa 5): insert "estilo n8n", nomes difíceis, paridade de normalizar_nome e backfill, como postgres.

-- Paridade com normalizarNome (_shared/contatos.ts): vazio no front é NULL no banco
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('  Maria  da   Silva ', 'maria da silva'),
    ('JOÃO AÇÃO', 'joao acao'),
    ('Ñandú', 'nandu'),
    (E'Maria\tSilva\n', 'maria silva'),
    ('', NULL),
    ('   ', NULL),
    ('Jose' || chr(769), 'jose'),
    ('Ana' || chr(160) || 'Lima', 'ana lima'),
    ('Ö', 'o'),
    (NULL, NULL)
  ) AS t(entrada, esperado) LOOP
    IF public.normalizar_nome(r.entrada) IS DISTINCT FROM r.esperado THEN
      RAISE EXCEPTION 'FALHA: normalizar_nome(%) = %', quote_nullable(r.entrada),
        quote_nullable(public.normalizar_nome(r.entrada));
    END IF;
  END LOOP;
END $$;

-- n8n (service_role), só com as colunas antigas: aceito e ligado
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);
DO $$
DECLARE
  v_c uuid := 'cccccccc-0000-0000-0000-000000000003';
  v_r public.receitas;
  v_r2 public.receitas;
  v_d public.despesas;
BEGIN
  INSERT INTO public.receitas (user_id, data, valor, categoria, cliente, forma_pagamento, descricao)
  VALUES (v_c, '2026-12-10', 250, 'vendas', ' Padaria do Zé ', 'pix', 'venda pelo whatsapp') RETURNING * INTO v_r;
  IF (SELECT nome FROM public.contatos WHERE id = v_r.contato_id AND dashboard_id = v_r.dashboard_id)
     IS DISTINCT FROM 'Padaria do Zé' OR v_r.cliente <> ' Padaria do Zé ' THEN
    RAISE EXCEPTION 'FALHA: receita do n8n %', row_to_json(v_r);
  END IF;
  INSERT INTO public.despesas (user_id, data, valor, categoria, fornecedor, descricao, forma_pagamento)
  VALUES (v_c, '2026-12-10', 40, 'fornecedores', 'padaria do ze', 'pão', 'pix') RETURNING * INTO v_d;
  IF v_d.contato_id IS DISTINCT FROM v_r.contato_id
     OR (SELECT tipo FROM public.contatos WHERE id = v_r.contato_id) <> 'ambos' THEN
    RAISE EXCEPTION 'FALHA: despesa do n8n %', row_to_json(v_d);
  END IF;

  -- nome de 200 caracteres: contato cortado em 120, reaproveitado no lançamento seguinte
  INSERT INTO public.receitas (user_id, data, valor, categoria, cliente, forma_pagamento, descricao)
  VALUES (v_c, '2026-12-11', 1, 'vendas', repeat('a', 200), 'pix', 'longo') RETURNING * INTO v_r;
  INSERT INTO public.receitas (user_id, data, valor, categoria, cliente, forma_pagamento, descricao)
  VALUES (v_c, '2026-12-11', 1, 'vendas', repeat('a', 200), 'pix', 'longo 2') RETURNING * INTO v_r2;
  IF (SELECT char_length(nome) FROM public.contatos WHERE id = v_r.contato_id) IS DISTINCT FROM 120
     OR v_r2.contato_id IS DISTINCT FROM v_r.contato_id OR char_length(v_r2.cliente) <> 200 THEN
    RAISE EXCEPTION 'FALHA: nome longo';
  END IF;

  -- só espaços: sem contato
  INSERT INTO public.receitas (user_id, data, valor, categoria, cliente, forma_pagamento, descricao)
  VALUES (v_c, '2026-12-11', 1, 'vendas', '   ', 'pix', 'vazio') RETURNING * INTO v_r;
  IF v_r.contato_id IS NOT NULL OR (SELECT count(*) FROM public.contatos WHERE user_id = v_c) <> 2 THEN
    RAISE EXCEPTION 'FALHA: nome em branco criou contato';
  END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.role', '', true);

-- o contato não pode ser criado: o lançamento é aceito mesmo assim (só um aviso)
ALTER TABLE public.contatos ADD CONSTRAINT teste_falha CHECK (nome <> 'Explode');
SET LOCAL client_min_messages = error;
DO $$
DECLARE v_r public.receitas;
BEGIN
  INSERT INTO public.receitas (user_id, data, valor, categoria, cliente, forma_pagamento, descricao)
  VALUES ('cccccccc-0000-0000-0000-000000000003', '2026-12-12', 1, 'vendas', 'Explode', 'pix', 'falha')
  RETURNING * INTO v_r;
  IF v_r.id IS NULL OR v_r.contato_id IS NOT NULL OR v_r.cliente <> 'Explode' THEN
    RAISE EXCEPTION 'FALHA: lançamento sem contato %', row_to_json(v_r);
  END IF;
END $$;
RESET client_min_messages;
ALTER TABLE public.contatos DROP CONSTRAINT teste_falha;

-- Mover o lançamento de perfil: o contato do perfil antigo não fica ligado -------------------------------
INSERT INTO public.user_dashboards (id, user_id, name, type) VALUES
  ('cccccccc-2222-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000003', 'Empresa 2', 'business'),
  ('cccccccc-3333-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000003', 'Pessoal de C', 'personal');
DO $$
DECLARE
  v_r public.receitas;
  v_d public.despesas;
  v_antigo uuid;
BEGIN
  INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, cliente)
  VALUES ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-12-13', 'mover',
          'vendas', 1, 'pix', 'Mudança') RETURNING * INTO v_r;
  v_antigo := v_r.contato_id;
  UPDATE public.receitas SET dashboard_id = 'cccccccc-2222-0000-0000-000000000003' WHERE id = v_r.id
  RETURNING * INTO v_r;
  IF v_antigo IS NULL OR v_r.contato_id IS NOT DISTINCT FROM v_antigo
     OR (SELECT dashboard_id FROM public.contatos WHERE id = v_r.contato_id)
        IS DISTINCT FROM 'cccccccc-2222-0000-0000-000000000003'::uuid THEN
    RAISE EXCEPTION 'FALHA: mover para outra empresa %', row_to_json(v_r);
  END IF;

  INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, fornecedor)
  VALUES ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-12-13', 'mover',
          'fornecedores', 1, 'pix', 'Mudança') RETURNING * INTO v_d;
  UPDATE public.despesas SET dashboard_id = 'cccccccc-3333-0000-0000-000000000003' WHERE id = v_d.id
  RETURNING * INTO v_d;
  IF v_d.contato_id IS NOT NULL OR v_d.fornecedor <> 'Mudança'
     OR EXISTS (SELECT 1 FROM public.contatos WHERE dashboard_id = 'cccccccc-3333-0000-0000-000000000003') THEN
    RAISE EXCEPTION 'FALHA: mover para o pessoal %', row_to_json(v_d);
  END IF;
END $$;

-- Backfill: lançamentos antigos (gatilho desligado), rodado duas vezes ------------------------------
ALTER TABLE public.receitas DISABLE TRIGGER vincular_contato_trigger;
ALTER TABLE public.despesas DISABLE TRIGGER vincular_contato_trigger;
INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, cliente) VALUES
  ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-01-05', 'bf1', 'vendas', 1,
   'pix', 'ACME LTDA'),
  ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-03-05', 'bf2', 'vendas', 1,
   'pix', ' Acme Ltda '),
  ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-02-05', 'bf3', 'vendas', 1,
   'pix', 'Só Cliente'),
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', '2026-02-05', 'bf4', 'freelance', 1,
   'pix', 'Cliente Pessoal');
INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, fornecedor, forma_pagamento) VALUES
  ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-02-05', 'bf5', 'fornecedores',
   1, 'acme ltda', 'pix'),
  ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-02-05', 'bf6', 'fornecedores',
   1, 'Só Fornecedor', 'pix'),
  -- contato que já existe como cliente e tem despesa antiga
  ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-02-05', 'bf7', 'fornecedores',
   1, 'Já Cliente', 'pix');
INSERT INTO public.contatos (user_id, dashboard_id, nome)
VALUES ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', 'Já cliente');
ALTER TABLE public.receitas ENABLE TRIGGER vincular_contato_trigger;
ALTER TABLE public.despesas ENABLE TRIGGER vincular_contato_trigger;

DO $$
DECLARE
  v_contatos integer;
  v_ligados integer;
  v_lista text;
BEGIN
  PERFORM public._backfill_contatos();
  SELECT count(*) INTO v_contatos FROM public.contatos;
  SELECT (SELECT count(*) FROM public.receitas WHERE contato_id IS NOT NULL)
       + (SELECT count(*) FROM public.despesas WHERE contato_id IS NOT NULL) INTO v_ligados;
  PERFORM public._backfill_contatos();
  IF (SELECT count(*) FROM public.contatos) <> v_contatos
     OR (SELECT count(*) FROM public.receitas WHERE contato_id IS NOT NULL)
      + (SELECT count(*) FROM public.despesas WHERE contato_id IS NOT NULL) <> v_ligados THEN
    RAISE EXCEPTION 'FALHA: o backfill não é idempotente';
  END IF;

  SELECT string_agg(c.nome || '=' || c.tipo || ':' ||
           ((SELECT count(*) FROM public.receitas r WHERE r.contato_id = c.id)
            + (SELECT count(*) FROM public.despesas d WHERE d.contato_id = c.id)), ', ' ORDER BY c.nome_normalizado)
  INTO v_lista FROM public.contatos c
  WHERE c.nome_normalizado IN ('acme ltda', 'so cliente', 'so fornecedor', 'ja cliente', 'cliente pessoal');
  IF v_lista IS DISTINCT FROM 'Acme Ltda=ambos:3, Já cliente=ambos:1, Só Cliente=cliente:1, Só Fornecedor=fornecedor:1'
  THEN
    RAISE EXCEPTION 'FALHA: backfill %', v_lista;
  END IF;
END $$;

-- Erro dentro do gatilho numa alteração (aqui: sem leitura em contatos): o vínculo válido fica ----------------
INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, cliente)
VALUES ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-12-14', 'fica',
        'vendas', 1, 'pix', 'Vínculo Bom');
INSERT INTO public.despesas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, fornecedor)
VALUES ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', '2026-12-14', 'fica',
        'fornecedores', 1, 'pix', 'Vínculo Bom');
REVOKE SELECT ON public.contatos FROM authenticated;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000003', true),
       set_config('request.jwt.claim.role', 'authenticated', true);
DO $$
DECLARE
  v_r public.receitas;
  v_d public.despesas;
  v_antes uuid;
BEGIN
  SELECT contato_id INTO v_antes FROM public.receitas WHERE descricao = 'fica';
  IF v_antes IS NULL THEN RAISE EXCEPTION 'FALHA: cenário sem vínculo'; END IF;

  -- mesmo texto, ou só a grafia: nada relevante mudou
  UPDATE public.receitas SET cliente = 'vinculo  bom' WHERE descricao = 'fica' RETURNING * INTO v_r;
  UPDATE public.despesas SET fornecedor = fornecedor WHERE descricao = 'fica' RETURNING * INTO v_d;
  IF v_r.contato_id IS DISTINCT FROM v_antes OR v_d.contato_id IS DISTINCT FROM v_antes THEN
    RAISE EXCEPTION 'FALHA: erro no gatilho zerou o vínculo (% / %)', v_r.contato_id, v_d.contato_id;
  END IF;

  -- outro nome: o vínculo antigo não vale mais, mesmo com o erro; o lançamento é aceito
  UPDATE public.receitas SET cliente = 'Outra Pessoa' WHERE descricao = 'fica' RETURNING * INTO v_r;
  IF v_r.cliente <> 'Outra Pessoa' OR v_r.contato_id IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: manteve o vínculo de outro nome %', row_to_json(v_r);
  END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true);
