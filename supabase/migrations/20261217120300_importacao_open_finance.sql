-- =============================================================================
-- Importação de extrato e base de Open Finance (reestruturação, fase 1 — spec §9.2, §10.1 e §10.3)
-- =============================================================================
-- 1. public.conexoes_bancarias: consentimentos de um agregador de Open Finance (provedor + id do item).
--    Fica vazia até o agregador ser contratado e só o backend (service_role) a grava: o par provedor + item é
--    único no banco todo, e um usuário que gravasse o item de outra pessoa o tomaria para si. contas_financeiras
--    ganha conexao_id (a conta sincronizada).
-- 2. public.transacoes_externas: área de revisão comum a todas as origens (ofx, csv e, no futuro, o
--    agregador). Valor com sinal (+ entrada, − saída). Único por (conta_id, provedor, id_externo): o mesmo
--    extrato enviado de novo não duplica (insert com ON CONFLICT DO NOTHING). Dono e perfil vêm da conta
--    quando não informados.
-- 3. RLS do dono com posse do perfil (como em 20261217120100_contas_e_lancamentos.sql). transacoes_externas: o
--    dono lê, grava, altera e apaga, com as policies restritivas do paywall. conexoes_bancarias: o dono só lê e
--    apaga (desconecta); criar e alterar é do service_role.
-- 4. public.confirmar_importacao(p_itens jsonb): transforma as transações pendentes escolhidas em receitas
--    (valor > 0) ou despesas (valor < 0) pagas, na conta da transação, com origem importacao (ofx/csv) ou
--    open_finance, e as marca como importadas. Já importadas (status ou lancamento_id), ignoradas ou de outro
--    dono são puladas.
--    SECURITY INVOKER: a RLS garante dono e assinatura; recusa antes, com insufficient_privilege, quem não
--    tem assinatura ativa. Devolve quantos lançamentos criou.
--
-- Idempotente. Não apaga nem altera dados existentes.
--
-- REVERSÃO (apaga as conexões e as transações externas; os lançamentos já importados ficam):
--   DROP FUNCTION IF EXISTS public.confirmar_importacao(jsonb);
--   DROP TRIGGER IF EXISTS validar_conexao_do_perfil ON public.contas_financeiras;
--   ALTER TABLE public.contas_financeiras DROP COLUMN IF EXISTS conexao_id;  -- leva o índice e a FK
--   DROP TABLE IF EXISTS public.transacoes_externas;  -- leva gatilhos e policies
--   DROP TABLE IF EXISTS public.conexoes_bancarias;   -- leva gatilhos e policies
--   DROP FUNCTION IF EXISTS public.preencher_transacao_externa();
--   DROP FUNCTION IF EXISTS public.validar_conexao_do_perfil();
-- =============================================================================

-- 1. Conexões bancárias (Open Finance) -----------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.conexoes_bancarias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  dashboard_id uuid NOT NULL REFERENCES public.user_dashboards (id) ON DELETE CASCADE,
  provedor text NOT NULL,
  item_id_externo text NOT NULL,
  instituicao text,
  status text NOT NULL DEFAULT 'ativa' CONSTRAINT conexoes_bancarias_status_check
    CHECK (status IN ('ativa', 'expirada', 'erro', 'revogada')),
  ultimo_sync timestamptz,
  consentimento_expira_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conexoes_bancarias_provedor_item_key UNIQUE (provedor, item_id_externo)
);

COMMENT ON TABLE public.conexoes_bancarias IS
  'Conexões com um agregador de Open Finance (provedor + id do item), gravadas só pelo backend. Vazia até o agregador ser contratado.';

CREATE INDEX IF NOT EXISTS idx_conexoes_bancarias_dashboard ON public.conexoes_bancarias (dashboard_id);
CREATE INDEX IF NOT EXISTS idx_conexoes_bancarias_user ON public.conexoes_bancarias (user_id);

ALTER TABLE public.contas_financeiras
  ADD COLUMN IF NOT EXISTS conexao_id uuid REFERENCES public.conexoes_bancarias (id) ON DELETE SET NULL;

COMMENT ON COLUMN public.contas_financeiras.conexao_id IS 'Conexão de Open Finance que sincroniza esta conta.';

CREATE INDEX IF NOT EXISTS idx_contas_financeiras_conexao
  ON public.contas_financeiras (conexao_id) WHERE conexao_id IS NOT NULL;

-- 2. Transações externas -------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.transacoes_externas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  dashboard_id uuid NOT NULL REFERENCES public.user_dashboards (id) ON DELETE CASCADE,
  conta_id uuid NOT NULL REFERENCES public.contas_financeiras (id) ON DELETE CASCADE,
  provedor text NOT NULL,
  id_externo text NOT NULL CONSTRAINT transacoes_externas_id_externo_check CHECK (char_length(btrim(id_externo)) >= 1),
  data date NOT NULL,
  descricao text NOT NULL,
  valor numeric(14,2) NOT NULL CONSTRAINT transacoes_externas_valor_check CHECK (valor <> 0),
  status text NOT NULL DEFAULT 'pendente' CONSTRAINT transacoes_externas_status_check
    CHECK (status IN ('pendente', 'importada', 'ignorada')),
  categoria_sugerida text,
  lancamento_tipo text CONSTRAINT transacoes_externas_lancamento_tipo_check
    CHECK (lancamento_tipo IN ('receita', 'despesa')),
  lancamento_id bigint,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transacoes_externas_conta_provedor_id_externo_key UNIQUE (conta_id, provedor, id_externo)
);

COMMENT ON TABLE public.transacoes_externas IS
  'Transações lidas de extrato (ofx, csv) ou do Open Finance, em revisão até virarem lançamento (confirmar_importacao).';
COMMENT ON COLUMN public.transacoes_externas.valor IS 'Com sinal: positivo vira receita, negativo vira despesa.';
COMMENT ON COLUMN public.transacoes_externas.lancamento_id IS
  'Id da receita ou despesa criada (conforme lancamento_tipo) quando a transação é importada.';

-- O índice único (conta_id, ...) já atende a busca por conta.
CREATE INDEX IF NOT EXISTS idx_transacoes_externas_dashboard_status ON public.transacoes_externas (dashboard_id, status);
CREATE INDEX IF NOT EXISTS idx_transacoes_externas_user ON public.transacoes_externas (user_id);

-- 3. Gatilhos --------------------------------------------------------------------------------------

-- Conexão pertence a um perfil do próprio dono e não muda de perfil; a conexão de uma conta é do mesmo
-- perfil e do mesmo dono da conta.
CREATE OR REPLACE FUNCTION public.validar_conexao_do_perfil()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'conexoes_bancarias' THEN
    IF TG_OP = 'UPDATE' AND (NEW.dashboard_id IS DISTINCT FROM OLD.dashboard_id OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
      RAISE EXCEPTION 'Uma conexão bancária não pode mudar de perfil.'
        USING ERRCODE = 'P0001', HINT = 'CONEXAO_DE_OUTRO_PERFIL';
    END IF;
    IF TG_OP = 'INSERT'
       AND NOT EXISTS (SELECT 1 FROM public.user_dashboards d WHERE d.id = NEW.dashboard_id AND d.user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Perfil não encontrado para esta conexão bancária.'
        USING ERRCODE = 'P0001', HINT = 'CONEXAO_DE_OUTRO_PERFIL';
    END IF;
  ELSIF NEW.conexao_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM public.conexoes_bancarias c
          WHERE c.id = NEW.conexao_id AND c.dashboard_id = NEW.dashboard_id AND c.user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'A conexão bancária precisa ser do mesmo perfil da conta.'
      USING ERRCODE = 'P0001', HINT = 'CONEXAO_DE_OUTRO_PERFIL';
  END IF;
  RETURN NEW;
END;
$$;

-- Dono e perfil vêm da conta (o gatilho só preenche): nulos na criação são os da conta; trocar só a conta
-- leva dono e perfil junto. Só a conta de outro perfil ou de outro dono é recusada (a RLS esconde as contas
-- dos outros, então para o usuário a conta alheia é uma conta que não existe).
CREATE OR REPLACE FUNCTION public.preencher_transacao_externa()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_conta public.contas_financeiras;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.conta_id IS NOT DISTINCT FROM OLD.conta_id
     AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id
     AND NEW.dashboard_id IS NOT DISTINCT FROM OLD.dashboard_id THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_conta FROM public.contas_financeiras WHERE id = NEW.conta_id;
  IF v_conta.id IS NOT NULL THEN
    IF TG_OP = 'UPDATE' AND NEW.conta_id IS DISTINCT FROM OLD.conta_id
       AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id AND NEW.dashboard_id IS NOT DISTINCT FROM OLD.dashboard_id THEN
      NEW.user_id := v_conta.user_id;
      NEW.dashboard_id := v_conta.dashboard_id;
    ELSE
      NEW.user_id := coalesce(NEW.user_id, v_conta.user_id);
      NEW.dashboard_id := coalesce(NEW.dashboard_id, v_conta.dashboard_id);
    END IF;
  END IF;

  IF v_conta.id IS NULL OR v_conta.user_id IS DISTINCT FROM NEW.user_id OR v_conta.dashboard_id IS DISTINCT FROM NEW.dashboard_id THEN
    RAISE EXCEPTION 'A conta da transação não pertence a este perfil.'
      USING ERRCODE = 'P0001', HINT = 'CONTA_DE_OUTRO_PERFIL';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validar_conexao_do_perfil ON public.conexoes_bancarias;
CREATE TRIGGER validar_conexao_do_perfil
  BEFORE INSERT OR UPDATE ON public.conexoes_bancarias
  FOR EACH ROW EXECUTE FUNCTION public.validar_conexao_do_perfil();

DROP TRIGGER IF EXISTS validar_conexao_do_perfil ON public.contas_financeiras;
CREATE TRIGGER validar_conexao_do_perfil
  BEFORE INSERT OR UPDATE OF conexao_id ON public.contas_financeiras
  FOR EACH ROW EXECUTE FUNCTION public.validar_conexao_do_perfil();

DROP TRIGGER IF EXISTS preencher_transacao_externa ON public.transacoes_externas;
CREATE TRIGGER preencher_transacao_externa
  BEFORE INSERT OR UPDATE ON public.transacoes_externas
  FOR EACH ROW EXECUTE FUNCTION public.preencher_transacao_externa();

DROP TRIGGER IF EXISTS update_conexoes_bancarias_updated_at ON public.conexoes_bancarias;
CREATE TRIGGER update_conexoes_bancarias_updated_at
  BEFORE UPDATE ON public.conexoes_bancarias
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_transacoes_externas_updated_at ON public.transacoes_externas;
CREATE TRIGGER update_transacoes_externas_updated_at
  BEFORE UPDATE ON public.transacoes_externas
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. RLS, paywall e privilégios -------------------------------------------------------------------

-- Leitura e exclusão do dono nas duas tabelas (iguais às de contas_financeiras e transferencias). Escrita do dono
-- só em transacoes_externas (extrato enviado e revisão), com o paywall de receitas
-- (20260927120100_assinatura_ativa_e_paywall.sql). Em conexoes_bancarias authenticated não tem INSERT nem UPDATE,
-- então as policies de escrita e do paywall não se aplicam (removidas se uma versão anterior desta migração as
-- criou num banco local).
ALTER TABLE public.conexoes_bancarias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transacoes_externas ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
  v_dono constant text := 'auth.uid() = user_id AND public.user_has_dashboard_access(auth.uid(), dashboard_id)';
BEGIN
  FOREACH t IN ARRAY ARRAY['conexoes_bancarias', 'transacoes_externas'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono vê', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s)', 'Dono vê', t, v_dono);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono apaga', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (%s)', 'Dono apaga', t, v_dono);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono cria', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono altera', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Assinatura ativa para inserir', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Assinatura ativa para alterar', t);
    -- Os privilégios padrão do schema dão tudo (até TRUNCATE) a anon e authenticated.
    EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;

  EXECUTE format('CREATE POLICY %I ON public.transacoes_externas FOR INSERT TO authenticated WITH CHECK (%s)',
                 'Dono cria', v_dono);
  EXECUTE format('CREATE POLICY %I ON public.transacoes_externas FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
                 'Dono altera', v_dono, v_dono);
  CREATE POLICY "Assinatura ativa para inserir" ON public.transacoes_externas AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK ((SELECT public.minha_assinatura_ativa()));
  CREATE POLICY "Assinatura ativa para alterar" ON public.transacoes_externas AS RESTRICTIVE FOR UPDATE TO authenticated
    USING ((SELECT public.minha_assinatura_ativa()))
    WITH CHECK ((SELECT public.minha_assinatura_ativa()));
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.transacoes_externas TO authenticated;

  -- Conexões: o usuário vê e desconecta (apaga); o backend (agregador) cria e atualiza.
  GRANT SELECT, DELETE ON public.conexoes_bancarias TO authenticated;
END;
$$;

-- 5. Confirmar importação ------------------------------------------------------------------------------

-- p_itens = [{id, categoria, categoria_personalizada?, descricao?}, ...]. Cada transação pendente do chamador
-- vira uma receita (valor > 0) ou despesa (abs(valor)) paga, na data e na conta da transação, com
-- forma_pagamento 'transferencia', origem importacao (ofx/csv) ou open_finance e o id externo; a transação
-- fica importada com o tipo e o id do lançamento. A trava (FOR UPDATE), o status pendente e o lancamento_id
-- vazio garantem que nem chamadas simultâneas, nem o mesmo id repetido na lista, nem uma transação que o dono
-- voltou para pendente criem dois lançamentos. Erro em um item desfaz tudo.
CREATE OR REPLACE FUNCTION public.confirmar_importacao(p_itens jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_transacao public.transacoes_externas;
  v_categoria text;
  v_categoria_personalizada text;
  v_descricao text;
  v_origem text;
  v_tipo text;
  v_lancamento bigint;
  v_criados integer := 0;
BEGIN
  IF NOT public.minha_assinatura_ativa() THEN
    RAISE EXCEPTION 'Sua assinatura não está ativa. Assine um plano para continuar registrando.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' THEN
    RAISE EXCEPTION 'Envie a lista de transações a importar.' USING ERRCODE = 'check_violation';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_itens) LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR jsonb_typeof(v_item -> 'id') IS DISTINCT FROM 'string'
       OR v_item ->> 'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      RAISE EXCEPTION 'Transação inválida na lista de importação.' USING ERRCODE = 'check_violation';
    END IF;

    -- A RLS só mostra (e só trava) transações do próprio usuário. Já importada (pelo status ou pelo
    -- lancamento_id, que fica mesmo se o dono voltar o status para pendente), ignorada ou alheia: pula.
    SELECT * INTO v_transacao FROM public.transacoes_externas
    WHERE id = (v_item ->> 'id')::uuid AND status = 'pendente' AND lancamento_id IS NULL
    FOR UPDATE;
    CONTINUE WHEN NOT FOUND;

    v_categoria := nullif(btrim(v_item ->> 'categoria'), '');
    IF v_categoria IS NULL THEN
      RAISE EXCEPTION 'Informe a categoria de cada transação a importar.' USING ERRCODE = 'check_violation';
    END IF;
    v_categoria_personalizada := nullif(btrim(v_item ->> 'categoria_personalizada'), '');
    v_descricao := coalesce(nullif(btrim(v_item ->> 'descricao'), ''), v_transacao.descricao);
    v_origem := CASE WHEN v_transacao.provedor IN ('ofx', 'csv') THEN 'importacao' ELSE 'open_finance' END;

    IF v_transacao.valor > 0 THEN
      v_tipo := 'receita';
      INSERT INTO public.receitas (
        user_id, dashboard_id, conta_id, data, descricao, categoria, categoria_personalizada, valor,
        forma_pagamento, status, origem, id_externo
      ) VALUES (
        v_transacao.user_id, v_transacao.dashboard_id, v_transacao.conta_id, v_transacao.data, v_descricao,
        v_categoria, v_categoria_personalizada, v_transacao.valor, 'transferencia', 'paga', v_origem,
        v_transacao.id_externo
      ) RETURNING id INTO v_lancamento;
    ELSE
      v_tipo := 'despesa';
      INSERT INTO public.despesas (
        user_id, dashboard_id, conta_id, data, descricao, categoria, categoria_personalizada, valor,
        forma_pagamento, status, origem, id_externo
      ) VALUES (
        v_transacao.user_id, v_transacao.dashboard_id, v_transacao.conta_id, v_transacao.data, v_descricao,
        v_categoria, v_categoria_personalizada, abs(v_transacao.valor), 'transferencia', 'paga', v_origem,
        v_transacao.id_externo
      ) RETURNING id INTO v_lancamento;
    END IF;

    UPDATE public.transacoes_externas
    SET status = 'importada', lancamento_tipo = v_tipo, lancamento_id = v_lancamento
    WHERE id = v_transacao.id;
    v_criados := v_criados + 1;
  END LOOP;

  RETURN v_criados;
END;
$$;

COMMENT ON FUNCTION public.confirmar_importacao(jsonb) IS
  'Importa as transações externas pendentes escolhidas como receitas/despesas pagas na conta. Devolve quantos lançamentos criou.';

REVOKE EXECUTE ON FUNCTION public.confirmar_importacao(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirmar_importacao(jsonb) TO authenticated;
