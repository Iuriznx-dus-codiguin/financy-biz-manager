-- =============================================================================
-- Onboarding em 3 passos: saldo na conta principal e cartão opcional (reestruturação, fase 2 — spec §15.11)
-- =============================================================================
-- Redefine public.concluir_onboarding(jsonb) (20260927120300), mesma assinatura. Continua aceitando todas as chaves
-- antigas, idempotente e SECURITY DEFINER (é a única escrita permitida antes do pagamento), e acrescenta:
--   - saldo_conta + saldo_carteira: saldo_inicial da conta principal do perfil padrão, a partir de hoje (São Paulo);
--   - cartao { nome, limite, dia_fechamento, dia_vencimento } (opcional): conta cartao_credito paga pela principal.
--     Nome de 1 a 60 caracteres, limite de 0 a 99.999.999 e dias inteiros de 1 a 31; senão, 22023;
--   - saldo_conta, saldo_carteira e limite "NaN" ou infinito são recusados com 22023, antes de qualquer escrita;
--   - prazo (AAAA-MM-DD, opcional): prazo do objetivo; sem ele, vale o prazo_meta ('3-meses', '1-ano'...).
-- contas_financeiras não tem gatilho de limite (só o paywall por RLS, que esta função atravessa como dona).
--
-- Idempotente. Não altera dados existentes.
--
-- REVERSÃO (volta à definição de 20260927120300; contas e saldos já gravados ficam como estão):
--   CREATE OR REPLACE FUNCTION public.concluir_onboarding(p_dados jsonb)
--   RETURNS jsonb
--   LANGUAGE plpgsql
--   SECURITY DEFINER
--   SET search_path = public
--   AS $$
--   DECLARE
--     v_uid uuid := auth.uid();
--     v_tipo_usuario text := coalesce(nullif(p_dados ->> 'user_type', ''), 'pessoal');
--     v_tipo_dashboard text;
--     v_nome_preferido text := left(nullif(trim(p_dados ->> 'nome_preferido'), ''), 120);
--     v_nome_empresa text := left(nullif(trim(p_dados ->> 'nome_empresa'), ''), 120);
--     v_nome_dashboard text;
--     v_telefone text := nullif(trim(p_dados ->> 'whatsapp'), '');
--     v_dashboard uuid;
--     v_dashboard_vazio boolean;
--     v_gasto jsonb;
--     v_valor numeric;
--     v_meses integer;
--     v_valor_meta numeric;
--     v_hoje date := public.hoje_brasil();
--   BEGIN
--     IF v_uid IS NULL THEN
--       RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501';
--     END IF;
--     IF v_tipo_usuario NOT IN ('pessoal', 'empresarial') THEN
--       RAISE EXCEPTION 'Tipo de usuário inválido' USING ERRCODE = '22023';
--     END IF;
--
--     -- Idempotente: concluir de novo não duplica gastos nem metas.
--     IF EXISTS (SELECT 1 FROM public.onboarding_data WHERE user_id = v_uid) THEN
--       SELECT id INTO v_dashboard FROM public.user_dashboards WHERE user_id = v_uid AND is_default LIMIT 1;
--       RETURN jsonb_build_object('dashboard_id', v_dashboard, 'ja_concluido', true);
--     END IF;
--
--     v_tipo_dashboard := CASE WHEN v_tipo_usuario = 'empresarial' THEN 'business' ELSE 'personal' END;
--     v_nome_dashboard := coalesce(CASE WHEN v_tipo_usuario = 'empresarial' THEN v_nome_empresa END,
--                                  v_nome_preferido, 'Perfil Principal');
--
--     PERFORM pg_advisory_xact_lock(hashtext('user_dashboards:' || v_uid::text));
--     SELECT id INTO v_dashboard FROM public.user_dashboards WHERE user_id = v_uid AND is_default LIMIT 1;
--
--     IF v_dashboard IS NULL THEN
--       INSERT INTO public.user_dashboards (user_id, name, type, is_default)
--       VALUES (v_uid, v_nome_dashboard, v_tipo_dashboard, true)
--       RETURNING id INTO v_dashboard;
--     ELSE
--       -- O app cria um dashboard padrão ao entrar, antes do onboarding. Enquanto ele está vazio,
--       -- assume o tipo e o nome escolhidos aqui (antes todo usuário PF ficava com dashboard PJ).
--       v_dashboard_vazio := NOT EXISTS (SELECT 1 FROM public.receitas WHERE dashboard_id = v_dashboard)
--         AND NOT EXISTS (SELECT 1 FROM public.despesas WHERE dashboard_id = v_dashboard)
--         AND NOT EXISTS (SELECT 1 FROM public.impostos WHERE dashboard_id = v_dashboard)
--         AND NOT EXISTS (SELECT 1 FROM public.metas WHERE dashboard_id = v_dashboard)
--         AND NOT EXISTS (SELECT 1 FROM public.equipe_membros WHERE dashboard_id = v_dashboard);
--       IF v_dashboard_vazio THEN
--         UPDATE public.user_dashboards
--         SET type = v_tipo_dashboard,
--             name = CASE WHEN EXISTS (SELECT 1 FROM public.user_dashboards
--                                      WHERE user_id = v_uid AND name = v_nome_dashboard AND id <> v_dashboard)
--                         THEN name ELSE v_nome_dashboard END
--         WHERE id = v_dashboard;
--       ELSIF v_tipo_usuario = 'empresarial' AND v_nome_empresa IS NOT NULL THEN
--         UPDATE public.user_dashboards SET name = v_nome_empresa
--         WHERE id = v_dashboard
--           AND NOT EXISTS (SELECT 1 FROM public.user_dashboards WHERE user_id = v_uid AND name = v_nome_empresa AND id <> v_dashboard);
--       END IF;
--     END IF;
--
--     IF v_telefone IS NOT NULL THEN
--       BEGIN
--         UPDATE public.profiles
--         SET telefone = v_telefone,
--             nome_completo = coalesce(v_nome_preferido, nome_completo)
--         WHERE id = v_uid;
--       EXCEPTION WHEN unique_violation THEN
--         RAISE EXCEPTION 'Este número de telefone já está cadastrado' USING ERRCODE = '23505';
--       END;
--     END IF;
--
--     INSERT INTO public.onboarding_data (
--       user_id, user_type, how_did_you_know, salary_range, revenue_range, nome_preferido, termos_aceitos,
--       saldo_conta, saldo_carteira, dividas_atuais, receita_extra
--     ) VALUES (
--       v_uid, v_tipo_usuario, nullif(p_dados ->> 'how_did_you_know', ''), nullif(p_dados ->> 'salary_range', ''),
--       nullif(p_dados ->> 'revenue_range', ''), v_nome_preferido, coalesce((p_dados ->> 'termos_aceitos')::boolean, false),
--       (p_dados ->> 'saldo_conta')::numeric, (p_dados ->> 'saldo_carteira')::numeric,
--       (p_dados ->> 'dividas_atuais')::numeric, (p_dados ->> 'receita_mensal')::numeric
--     );
--
--     IF jsonb_typeof(p_dados -> 'gastos_iniciais') = 'array' THEN
--       FOR v_gasto IN SELECT value FROM jsonb_array_elements(p_dados -> 'gastos_iniciais') LIMIT 50 LOOP
--         v_valor := nullif(v_gasto ->> 'valor_mensal', '')::numeric;
--         CONTINUE WHEN v_valor IS NULL OR v_valor <= 0 OR v_valor > 99999999
--                    OR nullif(trim(v_gasto ->> 'descricao'), '') IS NULL;
--         INSERT INTO public.despesas (user_id, dashboard_id, data, valor, descricao, categoria, forma_pagamento, fornecedor)
--         VALUES (v_uid, v_dashboard, v_hoje, round(v_valor, 2), left(trim(v_gasto ->> 'descricao'), 200),
--                 coalesce(nullif(v_gasto ->> 'categoria', ''), 'outros'),
--                 coalesce(nullif(v_gasto ->> 'forma_pagamento', ''), 'pix'), '');
--       END LOOP;
--     END IF;
--
--     v_valor_meta := nullif(p_dados ->> 'valor_meta', '')::numeric;
--     IF nullif(trim(p_dados ->> 'meta_financeira'), '') IS NOT NULL AND v_valor_meta > 0 THEN
--       v_meses := CASE p_dados ->> 'prazo_meta'
--         WHEN '3-meses' THEN 3 WHEN '6-meses' THEN 6 WHEN '1-ano' THEN 12 WHEN '2-anos' THEN 24 WHEN '5-anos' THEN 60
--         ELSE 12 END;
--       INSERT INTO public.metas (user_id, dashboard_id, titulo, categoria, valor_meta, valor_atual, prazo, progresso, status)
--       VALUES (v_uid, v_dashboard, left(trim(p_dados ->> 'meta_financeira'), 200), 'Financeira', round(v_valor_meta, 2), 0,
--               (v_hoje + make_interval(months => v_meses))::date, 0, 'em_andamento');
--     END IF;
--
--     RETURN jsonb_build_object('dashboard_id', v_dashboard, 'ja_concluido', false);
--   END;
--   $$;
-- =============================================================================

CREATE OR REPLACE FUNCTION public.concluir_onboarding(p_dados jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tipo_usuario text := coalesce(nullif(p_dados ->> 'user_type', ''), 'pessoal');
  v_tipo_dashboard text;
  v_nome_preferido text := left(nullif(trim(p_dados ->> 'nome_preferido'), ''), 120);
  v_nome_empresa text := left(nullif(trim(p_dados ->> 'nome_empresa'), ''), 120);
  v_nome_dashboard text;
  v_telefone text := nullif(trim(p_dados ->> 'whatsapp'), '');
  v_dashboard uuid;
  v_dashboard_vazio boolean;
  v_gasto jsonb;
  v_valor numeric;
  v_meses integer;
  v_valor_meta numeric;
  v_hoje date := public.hoje_brasil();
  v_prazo date;
  v_saldo_conta numeric;
  v_saldo_carteira numeric;
  v_cartao jsonb := nullif(p_dados -> 'cartao', 'null'::jsonb);
  v_cartao_nome text;
  v_cartao_limite numeric;
  v_dia_fechamento numeric;
  v_dia_vencimento numeric;
  v_principal uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501';
  END IF;
  IF v_tipo_usuario NOT IN ('pessoal', 'empresarial') THEN
    RAISE EXCEPTION 'Tipo de usuário inválido' USING ERRCODE = '22023';
  END IF;

  -- Idempotente: concluir de novo não duplica gastos nem metas.
  IF EXISTS (SELECT 1 FROM public.onboarding_data WHERE user_id = v_uid) THEN
    SELECT id INTO v_dashboard FROM public.user_dashboards WHERE user_id = v_uid AND is_default LIMIT 1;
    RETURN jsonb_build_object('dashboard_id', v_dashboard, 'ja_concluido', true);
  END IF;

  -- O tipo numeric aceita "NaN" e "Infinity": o saldo da conta principal ficaria inutilizável.
  v_saldo_conta := (p_dados ->> 'saldo_conta')::numeric;
  v_saldo_carteira := (p_dados ->> 'saldo_carteira')::numeric;
  IF v_saldo_conta IN ('NaN', 'Infinity', '-Infinity') OR v_saldo_carteira IN ('NaN', 'Infinity', '-Infinity') THEN
    RAISE EXCEPTION 'Saldo inválido.' USING ERRCODE = '22023';
  END IF;

  -- Cartão opcional (mesmas regras da tela) e prazo do objetivo: recusados antes de qualquer escrita.
  IF v_cartao IS NOT NULL THEN
    IF jsonb_typeof(v_cartao) <> 'object' THEN
      RAISE EXCEPTION 'Dados do cartão inválidos.' USING ERRCODE = '22023';
    END IF;
    v_cartao_nome := btrim(coalesce(v_cartao ->> 'nome', ''));
    IF char_length(v_cartao_nome) NOT BETWEEN 1 AND 60 THEN
      RAISE EXCEPTION 'Informe o nome do cartão, com até 60 caracteres.' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_cartao -> 'limite') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Informe o limite do cartão, de 0 a 99.999.999.' USING ERRCODE = '22023';
    END IF;
    v_cartao_limite := (v_cartao ->> 'limite')::numeric;
    IF v_cartao_limite NOT BETWEEN 0 AND 99999999 THEN
      RAISE EXCEPTION 'Informe o limite do cartão, de 0 a 99.999.999.' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_cartao -> 'dia_fechamento') IS DISTINCT FROM 'number'
       OR jsonb_typeof(v_cartao -> 'dia_vencimento') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Informe os dias de fechamento e vencimento, de 1 a 31.' USING ERRCODE = '22023';
    END IF;
    v_dia_fechamento := (v_cartao ->> 'dia_fechamento')::numeric;
    v_dia_vencimento := (v_cartao ->> 'dia_vencimento')::numeric;
    IF v_dia_fechamento NOT BETWEEN 1 AND 31 OR v_dia_fechamento <> trunc(v_dia_fechamento)
       OR v_dia_vencimento NOT BETWEEN 1 AND 31 OR v_dia_vencimento <> trunc(v_dia_vencimento) THEN
      RAISE EXCEPTION 'Informe os dias de fechamento e vencimento, de 1 a 31.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF nullif(p_dados ->> 'prazo', '') IS NOT NULL THEN
    BEGIN
      IF p_dados ->> 'prazo' !~ '^\d{4}-\d{2}-\d{2}$' THEN
        RAISE EXCEPTION 'Prazo do objetivo inválido.' USING ERRCODE = '22023';
      END IF;
      v_prazo := (p_dados ->> 'prazo')::date;
    EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
      RAISE EXCEPTION 'Prazo do objetivo inválido.' USING ERRCODE = '22023';
    END;
  END IF;

  v_tipo_dashboard := CASE WHEN v_tipo_usuario = 'empresarial' THEN 'business' ELSE 'personal' END;
  v_nome_dashboard := coalesce(CASE WHEN v_tipo_usuario = 'empresarial' THEN v_nome_empresa END,
                               v_nome_preferido, 'Perfil Principal');

  PERFORM pg_advisory_xact_lock(hashtext('user_dashboards:' || v_uid::text));
  SELECT id INTO v_dashboard FROM public.user_dashboards WHERE user_id = v_uid AND is_default LIMIT 1;

  IF v_dashboard IS NULL THEN
    INSERT INTO public.user_dashboards (user_id, name, type, is_default)
    VALUES (v_uid, v_nome_dashboard, v_tipo_dashboard, true)
    RETURNING id INTO v_dashboard;
  ELSE
    -- O app cria um dashboard padrão ao entrar, antes do onboarding. Enquanto ele está vazio,
    -- assume o tipo e o nome escolhidos aqui (antes todo usuário PF ficava com dashboard PJ).
    v_dashboard_vazio := NOT EXISTS (SELECT 1 FROM public.receitas WHERE dashboard_id = v_dashboard)
      AND NOT EXISTS (SELECT 1 FROM public.despesas WHERE dashboard_id = v_dashboard)
      AND NOT EXISTS (SELECT 1 FROM public.impostos WHERE dashboard_id = v_dashboard)
      AND NOT EXISTS (SELECT 1 FROM public.metas WHERE dashboard_id = v_dashboard)
      AND NOT EXISTS (SELECT 1 FROM public.equipe_membros WHERE dashboard_id = v_dashboard);
    IF v_dashboard_vazio THEN
      UPDATE public.user_dashboards
      SET type = v_tipo_dashboard,
          name = CASE WHEN EXISTS (SELECT 1 FROM public.user_dashboards
                                   WHERE user_id = v_uid AND name = v_nome_dashboard AND id <> v_dashboard)
                      THEN name ELSE v_nome_dashboard END
      WHERE id = v_dashboard;
    ELSIF v_tipo_usuario = 'empresarial' AND v_nome_empresa IS NOT NULL THEN
      UPDATE public.user_dashboards SET name = v_nome_empresa
      WHERE id = v_dashboard
        AND NOT EXISTS (SELECT 1 FROM public.user_dashboards WHERE user_id = v_uid AND name = v_nome_empresa AND id <> v_dashboard);
    END IF;
  END IF;

  IF v_telefone IS NOT NULL THEN
    BEGIN
      UPDATE public.profiles
      SET telefone = v_telefone,
          nome_completo = coalesce(v_nome_preferido, nome_completo)
      WHERE id = v_uid;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Este número de telefone já está cadastrado' USING ERRCODE = '23505';
    END;
  END IF;

  INSERT INTO public.onboarding_data (
    user_id, user_type, how_did_you_know, salary_range, revenue_range, nome_preferido, termos_aceitos,
    saldo_conta, saldo_carteira, dividas_atuais, receita_extra
  ) VALUES (
    v_uid, v_tipo_usuario, nullif(p_dados ->> 'how_did_you_know', ''), nullif(p_dados ->> 'salary_range', ''),
    nullif(p_dados ->> 'revenue_range', ''), v_nome_preferido, coalesce((p_dados ->> 'termos_aceitos')::boolean, false),
    v_saldo_conta, v_saldo_carteira,
    (p_dados ->> 'dividas_atuais')::numeric, (p_dados ->> 'receita_mensal')::numeric
  );

  -- Conta principal do perfil padrão (criada pelo gatilho do perfil): recebe o saldo de hoje. Sem saldo no corpo,
  -- fica como está.
  SELECT id INTO v_principal FROM public.contas_financeiras
  WHERE dashboard_id = v_dashboard AND user_id = v_uid AND principal;
  IF v_saldo_conta IS NOT NULL OR v_saldo_carteira IS NOT NULL THEN
    UPDATE public.contas_financeiras
    SET saldo_inicial = round(coalesce(v_saldo_conta, 0) + coalesce(v_saldo_carteira, 0), 2),
        data_saldo_inicial = v_hoje
    WHERE id = v_principal;
  END IF;

  -- O cartão é criado aqui porque o paywall recusa o insert direto antes do pagamento (não há limite de contas).
  IF v_cartao IS NOT NULL THEN
    INSERT INTO public.contas_financeiras (
      user_id, dashboard_id, nome, tipo, limite, dia_fechamento, dia_vencimento, conta_pagamento_id
    ) VALUES (
      v_uid, v_dashboard, v_cartao_nome, 'cartao_credito', round(v_cartao_limite, 2), v_dia_fechamento,
      v_dia_vencimento, v_principal
    );
  END IF;

  IF jsonb_typeof(p_dados -> 'gastos_iniciais') = 'array' THEN
    FOR v_gasto IN SELECT value FROM jsonb_array_elements(p_dados -> 'gastos_iniciais') LIMIT 50 LOOP
      v_valor := nullif(v_gasto ->> 'valor_mensal', '')::numeric;
      CONTINUE WHEN v_valor IS NULL OR v_valor <= 0 OR v_valor > 99999999
                 OR nullif(trim(v_gasto ->> 'descricao'), '') IS NULL;
      INSERT INTO public.despesas (user_id, dashboard_id, data, valor, descricao, categoria, forma_pagamento, fornecedor)
      VALUES (v_uid, v_dashboard, v_hoje, round(v_valor, 2), left(trim(v_gasto ->> 'descricao'), 200),
              coalesce(nullif(v_gasto ->> 'categoria', ''), 'outros'),
              coalesce(nullif(v_gasto ->> 'forma_pagamento', ''), 'pix'), '');
    END LOOP;
  END IF;

  v_valor_meta := nullif(p_dados ->> 'valor_meta', '')::numeric;
  IF nullif(trim(p_dados ->> 'meta_financeira'), '') IS NOT NULL AND v_valor_meta > 0 THEN
    v_meses := CASE p_dados ->> 'prazo_meta'
      WHEN '3-meses' THEN 3 WHEN '6-meses' THEN 6 WHEN '1-ano' THEN 12 WHEN '2-anos' THEN 24 WHEN '5-anos' THEN 60
      ELSE 12 END;
    INSERT INTO public.metas (user_id, dashboard_id, titulo, categoria, valor_meta, valor_atual, prazo, progresso, status)
    VALUES (v_uid, v_dashboard, left(trim(p_dados ->> 'meta_financeira'), 200), 'Financeira', round(v_valor_meta, 2), 0,
            coalesce(v_prazo, (v_hoje + make_interval(months => v_meses))::date), 0, 'em_andamento');
  END IF;

  RETURN jsonb_build_object('dashboard_id', v_dashboard, 'ja_concluido', false);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.concluir_onboarding(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.concluir_onboarding(jsonb) TO authenticated, service_role;
