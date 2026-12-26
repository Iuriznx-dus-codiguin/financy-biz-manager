-- =============================================================================
-- Folha e retirada do sócio (fase 3 — spec §8.5 e §8.6)
-- =============================================================================
-- 1. Colunas: despesas.equipe_membro_id, receitas/despesas.vinculo_id, equipe_membros.tipo e dia_pagamento.
-- 2. Folha: salvar_membro_folha grava o membro e _sincronizar_folha cuida da conta a pagar recorrente dele
--    (nunca duas recorrências do mesmo membro). A agenda só é refeita quando periodicidade ou dia mudam, o membro é
--    religado ou não há recorrência; excluir o membro encerra a recorrência.
-- 3. O gerador de recorrências copia os vínculos do modelo: contato_id (receitas e despesas) e
--    equipe_membro_id (despesas), e não gera conta de um membro numa data em que ele já tem uma. Não há índice
--    único em (membro, data): recusaria a edição de data pelo app ou n8n e as trocas da reprogramação.
-- 4. Retirada do sócio: registrar_retirada (despesa na empresa + receita no pessoal, ligadas por vinculo_id),
--    gatilho que mantém valor, data e competência iguais nos dois lados e excluir_retirada. Não há gatilho de
--    exclusão: excluir o perfil da empresa não apaga entradas do perfil pessoal.
-- 5. Backfill: membros ativos de perfis empresariais, com salário e sem conta ligada, ganham a recorrência.
-- Teste: scripts/db/testes/70_folha_retirada.sql e 70_folha_retirada.privilegiado.sql.
--
-- Idempotente. Não apaga dados.
--
-- REVERSÃO (as contas e lançamentos já criados ficam; só os vínculos se perdem):
--   -- reaplicar public._gerar_recorrencias_receitas e _despesas de
--   -- 20261217120200_rpcs_limites_recorrencia_cron.sql (seção 4)
--   DROP TRIGGER IF EXISTS sincronizar_vinculo ON public.receitas;
--   DROP TRIGGER IF EXISTS sincronizar_vinculo ON public.despesas;
--   DROP FUNCTION IF EXISTS public.sincronizar_vinculo();
--   DROP FUNCTION IF EXISTS public.excluir_retirada(uuid);
--   DROP FUNCTION IF EXISTS public.registrar_retirada(uuid, text, numeric, date, uuid, text, uuid, uuid);
--   DROP TRIGGER IF EXISTS encerrar_folha_do_membro ON public.equipe_membros;
--   DROP FUNCTION IF EXISTS public.encerrar_folha_do_membro();
--   DROP FUNCTION IF EXISTS public._backfill_folha();
--   DROP FUNCTION IF EXISTS public.salvar_membro_folha(uuid, uuid, text, text, numeric, text, integer, boolean);
--   DROP FUNCTION IF EXISTS public._sincronizar_folha(uuid, boolean);
--   DROP FUNCTION IF EXISTS public._folha_data_livre(uuid, uuid, text, date, integer);
--   DROP FUNCTION IF EXISTS public.proximo_dia_de_pagamento(date, integer);
--   ALTER TABLE public.despesas DROP COLUMN IF EXISTS equipe_membro_id, DROP COLUMN IF EXISTS vinculo_id;
--   ALTER TABLE public.receitas DROP COLUMN IF EXISTS vinculo_id;
--   ALTER TABLE public.equipe_membros DROP COLUMN IF EXISTS tipo, DROP COLUMN IF EXISTS dia_pagamento;
-- =============================================================================

-- 1. Colunas -----------------------------------------------------------------------------------

ALTER TABLE public.despesas
  ADD COLUMN IF NOT EXISTS equipe_membro_id uuid REFERENCES public.equipe_membros (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vinculo_id uuid;
ALTER TABLE public.receitas ADD COLUMN IF NOT EXISTS vinculo_id uuid;
ALTER TABLE public.equipe_membros
  ADD COLUMN IF NOT EXISTS tipo text NOT NULL DEFAULT 'funcionario'
    CONSTRAINT equipe_membros_tipo_check CHECK (tipo IN ('funcionario', 'pro_labore')),
  ADD COLUMN IF NOT EXISTS dia_pagamento smallint NOT NULL DEFAULT 5
    CONSTRAINT equipe_membros_dia_pagamento_check CHECK (dia_pagamento BETWEEN 1 AND 31);

COMMENT ON COLUMN public.despesas.equipe_membro_id IS 'Membro da folha que originou a conta.';
COMMENT ON COLUMN public.despesas.vinculo_id IS 'Retirada do sócio: liga a despesa da empresa à receita do perfil pessoal.';
COMMENT ON COLUMN public.receitas.vinculo_id IS 'Retirada do sócio: liga a receita do perfil pessoal à despesa da empresa.';
COMMENT ON COLUMN public.equipe_membros.tipo IS 'funcionario (salário) ou pro_labore (sócio).';
COMMENT ON COLUMN public.equipe_membros.dia_pagamento IS 'Dia do pagamento (limitado ao fim do mês).';

CREATE INDEX IF NOT EXISTS idx_despesas_equipe_membro ON public.despesas (equipe_membro_id)
  WHERE equipe_membro_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_despesas_vinculo ON public.despesas (vinculo_id) WHERE vinculo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_receitas_vinculo ON public.receitas (vinculo_id) WHERE vinculo_id IS NOT NULL;

-- 2. Folha -------------------------------------------------------------------------------------

-- O dia no mês de p_hoje (limitado ao fim do mês), se ainda não passou; senão, no mês seguinte.
CREATE OR REPLACE FUNCTION public.proximo_dia_de_pagamento(p_hoje date, p_dia integer)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN este >= p_hoje THEN este ELSE public.proxima_ocorrencia(este, 'mensal', p_dia) END
  FROM (SELECT inicio + (least(p_dia, extract(day FROM inicio + interval '1 month' - interval '1 day')::integer) - 1)
          AS este
        FROM (SELECT date_trunc('month', p_hoje::timestamp)::date AS inicio) m) e;
$$;

REVOKE EXECUTE ON FUNCTION public.proximo_dia_de_pagamento(date, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proximo_dia_de_pagamento(date, integer) TO authenticated, service_role;

-- Devolve a primeira data da série, a partir de p_data, que está livre: sem conta paga ou vencida do membro nela
-- (as pendentes futuras não contam: a reprogramação as move) e, no mensal, sem conta paga ou vencida no mês.
CREATE OR REPLACE FUNCTION public._folha_data_livre(
  p_membro_id uuid, p_user_id uuid, p_periodo text, p_data date, p_dia integer
)
RETURNS date
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  v_hoje date := public.hoje_brasil();
  v_d date := p_data;
BEGIN
  WHILE EXISTS (
    SELECT 1 FROM public.despesas d
    WHERE d.equipe_membro_id = p_membro_id AND d.user_id = p_user_id AND (d.status = 'paga' OR d.data < v_hoje)
      AND (d.data = v_d
           OR (p_periodo = 'mensal' AND coalesce(d.competencia, date_trunc('month', d.data::timestamp)::date)
                                        = date_trunc('month', v_d::timestamp)::date))
  ) LOOP
    v_d := public.proxima_ocorrencia(v_d, p_periodo, p_dia);
  END LOOP;
  RETURN v_d;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._folha_data_livre(uuid, uuid, text, date, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._folha_data_livre(uuid, uuid, text, date, integer) TO service_role;

-- Versão anterior, de um parâmetro: com a nova (que tem padrão) a chamada ficaria ambígua.
DROP FUNCTION IF EXISTS public._sincronizar_folha(uuid);

-- Membro inativo: só encerra a recorrência. Ativo:
--   p_reprogramar: refaz a agenda. As pendentes futuras vão para o valor, a periodicidade e o dia atuais e a última
--     delas (ou uma nova) vira o modelo "a pagar".
--   senão: datas e proxima_data ficam; só valor, categoria e descrição das pendentes futuras mudam. Como o gerador
--     copia o modelo, um modelo já pago ou vencido passa a recorrência para a última pendente futura (ou, sem
--     nenhuma, para a conta da proxima_data, criada já), sem alterar o que é histórico.
CREATE OR REPLACE FUNCTION public._sincronizar_folha(p_membro_id uuid, p_reprogramar boolean DEFAULT true)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  m public.equipe_membros;
  v_hoje date := public.hoje_brasil();
  v_periodo text;
  v_categoria text;
  v_descricao text;
  v_valor numeric;
  v_d date;
  v_data date;
  v_proxima date;   -- proxima_data mantida; NULL = calcular a partir do modelo
  v_modelo integer;
  r record;
BEGIN
  SELECT * INTO m FROM public.equipe_membros WHERE id = p_membro_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Registro antigo com outra periodicidade vale mensal.
  v_periodo := CASE WHEN m.periodicidade IN ('quinzenal', 'semanal') THEN m.periodicidade ELSE 'mensal' END;
  v_categoria := CASE m.tipo WHEN 'pro_labore' THEN 'pro-labore' ELSE 'salarios' END;
  v_descricao := CASE m.tipo WHEN 'pro_labore' THEN 'Pró-labore — ' ELSE 'Salário — ' END || m.nome;
  v_valor := round(m.salario, 2);
  v_d := public.proximo_dia_de_pagamento(v_hoje, m.dia_pagamento);

  IF m.status = 'ativo' AND NOT p_reprogramar THEN
    UPDATE public.despesas
    SET valor = v_valor, categoria = v_categoria, categoria_personalizada = NULL, descricao = v_descricao
    WHERE equipe_membro_id = m.id AND user_id = m.user_id AND dashboard_id = m.dashboard_id
      AND status = 'pendente' AND data >= v_hoje;
    IF EXISTS (SELECT 1 FROM public.despesas d
               WHERE d.equipe_membro_id = m.id AND d.user_id = m.user_id AND d.dashboard_id = m.dashboard_id
                 AND d.recorrente AND d.status = 'pendente' AND d.data >= v_hoje) THEN
      RETURN;
    END IF;
    SELECT max(d.proxima_data) INTO v_proxima FROM public.despesas d
    WHERE d.equipe_membro_id = m.id AND d.user_id = m.user_id AND d.recorrente;
    SELECT d.id, d.data INTO v_modelo, v_data FROM public.despesas d
    WHERE d.equipe_membro_id = m.id AND d.user_id = m.user_id AND d.dashboard_id = m.dashboard_id
      AND d.status = 'pendente' AND d.data >= v_hoje
    ORDER BY d.data DESC, d.id DESC LIMIT 1;
    v_d := coalesce(v_proxima, v_d);
  END IF;

  UPDATE public.despesas SET recorrente = false, proxima_data = NULL
  WHERE equipe_membro_id = m.id AND user_id = m.user_id AND (recorrente OR proxima_data IS NOT NULL);
  IF m.status IS DISTINCT FROM 'ativo' THEN
    RETURN;
  END IF;

  IF v_modelo IS NULL THEN
    v_proxima := NULL;
    -- O NULL do fim é o passo que insere a conta quando não há pendente para reprogramar.
    FOR r IN
      SELECT t.id FROM (
        SELECT d.id, d.data, 0 AS ordem FROM public.despesas d
        WHERE d.equipe_membro_id = m.id AND d.user_id = m.user_id AND d.dashboard_id = m.dashboard_id
          AND d.status = 'pendente' AND d.data >= v_hoje
        UNION ALL
        SELECT NULL, NULL, 1
      ) t ORDER BY t.ordem, t.data, t.id
    LOOP
      EXIT WHEN r.id IS NULL AND v_modelo IS NOT NULL;
      v_d := public._folha_data_livre(m.id, m.user_id, v_periodo, v_d, m.dia_pagamento);
      IF r.id IS NULL THEN
        INSERT INTO public.despesas (user_id, dashboard_id, data, competencia, valor, categoria, descricao,
                                     forma_pagamento, status, origem, equipe_membro_id)
        VALUES (m.user_id, m.dashboard_id, v_d, date_trunc('month', v_d::timestamp)::date, v_valor, v_categoria,
                v_descricao, 'pix', 'pendente', 'app', m.id)
        RETURNING id INTO v_modelo;
      ELSE
        UPDATE public.despesas
        SET valor = v_valor, categoria = v_categoria, categoria_personalizada = NULL, descricao = v_descricao,
            data = v_d, competencia = date_trunc('month', v_d::timestamp)::date
        WHERE id = r.id;
        v_modelo := r.id;
      END IF;
      v_data := v_d;
      v_d := public.proxima_ocorrencia(v_d, v_periodo, m.dia_pagamento);
    END LOOP;
  END IF;

  UPDATE public.despesas
  SET recorrente = true, tipo_recorrencia = v_periodo, status_recorrencia = 'pendente',
      proxima_data = coalesce(v_proxima, public._folha_data_livre(
        m.id, m.user_id, v_periodo, public.proxima_ocorrencia(v_data, v_periodo, m.dia_pagamento), m.dia_pagamento)),
      configuracao_recorrencia = coalesce(configuracao_recorrencia, '{}'::jsonb)
        || jsonb_build_object('dia_ancora', m.dia_pagamento)
  WHERE id = v_modelo;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._sincronizar_folha(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._sincronizar_folha(uuid, boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.salvar_membro_folha(
  p_dashboard_id uuid,
  p_id uuid,
  p_nome text,
  p_tipo text,
  p_valor numeric,
  p_periodicidade text,
  p_dia_pagamento integer,
  p_ativo boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_tipo_perfil text;
  v_nome text := public.aparar_nome(p_nome);
  v_valor numeric := round(p_valor, 2);
  v_status text := CASE WHEN coalesce(p_ativo, true) THEN 'ativo' ELSE 'inativo' END;
  v_id uuid;
  v_antigo public.equipe_membros;
  v_reprogramar boolean := true;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para continuar.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT type INTO v_tipo_perfil FROM public.user_dashboards WHERE id = p_dashboard_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil não encontrado.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_tipo_perfil IS DISTINCT FROM 'business' THEN
    RAISE EXCEPTION 'A folha é exclusiva de perfis empresariais.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT public.minha_assinatura_ativa() THEN
    RAISE EXCEPTION 'Sua assinatura não está ativa. Assine um plano para continuar registrando.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.equipe_membros
                                      WHERE id = p_id AND user_id = v_user AND dashboard_id = p_dashboard_id) THEN
    RAISE EXCEPTION 'Membro não encontrado.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF coalesce(char_length(v_nome), 0) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Informe um nome com até 120 caracteres.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_tipo IS NULL OR p_tipo NOT IN ('funcionario', 'pro_labore') THEN
    RAISE EXCEPTION 'Tipo inválido: use funcionário ou pró-labore.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- NaN e Infinity são maiores que qualquer número no Postgres: caem no limite.
  IF v_valor IS NULL OR NOT (v_valor > 0 AND v_valor < 100000000) THEN
    RAISE EXCEPTION 'Informe um valor maior que zero e menor que R$ 100.000.000,00.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_periodicidade IS NULL OR p_periodicidade NOT IN ('mensal', 'quinzenal', 'semanal') THEN
    RAISE EXCEPTION 'Periodicidade inválida: use mensal, quinzenal ou semanal.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_dia_pagamento IS NULL OR p_dia_pagamento NOT BETWEEN 1 AND 31 THEN
    RAISE EXCEPTION 'O dia de pagamento deve estar entre 1 e 31.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.equipe_membros (user_id, dashboard_id, nome, email, cargo, salario, periodicidade, tipo,
                                       dia_pagamento, status)
    VALUES (v_user, p_dashboard_id, v_nome, '',
            CASE p_tipo WHEN 'pro_labore' THEN 'Sócio (pró-labore)' ELSE 'Funcionário' END,
            v_valor, p_periodicidade, p_tipo, p_dia_pagamento, v_status)
    RETURNING id INTO v_id;
  ELSE
    -- A agenda só é refeita quando ela muda, o membro é religado ou não há recorrência ativa.
    SELECT * INTO v_antigo FROM public.equipe_membros WHERE id = p_id FOR UPDATE;
    v_reprogramar := v_antigo.periodicidade IS DISTINCT FROM p_periodicidade
      OR v_antigo.dia_pagamento IS DISTINCT FROM p_dia_pagamento
      OR v_antigo.status IS DISTINCT FROM 'ativo'
      OR NOT EXISTS (SELECT 1 FROM public.despesas WHERE equipe_membro_id = p_id AND user_id = v_user AND recorrente);
    UPDATE public.equipe_membros
    SET nome = v_nome, salario = v_valor, periodicidade = p_periodicidade, tipo = p_tipo,
        dia_pagamento = p_dia_pagamento, status = v_status, updated_at = now()
    WHERE id = p_id
    RETURNING id INTO v_id;
  END IF;

  PERFORM public._sincronizar_folha(v_id, v_reprogramar);
  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.salvar_membro_folha(uuid, uuid, text, text, numeric, text, integer, boolean) IS
  'Cria (p_id nulo) ou altera um membro da folha e atualiza a conta a pagar recorrente dele. Devolve o id.';

REVOKE EXECUTE ON FUNCTION public.salvar_membro_folha(uuid, uuid, text, text, numeric, text, integer, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.salvar_membro_folha(uuid, uuid, text, text, numeric, text, integer, boolean)
  TO authenticated, service_role;

-- SECURITY DEFINER: quem está sem assinatura pode excluir o membro, mas não alterar despesas.
CREATE OR REPLACE FUNCTION public.encerrar_folha_do_membro()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.despesas SET recorrente = false, proxima_data = NULL
  WHERE equipe_membro_id = OLD.id AND user_id = OLD.user_id AND (recorrente OR proxima_data IS NOT NULL);
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS encerrar_folha_do_membro ON public.equipe_membros;
CREATE TRIGGER encerrar_folha_do_membro
  BEFORE DELETE ON public.equipe_membros
  FOR EACH ROW EXECUTE FUNCTION public.encerrar_folha_do_membro();

-- 3. Gerador de recorrências --------------------------------------------------------------------

-- Corpo de 20261217120200_rpcs_limites_recorrencia_cron.sql; a cópia passa a levar também os vínculos do modelo
-- (contato_id e, nas despesas, equipe_membro_id). Nas despesas da folha, uma data que o membro já tem (paga ou
-- não) é pulada: a série segue na próxima. CREATE OR REPLACE mantém os privilégios (só o backend).
CREATE OR REPLACE FUNCTION public._gerar_recorrencias_receitas(p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_hoje date := public.hoje_brasil();
  v_limite date;
  v_proxima date;
  v_ancora integer;
  v_dashboard uuid;
  v_status text;
  v_total integer := 0;
  v_geradas integer;
BEGIN
  FOR r IN
    SELECT * FROM public.receitas
    WHERE recorrente = true
      AND proxima_data IS NOT NULL
      AND proxima_data <= CASE WHEN status_recorrencia = 'pendente'
                               THEN coalesce(public.proxima_ocorrencia(v_hoje, tipo_recorrencia), v_hoje)
                               ELSE v_hoje END
      AND (p_user_id IS NULL OR user_id = p_user_id)
    ORDER BY proxima_data
    FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      v_status := CASE WHEN EXISTS (SELECT 1 FROM public.contas_financeiras c
                                    WHERE c.id = r.conta_id AND c.tipo = 'cartao_credito')
                       THEN 'paga'
                       ELSE coalesce(r.status_recorrencia, 'paga') END;
      v_limite := CASE WHEN v_status = 'pendente'
                       THEN coalesce(public.proxima_ocorrencia(v_hoje, r.tipo_recorrencia), v_hoje)
                       ELSE v_hoje END;
      v_ancora := coalesce((r.configuracao_recorrencia ->> 'dia_ancora')::integer, extract(day FROM r.proxima_data)::integer);
      v_dashboard := coalesce(r.dashboard_id, public.get_user_main_dashboard(r.user_id));
      v_proxima := r.proxima_data;
      v_geradas := 0;
      WHILE v_proxima IS NOT NULL AND v_proxima <= v_limite AND v_geradas < 400 LOOP
        INSERT INTO public.receitas (
          user_id, data, valor, categoria, cliente, forma_pagamento, descricao, dashboard_id,
          categoria_personalizada, status, conta_id, origem, contato_id
        ) VALUES (
          r.user_id, v_proxima, r.valor, r.categoria, r.cliente, r.forma_pagamento,
          r.descricao || ' (Recorrente)', v_dashboard, r.categoria_personalizada,
          v_status, r.conta_id, 'recorrencia', r.contato_id
        );
        v_geradas := v_geradas + 1;
        v_proxima := public.proxima_ocorrencia(v_proxima, r.tipo_recorrencia, v_ancora);
      END LOOP;
      UPDATE public.receitas
      SET proxima_data = v_proxima,
          configuracao_recorrencia = coalesce(configuracao_recorrencia, '{}'::jsonb) || jsonb_build_object('dia_ancora', v_ancora)
      WHERE id = r.id;
      v_total := v_total + v_geradas;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Recorrência de receita % não processada: %', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN v_total;
END;
$$;

CREATE OR REPLACE FUNCTION public._gerar_recorrencias_despesas(p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_hoje date := public.hoje_brasil();
  v_limite date;
  v_proxima date;
  v_ancora integer;
  v_dashboard uuid;
  v_status text;
  v_total integer := 0;
  v_geradas integer;
BEGIN
  FOR r IN
    SELECT * FROM public.despesas
    WHERE recorrente = true
      AND proxima_data IS NOT NULL
      AND proxima_data <= CASE WHEN status_recorrencia = 'pendente'
                               THEN coalesce(public.proxima_ocorrencia(v_hoje, tipo_recorrencia), v_hoje)
                               ELSE v_hoje END
      AND (p_user_id IS NULL OR user_id = p_user_id)
    ORDER BY proxima_data
    FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      v_status := CASE WHEN EXISTS (SELECT 1 FROM public.contas_financeiras c
                                    WHERE c.id = r.conta_id AND c.tipo = 'cartao_credito')
                       THEN 'paga'
                       ELSE coalesce(r.status_recorrencia, 'paga') END;
      v_limite := CASE WHEN v_status = 'pendente'
                       THEN coalesce(public.proxima_ocorrencia(v_hoje, r.tipo_recorrencia), v_hoje)
                       ELSE v_hoje END;
      v_ancora := coalesce((r.configuracao_recorrencia ->> 'dia_ancora')::integer, extract(day FROM r.proxima_data)::integer);
      v_dashboard := coalesce(r.dashboard_id, public.get_user_main_dashboard(r.user_id));
      v_proxima := r.proxima_data;
      v_geradas := 0;
      WHILE v_proxima IS NOT NULL AND v_proxima <= v_limite AND v_geradas < 400 LOOP
        IF r.equipe_membro_id IS NULL OR NOT EXISTS (
          SELECT 1 FROM public.despesas d
          WHERE d.equipe_membro_id = r.equipe_membro_id AND d.user_id = r.user_id AND d.data = v_proxima
        ) THEN
          INSERT INTO public.despesas (
            user_id, data, valor, categoria, fornecedor, forma_pagamento, descricao, dashboard_id,
            categoria_personalizada, status, conta_id, origem, contato_id, equipe_membro_id
          ) VALUES (
            r.user_id, v_proxima, r.valor, r.categoria, r.fornecedor, r.forma_pagamento,
            r.descricao || ' (Recorrente)', v_dashboard, r.categoria_personalizada,
            v_status, r.conta_id, 'recorrencia', r.contato_id, r.equipe_membro_id
          );
          v_geradas := v_geradas + 1;
        END IF;
        v_proxima := public.proxima_ocorrencia(v_proxima, r.tipo_recorrencia, v_ancora);
      END LOOP;
      UPDATE public.despesas
      SET proxima_data = v_proxima,
          configuracao_recorrencia = coalesce(configuracao_recorrencia, '{}'::jsonb) || jsonb_build_object('dia_ancora', v_ancora)
      WHERE id = r.id;
      v_total := v_total + v_geradas;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Recorrência de despesa % não processada: %', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN v_total;
END;
$$;

-- 4. Retirada do sócio --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.registrar_retirada(
  p_empresa_id uuid,
  p_tipo text,
  p_valor numeric,
  p_data date,
  p_perfil_pessoal_id uuid DEFAULT NULL,
  p_socio text DEFAULT NULL,
  p_conta_empresa_id uuid DEFAULT NULL,
  p_conta_pessoal_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_empresa public.user_dashboards;
  v_tipo_pessoal text;
  v_valor numeric := round(p_valor, 2);
  v_socio text := nullif(public.aparar_nome(left(public.aparar_nome(p_socio), 120)), '');
  v_vinculo uuid := gen_random_uuid();
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para continuar.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT * INTO v_empresa FROM public.user_dashboards WHERE id = p_empresa_id AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Empresa não encontrada.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_empresa.type IS DISTINCT FROM 'business' THEN
    RAISE EXCEPTION 'A retirada sai de um perfil empresarial.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_perfil_pessoal_id IS NOT NULL THEN
    SELECT type INTO v_tipo_pessoal FROM public.user_dashboards WHERE id = p_perfil_pessoal_id AND user_id = v_user;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Perfil pessoal não encontrado.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_tipo_pessoal IS DISTINCT FROM 'personal' THEN
      RAISE EXCEPTION 'O destino da retirada precisa ser um perfil pessoal.' USING ERRCODE = 'invalid_parameter_value';
    END IF;
  END IF;
  -- Sem perfil pessoal, uma conta pessoal informada também é recusada.
  IF (p_conta_empresa_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.contas_financeiras c WHERE c.id = p_conta_empresa_id AND c.user_id = v_user
          AND c.dashboard_id = p_empresa_id AND c.tipo <> 'cartao_credito'))
     OR (p_conta_pessoal_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.contas_financeiras c WHERE c.id = p_conta_pessoal_id AND c.user_id = v_user
          AND c.dashboard_id = p_perfil_pessoal_id AND c.tipo <> 'cartao_credito')) THEN
    RAISE EXCEPTION 'Escolha uma conta do próprio perfil que não seja cartão de crédito.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT public.minha_assinatura_ativa() THEN
    RAISE EXCEPTION 'Sua assinatura não está ativa. Assine um plano para continuar registrando.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_tipo IS NULL OR p_tipo NOT IN ('pro_labore', 'distribuicao_lucros') THEN
    RAISE EXCEPTION 'Tipo de retirada inválido: use pró-labore ou distribuição de lucros.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_valor IS NULL OR NOT (v_valor > 0 AND v_valor < 100000000) THEN
    RAISE EXCEPTION 'Informe um valor maior que zero e menor que R$ 100.000.000,00.'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_data IS NULL THEN
    RAISE EXCEPTION 'Informe a data da retirada.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF NOT isfinite(p_data) THEN
    RAISE EXCEPTION 'Informe uma data válida.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  -- A retirada já sai como paga: não existe pagamento no futuro.
  IF p_data > public.hoje_brasil() THEN
    RAISE EXCEPTION 'A data da retirada não pode ser depois de hoje.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- O fornecedor é o sócio: a distribuição de lucros por pessoa usa esse nome.
  INSERT INTO public.despesas (user_id, dashboard_id, conta_id, data, data_pagamento, valor, categoria, descricao,
                               fornecedor, forma_pagamento, status, origem, vinculo_id)
  VALUES (v_user, p_empresa_id, p_conta_empresa_id, p_data, p_data, v_valor,
          CASE p_tipo WHEN 'pro_labore' THEN 'pro-labore' ELSE 'distribuicao-lucros' END,
          CASE p_tipo WHEN 'pro_labore' THEN 'Pró-labore' ELSE 'Distribuição de lucros' END
            || coalesce(' — ' || v_socio, ''),
          v_socio, 'pix', 'paga', 'app', v_vinculo);

  IF p_perfil_pessoal_id IS NOT NULL THEN
    INSERT INTO public.receitas (user_id, dashboard_id, conta_id, data, data_pagamento, valor, categoria, descricao,
                                 forma_pagamento, status, origem, vinculo_id)
    VALUES (v_user, p_perfil_pessoal_id, p_conta_pessoal_id, p_data, p_data, v_valor, 'pro-labore-lucros',
            CASE p_tipo WHEN 'pro_labore' THEN 'Pró-labore de ' ELSE 'Lucros de ' END || v_empresa.name,
            'pix', 'paga', 'app', v_vinculo);
  END IF;
  RETURN v_vinculo;
END;
$$;

COMMENT ON FUNCTION public.registrar_retirada(uuid, text, numeric, date, uuid, text, uuid, uuid) IS
  'Retirada do sócio: despesa paga na empresa e, com perfil pessoal, receita paga nele. Devolve o vinculo_id.';

-- Editar valor, data ou competência de um lado leva ao outro. SECURITY INVOKER: a RLS do dono vale. A alteração
-- feita aqui dentro tem pg_trigger_depth() = 1 e não volta.
CREATE OR REPLACE FUNCTION public.sincronizar_vinculo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_outra text := CASE TG_TABLE_NAME WHEN 'receitas' THEN 'despesas' ELSE 'receitas' END;
BEGIN
  EXECUTE format(
    'UPDATE public.%I SET valor = $1, data = $2, competencia = $3,
            data_pagamento = CASE WHEN status = ''paga'' THEN $2 ELSE data_pagamento END
     WHERE vinculo_id = $4 AND user_id = $5', v_outra)
  USING NEW.valor, NEW.data, NEW.competencia, NEW.vinculo_id, NEW.user_id;
  -- Como em marcar_como_pago: preencher_lancamento faz a competência padrão acompanhar a data; gravá-la de novo,
  -- agora diferente da linha, a mantém igual à do lado editado.
  EXECUTE format(
    'UPDATE public.%I SET competencia = $1 WHERE vinculo_id = $2 AND user_id = $3 AND competencia IS DISTINCT FROM $1',
    v_outra)
  USING NEW.competencia, NEW.vinculo_id, NEW.user_id;
  RETURN NULL;
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['receitas', 'despesas'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS sincronizar_vinculo ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER sincronizar_vinculo
         AFTER UPDATE OF valor, data, competencia ON public.%I
         FOR EACH ROW
         WHEN (NEW.vinculo_id IS NOT NULL AND pg_trigger_depth() = 0
               AND (OLD.valor IS DISTINCT FROM NEW.valor OR OLD.data IS DISTINCT FROM NEW.data
                    OR OLD.competencia IS DISTINCT FROM NEW.competencia))
         EXECUTE FUNCTION public.sincronizar_vinculo()', t);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.excluir_retirada(p_vinculo_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_despesas integer;
  v_receitas integer;
BEGIN
  IF NOT public.minha_assinatura_ativa() THEN
    RAISE EXCEPTION 'Sua assinatura não está ativa. Assine um plano para continuar registrando.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  DELETE FROM public.despesas WHERE vinculo_id = p_vinculo_id AND user_id = auth.uid();
  GET DIAGNOSTICS v_despesas = ROW_COUNT;
  DELETE FROM public.receitas WHERE vinculo_id = p_vinculo_id AND user_id = auth.uid();
  GET DIAGNOSTICS v_receitas = ROW_COUNT;
  RETURN v_despesas + v_receitas;
END;
$$;

COMMENT ON FUNCTION public.excluir_retirada(uuid) IS
  'Apaga a despesa e a receita de uma retirada do sócio. Devolve quantas linhas apagou.';

REVOKE EXECUTE ON FUNCTION public.registrar_retirada(uuid, text, numeric, date, uuid, text, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_retirada(uuid, text, numeric, date, uuid, text, uuid, uuid)
  TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.excluir_retirada(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_retirada(uuid) TO authenticated, service_role;

-- 5. Backfill ----------------------------------------------------------------------------------

-- Idempotente pelo "sem despesa ligada". Um registro antigo com problema vira aviso e não derruba a migração.
CREATE OR REPLACE FUNCTION public._backfill_folha()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT m.id FROM public.equipe_membros m
    JOIN public.user_dashboards d ON d.id = m.dashboard_id AND d.user_id = m.user_id AND d.type = 'business'
    JOIN auth.users u ON u.id = m.user_id
    WHERE m.status = 'ativo' AND round(m.salario, 2) > 0 AND round(m.salario, 2) < 100000000
      AND NOT EXISTS (SELECT 1 FROM public.despesas x WHERE x.equipe_membro_id = m.id)
  LOOP
    BEGIN
      PERFORM public._sincronizar_folha(r.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Folha do membro % não programada: %', r.id, SQLERRM;
    END;
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._backfill_folha() FROM PUBLIC, anon, authenticated;

SELECT public._backfill_folha();
