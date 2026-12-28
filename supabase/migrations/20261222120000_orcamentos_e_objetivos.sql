-- =============================================================================
-- Orçamentos, aportes de objetivos e conta do objetivo (reestruturação, fase 2 — spec §10)
-- =============================================================================
-- 1. public.orcamentos: limite mensal por categoria do perfil, que vale para todo mês (sem coluna de mês nem
--    "ativo": remover apaga a linha). categoria_personalizada '' = sem personalizada; "outros" + "Pets" não se
--    mistura com "outros". O front grava por upsert em (dashboard_id, categoria, categoria_personalizada).
-- 2. public.metas_aportes: cada aporte (positivo) ou resgate (negativo) de um objetivo. metas.valor_atual passa
--    a ser a soma dos aportes, mantida por gatilho. Quem grava valor_atual direto (n8n, telas antigas) ganha um
--    aporte de ajuste com a diferença, para o valor não ser sobrescrito pelo próximo aporte. Um aporte pode ter
--    uma transferência 'aporte_objetivo' vinculada: excluir um apaga o outro. Excluir o objetivo apaga os aportes e mantém as transferências (o
--    dinheiro foi movido de verdade).
-- 3. metas.conta_id (opcional): conta onde o dinheiro do objetivo fica. Do mesmo perfil, não arquivada e que
--    não seja cartão. O n8n não informa a conta: insert sem ela segue igual.
-- 4. metas: progresso e status calculados por gatilho a partir de valor_atual, valor_meta e prazo.
-- 5. RLS do dono com posse do perfil + policies restritivas do paywall nas duas tabelas novas (igual a
--    contas_financeiras).
-- 6. public.registrar_aporte: aporte/resgate atômico, com a transferência quando o objetivo tem conta e a
--    origem é informada.
-- 7. Backfill idempotente: cada meta com valor_atual > 0 e sem aportes ganha um aporte de mesmo valor, para o
--    valor guardado não sumir quando a soma passar a valer.
--
-- Idempotente. Não apaga nem altera dados existentes (só cria os aportes do backfill e recalcula progresso e
-- status das metas que recebem aporte).
--
-- REVERSÃO (apaga orçamentos e aportes; metas.valor_atual fica com a última soma e as transferências
-- 'aporte_objetivo' ficam, porque o dinheiro foi movido de verdade):
--   DROP FUNCTION IF EXISTS public.registrar_aporte(uuid, numeric, date, uuid);
--   DROP FUNCTION IF EXISTS public._backfill_aportes_metas();
--   DROP TRIGGER IF EXISTS calcular_progresso_meta ON public.metas;
--   DROP TRIGGER IF EXISTS validar_conta_da_meta ON public.metas;
--   DROP TRIGGER IF EXISTS desvincular_transferencias_da_meta ON public.metas;
--   DROP TRIGGER IF EXISTS ajustar_aportes_da_meta ON public.metas;
--   DROP FUNCTION IF EXISTS public.ajustar_aportes_da_meta();
--   DROP TABLE IF EXISTS public.metas_aportes;  -- leva gatilhos e policies
--   DROP TABLE IF EXISTS public.orcamentos;     -- leva gatilho e policies
--   DROP FUNCTION IF EXISTS public.calcular_progresso_meta();
--   DROP FUNCTION IF EXISTS public.validar_conta_da_meta();
--   DROP FUNCTION IF EXISTS public.desvincular_transferencias_da_meta();
--   DROP FUNCTION IF EXISTS public.preencher_aporte();
--   DROP FUNCTION IF EXISTS public.recalcular_valor_atual_meta();
--   DROP FUNCTION IF EXISTS public.apagar_transferencia_do_aporte();
--   DROP INDEX IF EXISTS public.idx_metas_conta;
--   ALTER TABLE public.metas DROP COLUMN IF EXISTS conta_id;
-- =============================================================================

-- 1. Orçamentos ----------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.orcamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  dashboard_id uuid NOT NULL REFERENCES public.user_dashboards (id) ON DELETE CASCADE,
  categoria text NOT NULL CONSTRAINT orcamentos_categoria_check CHECK (char_length(btrim(categoria)) >= 1),
  categoria_personalizada text NOT NULL DEFAULT '',
  valor_mensal numeric(14,2) NOT NULL CONSTRAINT orcamentos_valor_mensal_check
    CHECK (valor_mensal > 0 AND valor_mensal < 100000000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orcamentos_perfil_categoria_key UNIQUE (dashboard_id, categoria, categoria_personalizada)
);

COMMENT ON TABLE public.orcamentos IS
  'Limite mensal por categoria do perfil; vale para todo mês. Upsert em (dashboard_id, categoria, categoria_personalizada).';
COMMENT ON COLUMN public.orcamentos.categoria_personalizada IS
  'Nome da categoria personalizada ('''' = sem personalizada): "outros" + "Pets" é outro orçamento que "outros".';

CREATE INDEX IF NOT EXISTS idx_orcamentos_user ON public.orcamentos (user_id);

-- 2. Aportes dos objetivos e conta do objetivo -------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.metas_aportes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  dashboard_id uuid NOT NULL REFERENCES public.user_dashboards (id) ON DELETE CASCADE,
  meta_id uuid NOT NULL REFERENCES public.metas (id) ON DELETE CASCADE,
  valor numeric(14,2) NOT NULL CONSTRAINT metas_aportes_valor_check CHECK (valor <> 0 AND abs(valor) < 100000000),
  data date NOT NULL,
  transferencia_id uuid REFERENCES public.transferencias (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.metas_aportes IS
  'Aportes (positivos) e resgates (negativos) dos objetivos. metas.valor_atual = soma, mantida por gatilho.';
COMMENT ON COLUMN public.metas_aportes.transferencia_id IS
  'Transferência aporte_objetivo vinculada: excluir o aporte apaga a transferência, e vice-versa.';

CREATE INDEX IF NOT EXISTS idx_metas_aportes_meta ON public.metas_aportes (meta_id);
CREATE INDEX IF NOT EXISTS idx_metas_aportes_dashboard_data ON public.metas_aportes (dashboard_id, data);
CREATE INDEX IF NOT EXISTS idx_metas_aportes_user ON public.metas_aportes (user_id);
-- Uma transferência é de um aporte só.
CREATE UNIQUE INDEX IF NOT EXISTS metas_aportes_transferencia_key
  ON public.metas_aportes (transferencia_id) WHERE transferencia_id IS NOT NULL;

ALTER TABLE public.metas
  ADD COLUMN IF NOT EXISTS conta_id uuid REFERENCES public.contas_financeiras (id) ON DELETE SET NULL;
COMMENT ON COLUMN public.metas.conta_id IS
  'Conta onde o dinheiro do objetivo fica (opcional): do mesmo perfil, não arquivada e que não seja cartão.';
CREATE INDEX IF NOT EXISTS idx_metas_conta ON public.metas (conta_id) WHERE conta_id IS NOT NULL;

-- 3. Gatilhos dos objetivos -------------------------------------------------------------------------

-- (d) Progresso = valor_atual / valor_meta em %, arredondado para baixo e limitado a 0..100 (0 se a meta ≤ 0),
-- como progressoDoObjetivo (_shared/objetivos.ts): 99,6% é 99, e só completo é 100.
-- Status: concluida (atual ≥ meta, mesmo com prazo vencido), atrasada (prazo < hoje em São Paulo) ou
-- em_andamento. Não mexe em valor_atual. Só preenche: os limites evitam recusar um insert.
CREATE OR REPLACE FUNCTION public.calcular_progresso_meta()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.progresso := CASE
    WHEN round(NEW.valor_meta, 2) > 0
      THEN least(greatest(floor(round(NEW.valor_atual, 2) * 100 / round(NEW.valor_meta, 2)), 0), 100)::integer
    ELSE 0 END;
  NEW.status := CASE
    WHEN NEW.valor_atual >= NEW.valor_meta THEN 'concluida'
    WHEN NEW.prazo < public.hoje_brasil() THEN 'atrasada'
    ELSE 'em_andamento' END;
  RETURN NEW;
END;
$$;

-- Conta do objetivo: do mesmo perfil e dono, não arquivada e que não seja cartão. Conferida quando é informada
-- ou quando o objetivo muda de perfil/dono. Roda depois de ensure_meta_dashboard_trigger (gatilhos BEFORE
-- disparam em ordem alfabética), que preenche o perfil. A RLS esconde as contas de outra pessoa.
CREATE OR REPLACE FUNCTION public.validar_conta_da_meta()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_conta public.contas_financeiras;
BEGIN
  IF NEW.conta_id IS NULL
     OR (TG_OP = 'UPDATE' AND NEW.conta_id IS NOT DISTINCT FROM OLD.conta_id
         AND NEW.dashboard_id IS NOT DISTINCT FROM OLD.dashboard_id AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id) THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_conta FROM public.contas_financeiras WHERE id = NEW.conta_id;
  IF NOT FOUND OR v_conta.dashboard_id IS DISTINCT FROM NEW.dashboard_id OR v_conta.user_id <> NEW.user_id THEN
    RAISE EXCEPTION 'A conta do objetivo precisa ser do mesmo perfil.'
      USING ERRCODE = 'P0001', HINT = 'CONTA_DE_OUTRO_PERFIL';
  END IF;
  IF v_conta.tipo = 'cartao_credito' THEN
    RAISE EXCEPTION 'A conta do objetivo não pode ser um cartão de crédito. Escolha uma conta.' USING ERRCODE = 'P0001';
  END IF;
  IF v_conta.arquivada THEN
    RAISE EXCEPTION 'A conta do objetivo está arquivada. Escolha outra conta.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

-- (c) Antes de excluir o objetivo, desvincula as transferências dos aportes: a cascata apaga os aportes, mas
-- as transferências ficam. SECURITY DEFINER para valer também sem assinatura (excluir é permitido); só mexe
-- nos aportes do objetivo que a própria exclusão já autorizou. Mudar só transferencia_id não dispara o
-- recálculo (a), que alteraria a linha que está sendo excluída.
CREATE OR REPLACE FUNCTION public.desvincular_transferencias_da_meta()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.metas_aportes SET transferencia_id = NULL
  WHERE meta_id = OLD.id AND transferencia_id IS NOT NULL;
  RETURN OLD;
END;
$$;

-- (e) valor_atual gravado direto na meta (insert ou update que não vem dos aportes): grava um aporte de ajuste
-- com a diferença para a soma, sem transferência, para o valor entrar na soma em vez de ser sobrescrito pelo
-- próximo aporte. Só no primeiro nível (pg_trigger_depth() = 0 no WHEN): a gravação do gatilho (a) não entra.
-- Conveniência: se o ajuste não puder ser gravado (perfil inexistente, valor fora da faixa), a meta é gravada
-- do mesmo jeito. SECURITY DEFINER: a escrita na meta já passou pela RLS e pelo paywall.
CREATE OR REPLACE FUNCTION public.ajustar_aportes_da_meta()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ajuste numeric;
BEGIN
  BEGIN
    SELECT round(NEW.valor_atual, 2) - coalesce(sum(a.valor), 0) INTO v_ajuste
    FROM public.metas_aportes a WHERE a.meta_id = NEW.id;
    IF v_ajuste <> 0 THEN
      INSERT INTO public.metas_aportes (user_id, dashboard_id, meta_id, valor, data)
      VALUES (NEW.user_id, NEW.dashboard_id, NEW.id, v_ajuste, public.hoje_brasil());
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Ajuste de aportes do objetivo % não gravado: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS ajustar_aportes_da_meta ON public.metas;
CREATE TRIGGER ajustar_aportes_da_meta
  AFTER INSERT OR UPDATE OF valor_atual ON public.metas
  FOR EACH ROW WHEN (pg_trigger_depth() = 0)
  EXECUTE FUNCTION public.ajustar_aportes_da_meta();

DROP TRIGGER IF EXISTS calcular_progresso_meta ON public.metas;
CREATE TRIGGER calcular_progresso_meta
  BEFORE INSERT OR UPDATE ON public.metas
  FOR EACH ROW EXECUTE FUNCTION public.calcular_progresso_meta();

DROP TRIGGER IF EXISTS validar_conta_da_meta ON public.metas;
CREATE TRIGGER validar_conta_da_meta
  BEFORE INSERT OR UPDATE ON public.metas
  FOR EACH ROW EXECUTE FUNCTION public.validar_conta_da_meta();

DROP TRIGGER IF EXISTS desvincular_transferencias_da_meta ON public.metas;
CREATE TRIGGER desvincular_transferencias_da_meta
  BEFORE DELETE ON public.metas
  FOR EACH ROW EXECUTE FUNCTION public.desvincular_transferencias_da_meta();

-- 4. Gatilhos dos aportes ---------------------------------------------------------------------------

-- Usuário e perfil vêm da meta quando faltam; aporte de meta de outro usuário (ou de outro perfil) é recusado
-- (a RLS esconde as metas de outra pessoa). A transferência vinculada é um aporte_objetivo do mesmo perfil.
CREATE OR REPLACE FUNCTION public.preencher_aporte()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_meta_user uuid;
  v_meta_dashboard uuid;
BEGIN
  IF TG_OP = 'INSERT' OR NEW.meta_id IS DISTINCT FROM OLD.meta_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.dashboard_id IS DISTINCT FROM OLD.dashboard_id THEN
    SELECT m.user_id, m.dashboard_id INTO v_meta_user, v_meta_dashboard FROM public.metas m WHERE m.id = NEW.meta_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Objetivo não encontrado.' USING ERRCODE = 'P0002';
    END IF;
    NEW.user_id := coalesce(NEW.user_id, v_meta_user);
    NEW.dashboard_id := coalesce(NEW.dashboard_id, v_meta_dashboard);
    IF NEW.user_id <> v_meta_user OR NEW.dashboard_id IS DISTINCT FROM v_meta_dashboard THEN
      RAISE EXCEPTION 'O aporte precisa ser do mesmo usuário e perfil do objetivo.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF NEW.transferencia_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.transferencia_id IS DISTINCT FROM OLD.transferencia_id)
     AND NOT EXISTS (SELECT 1 FROM public.transferencias t
                     WHERE t.id = NEW.transferencia_id AND t.tipo = 'aporte_objetivo'
                       AND t.user_id = NEW.user_id AND t.dashboard_id = NEW.dashboard_id) THEN
    RAISE EXCEPTION 'A transferência do aporte precisa ser um aporte a objetivo do mesmo perfil.' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

-- (a) metas.valor_atual = soma dos aportes da meta (e da meta antiga, se o aporte mudou de meta). Trava a meta
-- antes de somar, para aportes simultâneos não se perderem. SECURITY DEFINER: o banco mantém o valor mesmo
-- quando quem exclui o aporte está sem assinatura (excluir é permitido; alterar a meta, não).
CREATE OR REPLACE FUNCTION public.recalcular_valor_atual_meta()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_metas uuid[] := '{}';
  v_meta uuid;
  v_total numeric;
BEGIN
  IF TG_OP <> 'DELETE' THEN
    v_metas := v_metas || NEW.meta_id;
  END IF;
  IF TG_OP <> 'INSERT' AND NOT OLD.meta_id = ANY (v_metas) THEN
    v_metas := v_metas || OLD.meta_id;
  END IF;

  FOREACH v_meta IN ARRAY v_metas LOOP
    PERFORM 1 FROM public.metas WHERE id = v_meta FOR UPDATE;
    SELECT coalesce(sum(a.valor), 0) INTO v_total FROM public.metas_aportes a WHERE a.meta_id = v_meta;
    UPDATE public.metas SET valor_atual = v_total WHERE id = v_meta;
  END LOOP;
  RETURN NULL;
END;
$$;

-- (b) Excluir o aporte apaga a transferência vinculada. SECURITY INVOKER: a RLS só deixa apagar as próprias.
CREATE OR REPLACE FUNCTION public.apagar_transferencia_do_aporte()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.transferencia_id IS NOT NULL THEN
    DELETE FROM public.transferencias WHERE id = OLD.transferencia_id;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS preencher_aporte ON public.metas_aportes;
CREATE TRIGGER preencher_aporte
  BEFORE INSERT OR UPDATE ON public.metas_aportes
  FOR EACH ROW EXECUTE FUNCTION public.preencher_aporte();

-- Só valor e meta_id mudam a soma: desvincular a transferência (gatilho c) não recalcula.
DROP TRIGGER IF EXISTS recalcular_valor_atual_meta ON public.metas_aportes;
CREATE TRIGGER recalcular_valor_atual_meta
  AFTER INSERT OR DELETE OR UPDATE OF valor, meta_id ON public.metas_aportes
  FOR EACH ROW EXECUTE FUNCTION public.recalcular_valor_atual_meta();

DROP TRIGGER IF EXISTS apagar_transferencia_do_aporte ON public.metas_aportes;
CREATE TRIGGER apagar_transferencia_do_aporte
  AFTER DELETE ON public.metas_aportes
  FOR EACH ROW EXECUTE FUNCTION public.apagar_transferencia_do_aporte();

DROP TRIGGER IF EXISTS update_metas_aportes_updated_at ON public.metas_aportes;
CREATE TRIGGER update_metas_aportes_updated_at
  BEFORE UPDATE ON public.metas_aportes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_orcamentos_updated_at ON public.orcamentos;
CREATE TRIGGER update_orcamentos_updated_at
  BEFORE UPDATE ON public.orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 5. RLS e paywall -------------------------------------------------------------------------------

ALTER TABLE public.orcamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metas_aportes ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
  v_dono constant text := 'auth.uid() = user_id AND public.user_has_dashboard_access(auth.uid(), dashboard_id)';
BEGIN
  FOREACH t IN ARRAY ARRAY['orcamentos', 'metas_aportes'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono vê', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s)', 'Dono vê', t, v_dono);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono cria', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)', 'Dono cria', t, v_dono);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono altera', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
                   'Dono altera', t, v_dono, v_dono);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono apaga', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (%s)', 'Dono apaga', t, v_dono);

    -- Paywall: iguais às de contas_financeiras (20261217120100_contas_e_lancamentos.sql).
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Assinatura ativa para inserir', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated
         WITH CHECK ((SELECT public.minha_assinatura_ativa()))',
      'Assinatura ativa para inserir', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Assinatura ativa para alterar', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated
         USING ((SELECT public.minha_assinatura_ativa()))
         WITH CHECK ((SELECT public.minha_assinatura_ativa()))',
      'Assinatura ativa para alterar', t);

    -- Os privilégios padrão do schema dão tudo (até TRUNCATE) a anon e authenticated.
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END;
$$;

-- 6. RPC registrar_aporte ----------------------------------------------------------------------------

-- Aporte (valor positivo) ou resgate (negativo) num objetivo. SECURITY INVOKER: a RLS garante dono e
-- assinatura; recusa antes, com insufficient_privilege, quem não tem assinatura ativa. Regra de negócio →
-- P0001; registro inexistente ou de outro dono → P0002. Com conta no objetivo e conta de origem, cria a
-- transferência aporte_objetivo (aporte: origem → objetivo; resgate: objetivo → origem) e a vincula ao aporte;
-- sem uma das duas, grava só o aporte. Devolve o id do aporte.
CREATE OR REPLACE FUNCTION public.registrar_aporte(
  p_meta_id uuid,
  p_valor numeric,
  p_data date,
  p_conta_origem_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_meta public.metas;
  v_origem public.contas_financeiras;
  v_valor numeric;
  v_guardado numeric;
  v_transferencia uuid;
  v_aporte uuid;
BEGIN
  IF NOT public.minha_assinatura_ativa() THEN
    RAISE EXCEPTION 'Sua assinatura não está ativa. Assine um plano para continuar registrando.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Centavos, como paraCentavos (_shared/dinheiro.ts).
  v_valor := round(p_valor, 2);
  IF v_valor IS NULL OR v_valor = 0 THEN
    RAISE EXCEPTION 'Informe um valor diferente de zero.' USING ERRCODE = 'P0001';
  END IF;
  IF abs(v_valor) >= 100000000 THEN
    RAISE EXCEPTION 'O valor deve ser menor que R$ 100.000.000,00.' USING ERRCODE = 'P0001';
  END IF;
  IF p_data IS NULL THEN
    RAISE EXCEPTION 'Informe a data do aporte.' USING ERRCODE = 'P0001';
  END IF;

  -- A RLS só mostra (e só trava) objetivos do próprio usuário. A trava serializa os aportes do objetivo.
  SELECT * INTO v_meta FROM public.metas WHERE id = p_meta_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Objetivo não encontrado.' USING ERRCODE = 'P0002';
  END IF;

  -- O guardado é a soma dos aportes (a mesma que vira valor_atual).
  IF v_valor < 0 THEN
    SELECT coalesce(sum(a.valor), 0) INTO v_guardado FROM public.metas_aportes a WHERE a.meta_id = v_meta.id;
    IF -v_valor > v_guardado THEN
      RAISE EXCEPTION 'O resgate passa do valor guardado no objetivo.' USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF v_meta.conta_id IS NOT NULL AND p_conta_origem_id IS NOT NULL THEN
    -- A conta pode ter sido arquivada depois de escolhida no objetivo.
    IF EXISTS (SELECT 1 FROM public.contas_financeiras c WHERE c.id = v_meta.conta_id AND c.arquivada) THEN
      RAISE EXCEPTION 'A conta do objetivo está arquivada. Escolha outra conta no objetivo.' USING ERRCODE = 'P0001';
    END IF;
    SELECT * INTO v_origem FROM public.contas_financeiras WHERE id = p_conta_origem_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Conta de origem não encontrada.' USING ERRCODE = 'P0002';
    END IF;
    IF v_origem.dashboard_id IS DISTINCT FROM v_meta.dashboard_id THEN
      RAISE EXCEPTION 'A conta de origem precisa ser do mesmo perfil do objetivo.' USING ERRCODE = 'P0001';
    END IF;
    IF v_origem.tipo = 'cartao_credito' THEN
      RAISE EXCEPTION 'A conta de origem não pode ser um cartão de crédito. Escolha uma conta.' USING ERRCODE = 'P0001';
    END IF;
    IF v_origem.arquivada THEN
      RAISE EXCEPTION 'A conta de origem está arquivada. Escolha outra conta.' USING ERRCODE = 'P0001';
    END IF;
    IF v_origem.id = v_meta.conta_id THEN
      RAISE EXCEPTION 'A conta de origem precisa ser diferente da conta do objetivo.' USING ERRCODE = 'P0001';
    END IF;

    INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data, descricao, tipo)
    VALUES (v_meta.user_id, v_meta.dashboard_id,
            CASE WHEN v_valor > 0 THEN v_origem.id ELSE v_meta.conta_id END,
            CASE WHEN v_valor > 0 THEN v_meta.conta_id ELSE v_origem.id END,
            abs(v_valor), p_data,
            CASE WHEN v_valor > 0 THEN 'Aporte: ' ELSE 'Resgate: ' END || v_meta.titulo,
            'aporte_objetivo')
    RETURNING id INTO v_transferencia;
  END IF;

  INSERT INTO public.metas_aportes (user_id, dashboard_id, meta_id, valor, data, transferencia_id)
  VALUES (v_meta.user_id, v_meta.dashboard_id, v_meta.id, v_valor, p_data, v_transferencia)
  RETURNING id INTO v_aporte;
  RETURN v_aporte;
END;
$$;

COMMENT ON FUNCTION public.registrar_aporte(uuid, numeric, date, uuid) IS
  'Aporte (+) ou resgate (−) num objetivo, com transferência aporte_objetivo quando há conta no objetivo e origem. Devolve o id do aporte.';

REVOKE EXECUTE ON FUNCTION public.registrar_aporte(uuid, numeric, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_aporte(uuid, numeric, date, uuid) TO authenticated, service_role;

-- 7. Backfill dos aportes ----------------------------------------------------------------------------

-- Idempotente: cada meta com valor_atual > 0 e sem aportes ganha um aporte de mesmo valor (em centavos), com a
-- data do dia da criação em São Paulo (no máximo hoje). Metas sem perfil existente ficam de fora
-- (metas.dashboard_id não tem FK) e mantêm o valor. Devolve quantos aportes criou.
CREATE OR REPLACE FUNCTION public._backfill_aportes_metas()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_criados integer;
BEGIN
  INSERT INTO public.metas_aportes (user_id, dashboard_id, meta_id, valor, data)
  SELECT m.user_id, m.dashboard_id, m.id, round(m.valor_atual, 2),
         least((m.created_at AT TIME ZONE 'America/Sao_Paulo')::date, public.hoje_brasil())
  FROM public.metas m
  JOIN public.user_dashboards d ON d.id = m.dashboard_id
  WHERE round(m.valor_atual, 2) BETWEEN 0.01 AND 99999999.99
    AND NOT EXISTS (SELECT 1 FROM public.metas_aportes a WHERE a.meta_id = m.id);
  GET DIAGNOSTICS v_criados = ROW_COUNT;
  RETURN v_criados;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._backfill_aportes_metas() FROM PUBLIC, anon, authenticated;

SELECT public._backfill_aportes_metas();
