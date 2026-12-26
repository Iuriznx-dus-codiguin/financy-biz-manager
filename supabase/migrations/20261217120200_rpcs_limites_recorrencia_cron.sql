-- =============================================================================
-- RPCs de cartão e pagamento, limite de perfis por tipo, recorrência "a pagar", segredo do cron e
-- renovação trimestral (reestruturação, fase 1 — spec §5.3, §5.4, §6.1, §10.3 e §14)
-- =============================================================================
-- 1. public.fatura_da_compra: fatura de referência de uma compra no cartão. Pura, espelho de
--    faturaDaCompra (supabase/functions/_shared/cartao.ts), com os mesmos exemplos nos testes.
-- 2. RPCs atômicas (SECURITY INVOKER: a RLS garante dono e assinatura; cada uma recusa antes, com
--    insufficient_privilege, quem não tem assinatura ativa). Regra de negócio → check_violation;
--    registro inexistente ou de outro dono → no_data_found. Mensagens em português.
--    - criar_compra_parcelada: N despesas pagas no cartão (parcelas, competência da fatura de cada uma,
--      resto dos centavos na primeira), mesma regra de planoDeParcelas; devolve o grupo_parcelamento.
--    - pagar_fatura: transferência 'pagamento_fatura' de uma conta que não é cartão para o cartão.
--    - marcar_como_pago: baixa de receita/despesa com data e conta; a competência não muda.
-- 3. Limite de perfis por tipo: public.limite_de_perfis (espelho de limitesDePerfis em
--    supabase/functions/_shared/assinatura.ts) e validar_limite_de_dashboards passa a contar por tipo
--    quando features traz max_perfis_pessoais e max_empresas (na criação e ao trocar o tipo de um perfil),
--    com teto do total = soma dos dois; registros antigos seguem a regra do total (max_dashboards).
-- 4. Recorrências: a cópia gerada leva a conta do modelo, origem 'recorrencia' e o status de
--    status_recorrencia. "A pagar" (pendente) gera até uma ocorrência à frente de hoje (como o imposto);
--    "já pago" ou nulo gera até hoje, como antes. Modelo numa conta de cartão gera sempre "já pago" (spec §5.3:
--    a compra no cartão é paga e a fatura vem da data), qualquer que seja o status_recorrencia.
-- 5. Cron: o header x-cron-secret lê o Vault 'cron_secret' ou, se não houver, 'cron_secret_token' (nome
--    usado em produção). Mesmos jobs, horários e URLs de 20260927120400.
--    PRÉ-REQUISITO (nada novo): o segredo do Vault ('cron_secret' ou 'cron_secret_token') tem o MESMO valor do
--    secret CRON_SECRET_TOKEN das functions. Sem nenhum dos dois, o header vai vazio e a function responde 401.
-- 6. renew_subscription: mesma assinatura, segurança e privilégios; 'quarterly' soma 3 meses e a renovação limpa
--    cancelled_at (senão a linha continuaria como cancelamento agendado).
-- 7. Carência e cancelamento agendado (D-11, D-12): a regra de acesso vale até expires_at + 3 dias quando
--    cancelled_at é nulo, e até expires_at quando há cancelamento (espelho de acessoAte em
--    _shared/assinatura.ts). Vale para 'active' e para 'past_due' com data de vencimento (renovação recusada).
--    Tipo 'pending' (quem nunca pagou) não tem acesso nem carência.
--    Redefine public.tem_assinatura_ativa e public.limite_de_dashboards; o limite_de_perfis do item 3 já nasce
--    com a mesma condição.
--
-- Idempotente. Não apaga nem altera dados.
--
-- REVERSÃO:
--   DROP FUNCTION IF EXISTS public.marcar_como_pago(text, bigint, date, uuid);
--   DROP FUNCTION IF EXISTS public.pagar_fatura(uuid, uuid, numeric, date);
--   DROP FUNCTION IF EXISTS public.criar_compra_parcelada(uuid, text, text, numeric, integer, date, text, text);
--   DROP FUNCTION IF EXISTS public.fatura_da_compra(date, integer, integer);
--   -- reaplicar public.validar_limite_de_dashboards e o gatilho (só BEFORE INSERT) de
--   -- 20260927120100_assinatura_ativa_e_paywall.sql, depois:
--   DROP FUNCTION IF EXISTS public.limite_de_perfis(uuid, text);
--   -- reaplicar public._gerar_recorrencias_receitas e _despesas de 20260927120200_recorrencias.sql
--   -- reaplicar o bloco DO dos jobs de 20260927120400_cron_autenticado.sql (só lê 'cron_secret')
--   -- reaplicar public.renew_subscription de 20250925003707_0416f39b-5427-41a9-b906-0574100183a9.sql
--   -- reaplicar public.tem_assinatura_ativa e public.limite_de_dashboards (e os COMMENT) de
--   -- 20260927120100_assinatura_ativa_e_paywall.sql. O corpo antigo de tem_assinatura_ativa:
--   --   SELECT p_user_id IS NOT NULL
--   --      AND (public.chamador_privilegiado() OR p_user_id = auth.uid())
--   --      AND (
--   --        EXISTS (SELECT 1 FROM public.subscribers s
--   --                WHERE s.user_id = p_user_id AND s.subscription_tier = 'developer' AND s.subscribed)
--   --        OR EXISTS (SELECT 1 FROM public.user_subscriptions us
--   --                   WHERE us.user_id = p_user_id AND us.status = 'active'
--   --                     AND (us.subscription_type = 'developer'
--   --                          OR (nullif(us.subscription_type, '') IS NOT NULL
--   --                              AND (us.expires_at IS NULL OR us.expires_at > now()))))
--   --      );
-- =============================================================================

-- 1. Fatura de referência ------------------------------------------------------------------------

-- Compra antes do dia de fechamento do mês (limitado ao último dia) cai na fatura do mês; no dia do
-- fechamento ou depois, na seguinte. Vencimento no mês da fatura se o dia de vencimento for maior que o
-- de fechamento; senão, no mês seguinte. Dias limitados ao fim do mês.
CREATE OR REPLACE FUNCTION public.fatura_da_compra(p_data date, p_dia_fechamento integer, p_dia_vencimento integer)
RETURNS TABLE (referencia date, fechamento date, vencimento date)
LANGUAGE plpgsql
IMMUTABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_mes date;
  v_mes_vencimento date;
  v_ultimo_dia integer;
BEGIN
  IF p_data IS NULL OR p_dia_fechamento IS NULL OR p_dia_vencimento IS NULL THEN
    RETURN;
  END IF;
  IF p_dia_fechamento NOT BETWEEN 1 AND 31 OR p_dia_vencimento NOT BETWEEN 1 AND 31 THEN
    RAISE EXCEPTION 'Os dias de fechamento e de vencimento do cartão devem estar entre 1 e 31.'
      USING ERRCODE = 'check_violation';
  END IF;

  v_mes := date_trunc('month', p_data)::date;
  v_ultimo_dia := extract(day FROM (v_mes + interval '1 month' - interval '1 day'))::integer;
  referencia := CASE WHEN extract(day FROM p_data)::integer < least(p_dia_fechamento, v_ultimo_dia)
                     THEN v_mes ELSE (v_mes + interval '1 month')::date END;

  v_ultimo_dia := extract(day FROM (referencia + interval '1 month' - interval '1 day'))::integer;
  fechamento := referencia + (least(p_dia_fechamento, v_ultimo_dia) - 1);

  v_mes_vencimento := CASE WHEN p_dia_vencimento > p_dia_fechamento
                           THEN referencia ELSE (referencia + interval '1 month')::date END;
  v_ultimo_dia := extract(day FROM (v_mes_vencimento + interval '1 month' - interval '1 day'))::integer;
  vencimento := v_mes_vencimento + (least(p_dia_vencimento, v_ultimo_dia) - 1);

  RETURN NEXT;
END;
$$;

COMMENT ON FUNCTION public.fatura_da_compra(date, integer, integer) IS
  'Fatura de referência (dia 1 do mês), fechamento e vencimento de uma compra no cartão. Espelho de faturaDaCompra (_shared/cartao.ts).';

REVOKE EXECUTE ON FUNCTION public.fatura_da_compra(date, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fatura_da_compra(date, integer, integer) TO anon, authenticated, service_role;

-- 2. RPCs de cartão e pagamento -------------------------------------------------------------------

-- Compra parcelada no cartão (spec §5.3): uma despesa paga por parcela, todas no mesmo grupo. A parcela n
-- tem data = data da compra + (n − 1) meses (dia da compra limitado ao fim do mês) e competência = fatura da
-- compra + (n − 1) meses (a referência avança mês a mês, sem pular fatura). O resto dos centavos vai na
-- primeira. Espelho de planoDeParcelas (_shared/cartao.ts).
CREATE OR REPLACE FUNCTION public.criar_compra_parcelada(
  p_conta_id uuid,
  p_descricao text,
  p_categoria text,
  p_valor_total numeric,
  p_parcelas integer,
  p_data date,
  p_fornecedor text DEFAULT NULL,
  p_categoria_personalizada text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_cartao public.contas_financeiras;
  v_total bigint;
  v_base bigint;
  v_resto bigint;
  v_referencia date;
  v_dia_da_compra integer;
  v_data date;
  v_grupo uuid := gen_random_uuid();
BEGIN
  IF NOT public.minha_assinatura_ativa() THEN
    RAISE EXCEPTION 'Sua assinatura não está ativa. Assine um plano para continuar registrando.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_parcelas IS NULL OR p_parcelas < 1 OR p_parcelas > 48 THEN
    RAISE EXCEPTION 'O número de parcelas deve ser de 1 a 48.' USING ERRCODE = 'check_violation';
  END IF;
  -- Centavos inteiros, arredondados como paraCentavos (_shared/dinheiro.ts).
  v_total := round(coalesce(p_valor_total, 0) * 100)::bigint;
  IF v_total <= 0 THEN
    RAISE EXCEPTION 'O valor da compra deve ser maior que zero.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_data IS NULL THEN
    RAISE EXCEPTION 'Informe a data da compra.' USING ERRCODE = 'check_violation';
  END IF;
  IF nullif(btrim(p_descricao), '') IS NULL THEN
    RAISE EXCEPTION 'Informe a descrição da compra.' USING ERRCODE = 'check_violation';
  END IF;
  IF nullif(btrim(p_categoria), '') IS NULL THEN
    RAISE EXCEPTION 'Informe a categoria da compra.' USING ERRCODE = 'check_violation';
  END IF;

  -- A RLS só mostra contas do próprio usuário.
  SELECT * INTO v_cartao FROM public.contas_financeiras WHERE id = p_conta_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cartão não encontrado.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_cartao.tipo <> 'cartao_credito' THEN
    RAISE EXCEPTION 'A compra parcelada precisa ser lançada em um cartão de crédito.' USING ERRCODE = 'check_violation';
  END IF;

  v_base := v_total / p_parcelas;
  v_resto := v_total - v_base * p_parcelas;
  v_referencia := (SELECT f.referencia FROM public.fatura_da_compra(p_data, v_cartao.dia_fechamento, v_cartao.dia_vencimento) f);
  v_dia_da_compra := extract(day FROM p_data)::integer;
  v_data := p_data;

  FOR i IN 1..p_parcelas LOOP
    INSERT INTO public.despesas (
      user_id, dashboard_id, conta_id, data, descricao, categoria, categoria_personalizada, fornecedor, valor,
      forma_pagamento, status, competencia, origem, parcela_numero, parcela_total, grupo_parcelamento
    ) VALUES (
      v_cartao.user_id, v_cartao.dashboard_id, v_cartao.id, v_data, p_descricao, p_categoria, p_categoria_personalizada,
      p_fornecedor, (CASE WHEN i = 1 THEN v_base + v_resto ELSE v_base END) / 100.0,
      'cartao_credito', 'paga', (v_referencia + make_interval(months => i - 1))::date, 'app', i, p_parcelas, v_grupo
    );
    -- Próximo mês com o dia da compra como âncora (31/01 → 28/02 → 31/03).
    v_data := public.proxima_ocorrencia(v_data, 'mensal', v_dia_da_compra);
  END LOOP;

  RETURN v_grupo;
END;
$$;

COMMENT ON FUNCTION public.criar_compra_parcelada(uuid, text, text, numeric, integer, date, text, text) IS
  'Compra parcelada no cartão: N despesas pagas, uma por fatura, no mesmo grupo_parcelamento (devolvido). Espelho de planoDeParcelas.';

-- Pagar fatura = transferência da conta de pagamento (que não é cartão) para o cartão, no mesmo perfil.
CREATE OR REPLACE FUNCTION public.pagar_fatura(p_cartao_id uuid, p_conta_origem_id uuid, p_valor numeric, p_data date)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_cartao public.contas_financeiras;
  v_origem public.contas_financeiras;
  v_id uuid;
BEGIN
  IF NOT public.minha_assinatura_ativa() THEN
    RAISE EXCEPTION 'Sua assinatura não está ativa. Assine um plano para continuar registrando.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_valor IS NULL OR round(p_valor, 2) <= 0 THEN
    RAISE EXCEPTION 'O valor do pagamento deve ser maior que zero.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_data IS NULL THEN
    RAISE EXCEPTION 'Informe a data do pagamento.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_cartao FROM public.contas_financeiras WHERE id = p_cartao_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cartão não encontrado.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_cartao.tipo <> 'cartao_credito' THEN
    RAISE EXCEPTION 'Escolha um cartão de crédito para pagar a fatura.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_origem FROM public.contas_financeiras WHERE id = p_conta_origem_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conta de pagamento não encontrada.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_origem.tipo = 'cartao_credito' THEN
    RAISE EXCEPTION 'A fatura não pode ser paga com um cartão de crédito. Escolha uma conta.'
      USING ERRCODE = 'check_violation';
  END IF;
  IF v_origem.dashboard_id <> v_cartao.dashboard_id THEN
    RAISE EXCEPTION 'A conta de pagamento precisa ser do mesmo perfil do cartão.' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data, descricao, tipo)
  VALUES (v_cartao.user_id, v_cartao.dashboard_id, v_origem.id, v_cartao.id, round(p_valor, 2), p_data,
          'Pagamento da fatura: ' || v_cartao.nome, 'pagamento_fatura')
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

COMMENT ON FUNCTION public.pagar_fatura(uuid, uuid, numeric, date) IS
  'Pagamento de fatura: transferência pagamento_fatura da conta de origem (não cartão) para o cartão. Devolve o id.';

-- Baixa de um lançamento: status paga, data e data_pagamento = p_data, conta = p_conta_id (ou a atual).
-- A competência não muda, nem quando o lançamento já estava pago e só a data muda.
CREATE OR REPLACE FUNCTION public.marcar_como_pago(p_tipo text, p_id bigint, p_data date, p_conta_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_tabela text;
  v_dashboard uuid;
  v_competencia date;
  v_conta public.contas_financeiras;
BEGIN
  IF NOT public.minha_assinatura_ativa() THEN
    RAISE EXCEPTION 'Sua assinatura não está ativa. Assine um plano para continuar registrando.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_tabela := CASE p_tipo WHEN 'receita' THEN 'receitas' WHEN 'despesa' THEN 'despesas' END;
  IF v_tabela IS NULL THEN
    RAISE EXCEPTION 'Tipo de lançamento inválido: use receita ou despesa.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_data IS NULL THEN
    RAISE EXCEPTION 'Informe a data do pagamento.' USING ERRCODE = 'check_violation';
  END IF;

  -- A RLS só mostra (e só trava) lançamentos do próprio usuário.
  EXECUTE format(
    'SELECT dashboard_id, coalesce(competencia, date_trunc(''month'', data::timestamp)::date)
     FROM public.%I WHERE id = $1 FOR UPDATE', v_tabela)
  INTO v_dashboard, v_competencia
  USING p_id;
  IF v_competencia IS NULL THEN
    RAISE EXCEPTION 'Lançamento não encontrado.' USING ERRCODE = 'no_data_found';
  END IF;

  IF p_conta_id IS NOT NULL THEN
    SELECT * INTO v_conta FROM public.contas_financeiras WHERE id = p_conta_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Conta não encontrada.' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_conta.dashboard_id IS DISTINCT FROM v_dashboard THEN
      RAISE EXCEPTION 'A conta escolhida não pertence ao perfil do lançamento.' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  EXECUTE format(
    'UPDATE public.%I
     SET status = ''paga'', data = $2, data_pagamento = $2, conta_id = coalesce($3, conta_id), competencia = $4
     WHERE id = $1', v_tabela)
  USING p_id, p_data, p_conta_id, v_competencia;

  -- O gatilho preencher_lancamento faz a competência padrão acompanhar a data quando o status não muda (já
  -- estava paga). Gravá-la de novo, agora diferente da linha, a mantém onde estava.
  EXECUTE format('UPDATE public.%I SET competencia = $2 WHERE id = $1 AND competencia IS DISTINCT FROM $2', v_tabela)
  USING p_id, v_competencia;
END;
$$;

COMMENT ON FUNCTION public.marcar_como_pago(text, bigint, date, uuid) IS
  'Marca receita/despesa como paga na data (e conta) informada, sem mudar a competência.';

REVOKE EXECUTE ON FUNCTION public.criar_compra_parcelada(uuid, text, text, numeric, integer, date, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.pagar_fatura(uuid, uuid, numeric, date) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.marcar_como_pago(text, bigint, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.criar_compra_parcelada(uuid, text, text, numeric, integer, date, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pagar_fatura(uuid, uuid, numeric, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.marcar_como_pago(text, bigint, date, uuid) TO authenticated;

-- 3. Limite de perfis por tipo --------------------------------------------------------------------

-- Espelho de limitesDePerfis (_shared/assinatura.ts): -1 = sem limite (desenvolvedor); 0 sem assinatura
-- ativa; o valor gravado pelo webhook em features (max_perfis_pessoais / max_empresas); NULL quando o
-- registro é antigo e não tem as duas chaves (quem chama usa o total, limite_de_dashboards).
CREATE OR REPLACE FUNCTION public.limite_de_perfis(p_user_id uuid, p_tipo text)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_assinatura record;
BEGIN
  IF EXISTS (SELECT 1 FROM public.subscribers s
             WHERE s.user_id = p_user_id AND s.subscription_tier = 'developer' AND s.subscribed) THEN
    RETURN -1;
  END IF;

  SELECT * INTO v_assinatura FROM public.user_subscriptions WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  IF v_assinatura.subscription_type = 'developer' AND v_assinatura.status = 'active' THEN
    RETURN -1;
  END IF;
  IF v_assinatura.status NOT IN ('active', 'past_due')
     OR (v_assinatura.status = 'past_due' AND v_assinatura.expires_at IS NULL)
     OR nullif(v_assinatura.subscription_type, '') IS NULL
     OR v_assinatura.subscription_type = 'pending'
     OR (v_assinatura.expires_at IS NOT NULL
         AND v_assinatura.expires_at + CASE WHEN v_assinatura.cancelled_at IS NULL THEN interval '3 days'
                                            ELSE interval '0' END <= now()) THEN
    RETURN 0;
  END IF;

  IF jsonb_typeof(v_assinatura.features -> 'max_perfis_pessoais') IS DISTINCT FROM 'number'
     OR jsonb_typeof(v_assinatura.features -> 'max_empresas') IS DISTINCT FROM 'number' THEN
    RETURN NULL;
  END IF;
  RETURN CASE p_tipo
    WHEN 'personal' THEN (v_assinatura.features ->> 'max_perfis_pessoais')::numeric::integer
    WHEN 'business' THEN (v_assinatura.features ->> 'max_empresas')::numeric::integer
  END;
END;
$$;

COMMENT ON FUNCTION public.limite_de_perfis(uuid, text) IS
  'Limite de perfis do tipo (personal/business): -1 sem limite, 0 sem assinatura, NULL em registro antigo (usar o total).';

REVOKE EXECUTE ON FUNCTION public.limite_de_perfis(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.limite_de_perfis(uuid, text) TO service_role;

-- Mesmo gatilho (validar_limite_de_dashboards em user_dashboards), agora também ao trocar o tipo (ou o dono)
-- de um perfil: sem isso, com a contagem por tipo, bastaria virar o perfil pessoal em empresa para liberar a
-- vaga e criar outro pessoal. Com limites por tipo vale também o teto do total (soma dos dois). O primeiro
-- perfil é sempre permitido e a conexão direta/service_role não tem limite, como antes.
CREATE OR REPLACE FUNCTION public.validar_limite_de_dashboards()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_quantidade integer;
  v_limite integer;
  v_limite_outro integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.type IS NOT DISTINCT FROM OLD.type AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id THEN
    RETURN NEW;
  END IF;

  -- Serializa criações e trocas simultâneas do mesmo usuário.
  PERFORM pg_advisory_xact_lock(hashtext('user_dashboards:' || NEW.user_id::text));

  -- Outros perfis do usuário (numa alteração, sem contar o próprio).
  SELECT count(*) INTO v_quantidade FROM public.user_dashboards WHERE user_id = NEW.user_id AND id IS DISTINCT FROM NEW.id;
  IF public.chamador_privilegiado() THEN
    RETURN NEW;
  END IF;
  -- O primeiro dashboard é sempre permitido (triggers de lançamento e onboarding dependem disso).
  IF TG_OP = 'INSERT' AND v_quantidade = 0 THEN
    RETURN NEW;
  END IF;

  v_limite := public.limite_de_perfis(NEW.user_id, NEW.type);

  IF TG_OP = 'UPDATE' THEN
    -- Registro antigo (limite do total) ou sem limite: trocar o tipo não muda o total.
    IF v_limite IS NULL OR v_limite = -1 THEN
      RETURN NEW;
    END IF;
    -- Sem assinatura ativa (limite total 0), o único perfil pode mudar de tipo: o onboarding
    -- (concluir_onboarding) ajusta o tipo do perfil padrão criado pelo app antes do pagamento.
    IF v_quantidade = 0 AND public.limite_de_dashboards(NEW.user_id) = 0 THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Limite por tipo (planos novos): conta só os outros perfis do mesmo tipo.
  IF v_limite IS NOT NULL THEN
    IF v_limite <> -1
       AND (SELECT count(*) FROM public.user_dashboards
            WHERE user_id = NEW.user_id AND type = NEW.type AND id IS DISTINCT FROM NEW.id) >= v_limite THEN
      IF NEW.type = 'business' THEN
        RAISE EXCEPTION 'Seu plano permite % empresa(s).', greatest(v_limite, 0)
          USING ERRCODE = 'P0001', HINT = 'LIMITE_DASHBOARDS';
      ELSE
        RAISE EXCEPTION 'Seu plano permite % perfil(is) pessoal(is).', greatest(v_limite, 0)
          USING ERRCODE = 'P0001', HINT = 'LIMITE_DASHBOARDS';
      END IF;
    END IF;
    -- Teto do total = max_perfis_pessoais + max_empresas (-1 em qualquer um = sem teto). Fecha a brecha do
    -- primeiro perfil, que é permitido em qualquer tipo: plano Pessoal com a 1ª empresa não cria um pessoal.
    v_limite_outro := public.limite_de_perfis(NEW.user_id, CASE WHEN NEW.type = 'business' THEN 'personal' ELSE 'business' END);
    IF v_limite <> -1 AND v_limite_outro IS NOT NULL AND v_limite_outro <> -1
       AND v_quantidade >= v_limite + v_limite_outro THEN
      RAISE EXCEPTION 'Seu plano permite % perfil(is) no total.', greatest(v_limite + v_limite_outro, 0)
        USING ERRCODE = 'P0001', HINT = 'LIMITE_DASHBOARDS';
    END IF;
    RETURN NEW;
  END IF;

  -- Registro antigo (sem as chaves por tipo), só na criação: limite do total.
  v_limite := public.limite_de_dashboards(NEW.user_id);
  IF v_limite <> -1 AND v_quantidade >= v_limite THEN
    RAISE EXCEPTION 'Seu plano permite % perfil(is)/empresa(s).', greatest(v_limite, 0)
      USING ERRCODE = 'P0001', HINT = 'LIMITE_DASHBOARDS';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validar_limite_de_dashboards ON public.user_dashboards;
CREATE TRIGGER validar_limite_de_dashboards
  BEFORE INSERT OR UPDATE OF type, user_id ON public.user_dashboards
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_limite_de_dashboards();

-- 4. Recorrências -----------------------------------------------------------------------------------

-- Corpo de 20260927120200_recorrencias.sql com: conta do modelo, origem 'recorrencia' e status de
-- status_recorrencia. "A pagar" (pendente) gera até hoje + 1 período (sem âncora, como o imposto em
-- 20261217120000), para a próxima conta aparecer em aberto antes de vencer; "já pago" ou nulo, até hoje.
-- Modelo numa conta de cartão vale "já pago" (compra no cartão é paga, spec §5.3): o WHERE ainda pode trazê-lo
-- com a próxima data até um período à frente, mas o laço só gera até hoje.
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
          categoria_personalizada, status, conta_id, origem
        ) VALUES (
          r.user_id, v_proxima, r.valor, r.categoria, r.cliente, r.forma_pagamento,
          r.descricao || ' (Recorrente)', v_dashboard, r.categoria_personalizada,
          v_status, r.conta_id, 'recorrencia'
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
        INSERT INTO public.despesas (
          user_id, data, valor, categoria, fornecedor, forma_pagamento, descricao, dashboard_id,
          categoria_personalizada, status, conta_id, origem
        ) VALUES (
          r.user_id, v_proxima, r.valor, r.categoria, r.fornecedor, r.forma_pagamento,
          r.descricao || ' (Recorrente)', v_dashboard, r.categoria_personalizada,
          v_status, r.conta_id, 'recorrencia'
        );
        v_geradas := v_geradas + 1;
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

-- CREATE OR REPLACE mantém os privilégios; reafirmados como em 20260927120200 (só o backend).
REVOKE EXECUTE ON FUNCTION public._gerar_recorrencias_receitas(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public._gerar_recorrencias_despesas(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._gerar_recorrencias_receitas(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public._gerar_recorrencias_despesas(uuid) TO service_role;

-- 5. Cron: segredo em 'cron_secret' ou 'cron_secret_token' -----------------------------------------------

-- Mesmo bloco de 20260927120400_cron_autenticado.sql; só o header x-cron-secret muda. Sem nenhum dos dois
-- segredos no Vault, o header vai vazio e a function responde 401 (falha fechada).
DO $$
DECLARE
  v_base constant text := 'https://hbyozfmpsgbxofcetdez.supabase.co/functions/v1/';
  -- Chave anon (pública, a mesma do .env do front): passa pelo verify_jwt do gateway.
  v_anon constant text := 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhieW96Zm1wc2dieG9mY2V0ZGV6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTEwNTM1OTgsImV4cCI6MjA2NjYyOTU5OH0.Ogr-M8tUAdiPP-AaK7oHtkLunSIc2xCdjKsiKeUiuRM';
  v_headers text;
BEGIN
  IF to_regnamespace('cron') IS NULL THEN
    RAISE NOTICE 'pg_cron indisponível: jobs não reagendados';
    RETURN;
  END IF;

  v_headers := format(
    $h$jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer %s',
      'x-cron-secret', coalesce(
        (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret' LIMIT 1),
        (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret_token' LIMIT 1),
        '')
    )$h$, v_anon);

  PERFORM cron.unschedule(jobname) FROM cron.job WHERE jobname = 'daily-transaction-reminder';
  PERFORM cron.schedule(
    'daily-transaction-reminder',
    '0 23 * * *',
    format($c$SELECT net.http_post(url := %L, headers := %s, body := '{"trigger": "cron"}'::jsonb) AS request_id;$c$,
           v_base || 'daily-transaction-reminder', v_headers)
  );

  PERFORM cron.unschedule(jobname) FROM cron.job WHERE jobname = 'process-scheduled-webhooks-daily';
  PERFORM cron.schedule(
    'process-scheduled-webhooks-daily',
    '0 10 * * *',
    format($c$SELECT net.http_post(url := %L, headers := %s, body := jsonb_build_object('time', now())) AS request_id;$c$,
           v_base || 'process-scheduled-webhooks', v_headers)
  );
END;
$$;

-- 6. Renovação trimestral ---------------------------------------------------------------------------------

-- Corpo de 20250925003707 (contrato: n8n/backend, só service_role desde 20260927120000); 'quarterly' (planos
-- trimestrais, spec §6.2) soma 3 meses em vez de 1.
CREATE OR REPLACE FUNCTION public.renew_subscription(
  p_user_id UUID,
  p_new_expires_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
  p_amount NUMERIC DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_subscription RECORD;
  new_expires_at TIMESTAMP WITH TIME ZONE;
BEGIN
  -- Buscar assinatura atual
  SELECT * INTO current_subscription
  FROM public.user_subscriptions
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Calcular nova data de expiração se não fornecida
  IF p_new_expires_at IS NULL THEN
    IF current_subscription.billing_period = 'yearly' THEN
      new_expires_at = COALESCE(current_subscription.expires_at, now()) + INTERVAL '1 year';
    ELSIF current_subscription.billing_period = 'quarterly' THEN
      new_expires_at = COALESCE(current_subscription.expires_at, now()) + INTERVAL '3 months';
    ELSE
      new_expires_at = COALESCE(current_subscription.expires_at, now()) + INTERVAL '1 month';
    END IF;
  ELSE
    new_expires_at = p_new_expires_at;
  END IF;

  -- Atualizar assinatura
  UPDATE public.user_subscriptions
  SET
    expires_at = new_expires_at,
    renewed_at = now(),
    cancelled_at = NULL,
    status = 'active',
    amount = COALESCE(p_amount, amount),
    updated_at = now()
  WHERE user_id = p_user_id;

  RETURN true;
END;
$$;

-- Privilégios de 20260927120000_seguranca_rpcs.sql (CREATE OR REPLACE já os mantém).
REVOKE EXECUTE ON FUNCTION public.renew_subscription(uuid, timestamptz, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.renew_subscription(uuid, timestamptz, numeric) TO service_role;

-- 7. Carência e cancelamento agendado (D-11, D-12) --------------------------------------------------

-- Corpos de 20260927120100_assinatura_ativa_e_paywall.sql com a carência de 3 dias para quem não cancelou
-- (também em 'past_due').
CREATE OR REPLACE FUNCTION public.tem_assinatura_ativa(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_user_id IS NOT NULL
     AND (public.chamador_privilegiado() OR p_user_id = auth.uid())
     AND (
       EXISTS (
         SELECT 1 FROM public.subscribers s
         WHERE s.user_id = p_user_id AND s.subscription_tier = 'developer' AND s.subscribed
       )
       OR EXISTS (
         SELECT 1 FROM public.user_subscriptions us
         WHERE us.user_id = p_user_id
           AND (
             (us.status = 'active' AND us.subscription_type = 'developer')
             OR (nullif(us.subscription_type, '') IS NOT NULL AND us.subscription_type <> 'pending'
                 AND (us.status = 'active' OR (us.status = 'past_due' AND us.expires_at IS NOT NULL))
                 AND (us.expires_at IS NULL
                      OR us.expires_at + CASE WHEN us.cancelled_at IS NULL THEN interval '3 days' ELSE interval '0' END > now()))
           )
       )
     );
$$;

COMMENT ON FUNCTION public.tem_assinatura_ativa(uuid) IS
  'Assinatura ativa (mesma regra do front). Usuários só consultam a própria; service_role consulta qualquer uma.';

-- Espelha limiteDeDashboards (_shared/assinatura.ts), com a mesma regra de acesso (-1 = ilimitado).
CREATE OR REPLACE FUNCTION public.limite_de_dashboards(p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_assinatura record;
  v_gravado integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.subscribers s
             WHERE s.user_id = p_user_id AND s.subscription_tier = 'developer' AND s.subscribed) THEN
    RETURN -1;
  END IF;

  SELECT * INTO v_assinatura FROM public.user_subscriptions WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  IF v_assinatura.subscription_type = 'developer' AND v_assinatura.status = 'active' THEN
    RETURN -1;
  END IF;
  IF v_assinatura.status NOT IN ('active', 'past_due')
     OR (v_assinatura.status = 'past_due' AND v_assinatura.expires_at IS NULL)
     OR nullif(v_assinatura.subscription_type, '') IS NULL
     OR v_assinatura.subscription_type = 'pending'
     OR (v_assinatura.expires_at IS NOT NULL
         AND v_assinatura.expires_at + CASE WHEN v_assinatura.cancelled_at IS NULL THEN interval '3 days'
                                            ELSE interval '0' END <= now()) THEN
    RETURN 0;
  END IF;

  IF jsonb_typeof(v_assinatura.features -> 'max_dashboards') = 'number' THEN
    v_gravado := (v_assinatura.features ->> 'max_dashboards')::numeric::integer;
    IF v_gravado <> 0 THEN
      RETURN v_gravado;
    END IF;
  END IF;

  -- Registros sem features: limites do catálogo (supabase/functions/_shared/planos.ts).
  RETURN CASE
    WHEN v_assinatura.plan_id LIKE 'personal_pro_%' OR v_assinatura.plan_name ILIKE 'Pro Pessoal%' THEN 3
    WHEN v_assinatura.plan_id LIKE 'business_pro_%' OR v_assinatura.plan_name ILIKE 'PRO Empresarial%' THEN 2
    WHEN v_assinatura.plan_id LIKE 'business_enterprise_%' OR v_assinatura.plan_name ILIKE 'Super Company%' THEN 10
    ELSE 1
  END;
END;
$$;

-- Privilégios de 20260927120100 (CREATE OR REPLACE já os mantém).
REVOKE EXECUTE ON FUNCTION public.tem_assinatura_ativa(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tem_assinatura_ativa(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.limite_de_dashboards(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.limite_de_dashboards(uuid) TO service_role;
