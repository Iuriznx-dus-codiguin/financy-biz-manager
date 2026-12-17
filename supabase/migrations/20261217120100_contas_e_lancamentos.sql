-- =============================================================================
-- Contas, transferências e colunas novas dos lançamentos (reestruturação, fase 1 — spec §5 e §10)
-- =============================================================================
-- 1. public.contas_financeiras: onde o dinheiro está (corrente, poupança, dinheiro, investimento,
--    cartão de crédito). Todo perfil tem uma conta principal, criada por gatilho ao criar o perfil
--    (backfill para os perfis existentes, com o saldo do onboarding no perfil padrão). A principal
--    não pode ser apagada, desmarcada nem arquivada enquanto o perfil existe; apagar o perfil (ou o
--    usuário) leva as contas.
-- 2. public.transferencias: movimento entre contas do mesmo perfil (inclui pagamento de fatura e
--    aporte a objetivo). Não é receita nem despesa.
-- 3. receitas e despesas ganham colunas opcionais (conta, data de pagamento, competência, origem,
--    parcelamento, id externo, status das próximas ocorrências), preenchidas por gatilho: um insert
--    sem elas (n8n, functions, telas atuais) continua funcionando e recebe os valores.
-- 4. RLS do dono com posse do perfil + policies restritivas do paywall nas duas tabelas novas.
--
-- Idempotente. Não apaga nem altera dados existentes (só cria as contas principais que faltam).
--
-- REVERSÃO (apaga as contas, as transferências e os valores das colunas novas):
--   DROP TRIGGER IF EXISTS preencher_lancamento ON public.receitas;
--   DROP TRIGGER IF EXISTS preencher_lancamento ON public.despesas;
--   DROP FUNCTION IF EXISTS public.preencher_lancamento();
--   DROP TRIGGER IF EXISTS criar_conta_principal ON public.user_dashboards;
--   DROP FUNCTION IF EXISTS public.criar_conta_principal();
--   DROP FUNCTION IF EXISTS public._criar_contas_principais_faltantes();
--   -- para cada tabela em (receitas, despesas):
--   ALTER TABLE public.<tabela> DROP CONSTRAINT IF EXISTS <tabela>_parcelas_check;
--   DROP INDEX IF EXISTS public.idx_<tabela>_conta, public.idx_<tabela>_dashboard_competencia,
--     public.idx_<tabela>_grupo_parcelamento;
--   ALTER TABLE public.<tabela> DROP COLUMN IF EXISTS conta_id, DROP COLUMN IF EXISTS data_pagamento,
--     DROP COLUMN IF EXISTS competencia, DROP COLUMN IF EXISTS origem, DROP COLUMN IF EXISTS parcela_numero,
--     DROP COLUMN IF EXISTS parcela_total, DROP COLUMN IF EXISTS grupo_parcelamento,
--     DROP COLUMN IF EXISTS id_externo, DROP COLUMN IF EXISTS status_recorrencia;
--   DROP TABLE IF EXISTS public.transferencias;      -- leva gatilhos e policies
--   DROP TABLE IF EXISTS public.contas_financeiras;  -- leva gatilhos e policies
--   DROP FUNCTION IF EXISTS public.validar_conta_do_perfil();
--   DROP FUNCTION IF EXISTS public.proteger_conta_principal();
-- =============================================================================

-- 1. Contas ------------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.contas_financeiras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  dashboard_id uuid NOT NULL REFERENCES public.user_dashboards (id) ON DELETE CASCADE,
  nome text NOT NULL CONSTRAINT contas_financeiras_nome_check
    CHECK (char_length(nome) <= 60 AND char_length(btrim(nome)) >= 1),
  tipo text NOT NULL CONSTRAINT contas_financeiras_tipo_check
    CHECK (tipo IN ('corrente', 'poupanca', 'dinheiro', 'investimento', 'cartao_credito')),
  saldo_inicial numeric(14,2) NOT NULL DEFAULT 0,
  data_saldo_inicial date,
  principal boolean NOT NULL DEFAULT false,
  arquivada boolean NOT NULL DEFAULT false,
  cor text,
  icone text,
  limite numeric(14,2) CONSTRAINT contas_financeiras_limite_check CHECK (limite >= 0),
  dia_fechamento smallint CONSTRAINT contas_financeiras_dia_fechamento_check CHECK (dia_fechamento BETWEEN 1 AND 31),
  dia_vencimento smallint CONSTRAINT contas_financeiras_dia_vencimento_check CHECK (dia_vencimento BETWEEN 1 AND 31),
  conta_pagamento_id uuid REFERENCES public.contas_financeiras (id) ON DELETE SET NULL,
  provedor text,
  id_externo text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contas_financeiras_cartao_check
    CHECK (tipo <> 'cartao_credito' OR (dia_fechamento IS NOT NULL AND dia_vencimento IS NOT NULL)),
  CONSTRAINT contas_financeiras_principal_nao_cartao_check
    CHECK (NOT principal OR tipo <> 'cartao_credito')
);

COMMENT ON TABLE public.contas_financeiras IS
  'Contas do perfil (corrente, poupança, dinheiro, investimento, cartão). Uma principal por perfil, criada por gatilho.';
COMMENT ON COLUMN public.contas_financeiras.data_saldo_inicial IS
  'Dia a partir do qual os lançamentos somam ao saldo_inicial (nulo = desde sempre).';
COMMENT ON COLUMN public.contas_financeiras.conta_pagamento_id IS 'Cartão: conta usada para pagar a fatura.';

CREATE UNIQUE INDEX IF NOT EXISTS contas_financeiras_uma_principal_por_perfil
  ON public.contas_financeiras (dashboard_id) WHERE principal;
CREATE INDEX IF NOT EXISTS idx_contas_financeiras_dashboard ON public.contas_financeiras (dashboard_id);
CREATE INDEX IF NOT EXISTS idx_contas_financeiras_user ON public.contas_financeiras (user_id);
CREATE INDEX IF NOT EXISTS idx_contas_financeiras_conta_pagamento
  ON public.contas_financeiras (conta_pagamento_id) WHERE conta_pagamento_id IS NOT NULL;

-- 2. Transferências ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.transferencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  dashboard_id uuid NOT NULL REFERENCES public.user_dashboards (id) ON DELETE CASCADE,
  conta_origem_id uuid NOT NULL REFERENCES public.contas_financeiras (id) ON DELETE CASCADE,
  conta_destino_id uuid NOT NULL REFERENCES public.contas_financeiras (id) ON DELETE CASCADE,
  valor numeric(14,2) NOT NULL CONSTRAINT transferencias_valor_check CHECK (valor > 0),
  data date NOT NULL,
  descricao text,
  tipo text NOT NULL DEFAULT 'transferencia' CONSTRAINT transferencias_tipo_check
    CHECK (tipo IN ('transferencia', 'pagamento_fatura', 'aporte_objetivo')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT transferencias_contas_diferentes_check CHECK (conta_origem_id <> conta_destino_id)
);

COMMENT ON TABLE public.transferencias IS
  'Movimento entre contas do mesmo perfil (inclui pagamento de fatura e aporte a objetivo). Não é receita nem despesa.';

CREATE INDEX IF NOT EXISTS idx_transferencias_dashboard_data ON public.transferencias (dashboard_id, data);
CREATE INDEX IF NOT EXISTS idx_transferencias_conta_origem ON public.transferencias (conta_origem_id);
CREATE INDEX IF NOT EXISTS idx_transferencias_conta_destino ON public.transferencias (conta_destino_id);
CREATE INDEX IF NOT EXISTS idx_transferencias_user ON public.transferencias (user_id);

-- 3. Gatilhos das contas e transferências ---------------------------------------------------------

-- A principal não pode ser apagada, desmarcada nem arquivada enquanto o perfil existe. Quando o
-- perfil (ou o usuário) já foi apagado, é o apagamento em cascata, que segue.
-- SECURITY DEFINER para consultar auth.users.
CREATE OR REPLACE FUNCTION public.proteger_conta_principal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.principal
       AND EXISTS (SELECT 1 FROM public.user_dashboards d WHERE d.id = OLD.dashboard_id)
       AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = OLD.user_id) THEN
      RAISE EXCEPTION 'A conta principal do perfil não pode ser excluída.'
        USING ERRCODE = 'P0001', HINT = 'CONTA_PRINCIPAL';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.principal AND NOT NEW.principal THEN
    RAISE EXCEPTION 'A conta principal do perfil não pode deixar de ser a principal.'
      USING ERRCODE = 'P0001', HINT = 'CONTA_PRINCIPAL';
  END IF;
  IF NEW.principal AND NEW.arquivada THEN
    RAISE EXCEPTION 'A conta principal do perfil não pode ser arquivada.'
      USING ERRCODE = 'P0001', HINT = 'CONTA_PRINCIPAL';
  END IF;
  RETURN NEW;
END;
$$;

-- Conta pertence a um perfil do próprio dono e não muda de perfil; conta de pagamento do cartão e
-- contas da transferência são do mesmo perfil e do mesmo dono.
CREATE OR REPLACE FUNCTION public.validar_conta_do_perfil()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'contas_financeiras' THEN
    IF TG_OP = 'UPDATE' AND (NEW.dashboard_id IS DISTINCT FROM OLD.dashboard_id OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
      RAISE EXCEPTION 'Uma conta não pode mudar de perfil.'
        USING ERRCODE = 'P0001', HINT = 'CONTA_DE_OUTRO_PERFIL';
    END IF;
    IF TG_OP = 'INSERT'
       AND NOT EXISTS (SELECT 1 FROM public.user_dashboards d WHERE d.id = NEW.dashboard_id AND d.user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'Perfil não encontrado para esta conta.'
        USING ERRCODE = 'P0001', HINT = 'CONTA_DE_OUTRO_PERFIL';
    END IF;
    IF NEW.conta_pagamento_id IS NOT NULL AND NOT EXISTS (
         SELECT 1 FROM public.contas_financeiras c
         WHERE c.id = NEW.conta_pagamento_id AND c.dashboard_id = NEW.dashboard_id AND c.user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'A conta de pagamento precisa ser do mesmo perfil.'
        USING ERRCODE = 'P0001', HINT = 'CONTA_DE_OUTRO_PERFIL';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.contas_financeiras c
                   WHERE c.id = NEW.conta_origem_id AND c.dashboard_id = NEW.dashboard_id AND c.user_id = NEW.user_id)
       OR NOT EXISTS (SELECT 1 FROM public.contas_financeiras c
                      WHERE c.id = NEW.conta_destino_id AND c.dashboard_id = NEW.dashboard_id AND c.user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'As contas da transferência precisam ser do mesmo perfil.'
        USING ERRCODE = 'P0001', HINT = 'CONTA_DE_OUTRO_PERFIL';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS proteger_conta_principal ON public.contas_financeiras;
CREATE TRIGGER proteger_conta_principal
  BEFORE UPDATE OR DELETE ON public.contas_financeiras
  FOR EACH ROW EXECUTE FUNCTION public.proteger_conta_principal();

DROP TRIGGER IF EXISTS validar_conta_do_perfil ON public.contas_financeiras;
CREATE TRIGGER validar_conta_do_perfil
  BEFORE INSERT OR UPDATE ON public.contas_financeiras
  FOR EACH ROW EXECUTE FUNCTION public.validar_conta_do_perfil();

DROP TRIGGER IF EXISTS validar_conta_do_perfil ON public.transferencias;
CREATE TRIGGER validar_conta_do_perfil
  BEFORE INSERT OR UPDATE ON public.transferencias
  FOR EACH ROW EXECUTE FUNCTION public.validar_conta_do_perfil();

DROP TRIGGER IF EXISTS update_contas_financeiras_updated_at ON public.contas_financeiras;
CREATE TRIGGER update_contas_financeiras_updated_at
  BEFORE UPDATE ON public.contas_financeiras
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP TRIGGER IF EXISTS update_transferencias_updated_at ON public.transferencias;
CREATE TRIGGER update_transferencias_updated_at
  BEFORE UPDATE ON public.transferencias
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 4. RLS e paywall -------------------------------------------------------------------------------

ALTER TABLE public.contas_financeiras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transferencias ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
  v_dono constant text := 'auth.uid() = user_id AND public.user_has_dashboard_access(auth.uid(), dashboard_id)';
BEGIN
  FOREACH t IN ARRAY ARRAY['contas_financeiras', 'transferencias'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono vê', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (%s)', 'Dono vê', t, v_dono);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono cria', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (%s)', 'Dono cria', t, v_dono);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono altera', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
                   'Dono altera', t, v_dono, v_dono);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Dono apaga', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (%s)', 'Dono apaga', t, v_dono);

    -- Paywall: iguais às de receitas (20260927120100_assinatura_ativa_e_paywall.sql).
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

-- 5. Colunas novas dos lançamentos ----------------------------------------------------------------

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['receitas', 'despesas'] LOOP
    EXECUTE format(
      'ALTER TABLE public.%1$I
         ADD COLUMN IF NOT EXISTS conta_id uuid REFERENCES public.contas_financeiras (id) ON DELETE SET NULL,
         ADD COLUMN IF NOT EXISTS data_pagamento date,
         ADD COLUMN IF NOT EXISTS competencia date
           CONSTRAINT %2$I CHECK (extract(day FROM competencia) = 1),
         ADD COLUMN IF NOT EXISTS origem text
           CONSTRAINT %3$I CHECK (origem IN (''app'', ''whatsapp'', ''assistente'', ''importacao'', ''recorrencia'', ''open_finance'')),
         ADD COLUMN IF NOT EXISTS parcela_numero smallint,
         ADD COLUMN IF NOT EXISTS parcela_total smallint,
         ADD COLUMN IF NOT EXISTS grupo_parcelamento uuid,
         ADD COLUMN IF NOT EXISTS id_externo text,
         ADD COLUMN IF NOT EXISTS status_recorrencia text
           CONSTRAINT %4$I CHECK (status_recorrencia IN (''pendente'', ''paga''))',
      t, t || '_competencia_check', t || '_origem_check', t || '_status_recorrencia_check');

    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                   WHERE conrelid = format('public.%I', t)::regclass AND conname = t || '_parcelas_check') THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (
           (parcela_numero IS NULL AND parcela_total IS NULL)
           OR (parcela_numero IS NOT NULL AND parcela_total IS NOT NULL
               AND 1 <= parcela_numero AND parcela_numero <= parcela_total AND parcela_total <= 48))',
        t, t || '_parcelas_check');
    END IF;

    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (conta_id)', 'idx_' || t || '_conta', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (dashboard_id, competencia)',
                   'idx_' || t || '_dashboard_competencia', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (grupo_parcelamento) WHERE grupo_parcelamento IS NOT NULL',
                   'idx_' || t || '_grupo_parcelamento', t);

    EXECUTE format('COMMENT ON COLUMN public.%I.data_pagamento IS %L', t,
                   'Dia real da baixa. Igual a data quando nasce paga; nula enquanto pendente.');
    EXECUTE format('COMMENT ON COLUMN public.%I.competencia IS %L', t,
                   'Mês a que o valor pertence (sempre dia 1). Padrão: mês de data.');
    EXECUTE format('COMMENT ON COLUMN public.%I.origem IS %L', t,
                   'De onde veio o lançamento. Insert sem origem: whatsapp se veio do backend (service_role, conexão direta), senão app.');
    EXECUTE format('COMMENT ON COLUMN public.%I.status_recorrencia IS %L', t,
                   'Status das próximas ocorrências geradas por esta recorrência (pendente = a pagar, paga = já pago).');
  END LOOP;
END;
$$;

-- 6. Preenchimento dos lançamentos ---------------------------------------------------------------

-- BEFORE INSERT/UPDATE em receitas e despesas (spec §10.3). Roda depois de
-- ensure_*_dashboard_trigger (gatilhos BEFORE disparam em ordem alfabética), que preenche o perfil.
CREATE OR REPLACE FUNCTION public.preencher_lancamento()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_competencia_antiga date;
BEGIN
  -- Origem: sem origem, insert do backend (service_role/n8n, conexão direta) é do WhatsApp; o resto, do app.
  -- Recorrência, importação e assistente informam a origem.
  IF TG_OP = 'INSERT' AND NEW.origem IS NULL THEN
    NEW.origem := CASE WHEN public.chamador_privilegiado() THEN 'whatsapp' ELSE 'app' END;
  END IF;

  -- Conta. O gatilho só preenche (spec §18): mudar de perfil ou de dono sem escolher a conta troca a conta
  -- antiga pela principal do perfil novo. Só a conta escolhida de outro perfil é recusada.
  IF TG_OP = 'UPDATE' AND NEW.conta_id IS NOT NULL AND NEW.conta_id IS NOT DISTINCT FROM OLD.conta_id
     AND (NEW.dashboard_id IS DISTINCT FROM OLD.dashboard_id OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    NEW.conta_id := NULL;
  END IF;
  -- Nula → principal do perfil (do mesmo dono). Numa alteração, só se o lançamento já estava sem conta (legado)
  -- ou mudou de perfil/dono; conta tirada ou apagada (ON DELETE SET NULL) fica nula, e nulo conta como a principal.
  IF NEW.conta_id IS NULL THEN
    IF TG_OP = 'INSERT' OR OLD.conta_id IS NULL
       OR NEW.dashboard_id IS DISTINCT FROM OLD.dashboard_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      SELECT c.id INTO NEW.conta_id
      FROM public.contas_financeiras c
      WHERE c.dashboard_id = NEW.dashboard_id AND c.user_id = NEW.user_id AND c.principal;
    END IF;
  ELSIF TG_OP = 'INSERT' OR NEW.conta_id IS DISTINCT FROM OLD.conta_id THEN
    IF NOT EXISTS (SELECT 1 FROM public.contas_financeiras c
                   WHERE c.id = NEW.conta_id AND c.dashboard_id = NEW.dashboard_id AND c.user_id = NEW.user_id) THEN
      RAISE EXCEPTION 'A conta escolhida não pertence a este perfil.'
        USING ERRCODE = 'P0001', HINT = 'CONTA_DE_OUTRO_PERFIL';
    END IF;
  END IF;

  -- Competência: sempre dia 1; padrão = mês de data. Se a alteração não mexeu nela, ela só acompanha
  -- a data nova quando era a padrão e o status não mudou (marcar como paga em outro dia não muda o mês).
  IF TG_OP = 'UPDATE' AND NEW.competencia IS NOT DISTINCT FROM OLD.competencia THEN
    v_competencia_antiga := coalesce(OLD.competencia, date_trunc('month', OLD.data::timestamp)::date);
    IF NEW.data IS DISTINCT FROM OLD.data
       AND NEW.status IS NOT DISTINCT FROM OLD.status
       AND v_competencia_antiga = date_trunc('month', OLD.data::timestamp)::date THEN
      NEW.competencia := date_trunc('month', NEW.data::timestamp)::date;
    ELSE
      NEW.competencia := v_competencia_antiga;
    END IF;
  ELSE
    NEW.competencia := date_trunc('month', coalesce(NEW.competencia, NEW.data)::timestamp)::date;
  END IF;

  -- Data de pagamento: nula enquanto pendente; paga sem data de pagamento → data. Numa paga que continua
  -- paga, mudar só a data leva a data de pagamento junto.
  IF NEW.status = 'pendente' THEN
    NEW.data_pagamento := NULL;
  ELSIF NEW.status = 'paga' THEN
    IF NEW.data_pagamento IS NULL
       OR (TG_OP = 'UPDATE' AND OLD.status = 'paga'
           AND NEW.data IS DISTINCT FROM OLD.data
           AND NEW.data_pagamento IS NOT DISTINCT FROM OLD.data_pagamento) THEN
      NEW.data_pagamento := NEW.data;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS preencher_lancamento ON public.receitas;
CREATE TRIGGER preencher_lancamento
  BEFORE INSERT OR UPDATE ON public.receitas
  FOR EACH ROW EXECUTE FUNCTION public.preencher_lancamento();

DROP TRIGGER IF EXISTS preencher_lancamento ON public.despesas;
CREATE TRIGGER preencher_lancamento
  BEFORE INSERT OR UPDATE ON public.despesas
  FOR EACH ROW EXECUTE FUNCTION public.preencher_lancamento();

-- 7. Conta principal: gatilho ao criar perfil + backfill ------------------------------------------

-- SECURITY DEFINER: cria a conta qualquer que seja o paywall/RLS de quem cria o perfil
-- (onboarding sem pagamento, desenvolvedor, ensure_*_has_dashboard).
CREATE OR REPLACE FUNCTION public.criar_conta_principal()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, principal, saldo_inicial)
  VALUES (NEW.user_id, NEW.id, 'Conta principal', 'corrente', true, 0)
  ON CONFLICT (dashboard_id) WHERE principal DO NOTHING;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS criar_conta_principal ON public.user_dashboards;
CREATE TRIGGER criar_conta_principal
  AFTER INSERT ON public.user_dashboards
  FOR EACH ROW EXECUTE FUNCTION public.criar_conta_principal();

-- Backfill idempotente (spec §10.4): todo perfil sem principal ganha uma. No perfil padrão, o saldo
-- inicial é o informado no onboarding (conta + carteira), a partir do dia do onboarding em São Paulo.
-- Perfis de usuário que não existe mais em auth.users ficam de fora (user_dashboards não tem FK).
-- Devolve quantas contas criou.
CREATE OR REPLACE FUNCTION public._criar_contas_principais_faltantes()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_criadas integer;
BEGIN
  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo, principal, saldo_inicial, data_saldo_inicial)
  SELECT d.user_id, d.id, 'Conta principal', 'corrente', true,
         CASE WHEN d.is_default AND o.user_id IS NOT NULL
              THEN coalesce(o.saldo_conta, 0) + coalesce(o.saldo_carteira, 0)
              ELSE 0 END,
         CASE WHEN d.is_default THEN (o.created_at AT TIME ZONE 'America/Sao_Paulo')::date END
  FROM public.user_dashboards d
  JOIN auth.users u ON u.id = d.user_id
  LEFT JOIN public.onboarding_data o ON o.user_id = d.user_id
  WHERE NOT EXISTS (SELECT 1 FROM public.contas_financeiras c WHERE c.dashboard_id = d.id AND c.principal)
  ON CONFLICT (dashboard_id) WHERE principal DO NOTHING;
  GET DIAGNOSTICS v_criadas = ROW_COUNT;
  RETURN v_criadas;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._criar_contas_principais_faltantes() FROM PUBLIC, anon, authenticated;

SELECT public._criar_contas_principais_faltantes();
