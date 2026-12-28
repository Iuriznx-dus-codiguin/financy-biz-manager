-- Fase 1 (Tarefa 5): conta principal (gatilho, backfill, cascata) e insert "estilo n8n", como postgres.

-- Insert estilo n8n: service_role, só as colunas atuais e categoria fora do catálogo
SET ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', false);
DO $$
DECLARE v_r public.receitas;
BEGIN
  INSERT INTO public.receitas (user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento)
  VALUES ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', '2026-05-20',
          'Pix do João', 'pix do joão', 150, 'pix')
  RETURNING * INTO v_r;
  IF v_r.origem IS DISTINCT FROM 'whatsapp' THEN RAISE EXCEPTION 'FALHA: origem %', v_r.origem; END IF;
  IF v_r.competencia IS DISTINCT FROM '2026-05-01'::date THEN RAISE EXCEPTION 'FALHA: competência %', v_r.competencia; END IF;
  IF v_r.data_pagamento IS DISTINCT FROM '2026-05-20'::date THEN RAISE EXCEPTION 'FALHA: pagamento %', v_r.data_pagamento; END IF;
  IF v_r.conta_id IS DISTINCT FROM (SELECT id FROM public.contas_financeiras
                                    WHERE dashboard_id = 'aaaaaaaa-1111-0000-0000-000000000001' AND principal) THEN
    RAISE EXCEPTION 'FALHA: insert do n8n fora da conta principal';
  END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.role', '', false);

-- Trocar o dono sem escolher conta não é recusado: a conta do dono antigo sai (o gatilho só preenche)
DO $$
DECLARE v_r public.receitas;
BEGIN
  UPDATE public.receitas SET user_id = 'cccccccc-0000-0000-0000-000000000003'
  WHERE descricao = 'Pix do João' RETURNING * INTO v_r;
  IF v_r.conta_id IS NOT NULL THEN RAISE EXCEPTION 'FALHA: ficou na conta do dono antigo (%)', v_r.conta_id; END IF;
END $$;

-- Perfil criado depois da migração ganha a conta principal; apagar o perfil leva contas e transferências
DO $$
DECLARE
  v_dash uuid;
  v_principal uuid;
  v_caixa uuid;
BEGIN
  INSERT INTO public.user_dashboards (user_id, name, type)
  VALUES ('cccccccc-0000-0000-0000-000000000003', 'Loja nova', 'business') RETURNING id INTO v_dash;
  SELECT id INTO v_principal FROM public.contas_financeiras WHERE dashboard_id = v_dash AND principal;
  IF v_principal IS NULL OR (SELECT count(*) FROM public.contas_financeiras WHERE dashboard_id = v_dash) <> 1 THEN
    RAISE EXCEPTION 'FALHA: perfil novo sem conta principal';
  END IF;
  IF (SELECT user_id FROM public.contas_financeiras WHERE id = v_principal) <> 'cccccccc-0000-0000-0000-000000000003' THEN
    RAISE EXCEPTION 'FALHA: conta principal com outro dono';
  END IF;

  INSERT INTO public.contas_financeiras (user_id, dashboard_id, nome, tipo)
  VALUES ('cccccccc-0000-0000-0000-000000000003', v_dash, 'Caixa da loja', 'dinheiro') RETURNING id INTO v_caixa;
  INSERT INTO public.transferencias (user_id, dashboard_id, conta_origem_id, conta_destino_id, valor, data)
  VALUES ('cccccccc-0000-0000-0000-000000000003', v_dash, v_caixa, v_principal, 300, '2026-05-02');

  -- nem a conexão direta apaga a principal enquanto o perfil existe
  BEGIN
    DELETE FROM public.contas_financeiras WHERE id = v_principal;
    RAISE EXCEPTION 'FALHA: conexão direta apagou a conta principal';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'A conta principal%' THEN RAISE; END IF;
  END;

  DELETE FROM public.user_dashboards WHERE id = v_dash;
  IF EXISTS (SELECT 1 FROM public.contas_financeiras WHERE dashboard_id = v_dash)
     OR EXISTS (SELECT 1 FROM public.transferencias WHERE dashboard_id = v_dash) THEN
    RAISE EXCEPTION 'FALHA: contas ou transferências sobraram depois de apagar o perfil';
  END IF;
END $$;

-- Backfill: perfis sem conta principal (anteriores à migração) ganham uma; idempotente
ALTER TABLE public.user_dashboards DISABLE TRIGGER criar_conta_principal;
INSERT INTO auth.users (id, email) VALUES ('eeeeeeee-0000-0000-0000-000000000005', 'e@teste.com');
-- 01:30 UTC de 10/03 ainda é 09/03 em São Paulo
INSERT INTO public.onboarding_data (user_id, user_type, saldo_conta, saldo_carteira, created_at)
VALUES ('eeeeeeee-0000-0000-0000-000000000005', 'pessoal', 1500.50, 249.50, '2026-03-10 01:30:00+00');
INSERT INTO public.user_dashboards (id, user_id, name, type, is_default) VALUES
  ('eeeeeeee-1111-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005', 'Casa', 'personal', true),
  ('eeeeeeee-2222-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005', 'Freela', 'business', false);
ALTER TABLE public.user_dashboards ENABLE TRIGGER criar_conta_principal;

-- O backfill soma o saldo do onboarding no perfil padrão; o índice de 20250927220643 garante que há um só
DO $$ BEGIN
  INSERT INTO public.user_dashboards (user_id, name, type, is_default)
  VALUES ('eeeeeeee-0000-0000-0000-000000000005', 'Padrão repetido', 'personal', true);
  RAISE EXCEPTION 'FALHA: aceitou um segundo perfil padrão';
EXCEPTION WHEN unique_violation THEN NULL;
END $$;

DO $$
DECLARE
  v_casa public.contas_financeiras;
  v_freela public.contas_financeiras;
  v_criadas integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.contas_financeiras WHERE user_id = 'eeeeeeee-0000-0000-0000-000000000005') THEN
    RAISE EXCEPTION 'FALHA: conta criada com o gatilho desligado';
  END IF;

  v_criadas := public._criar_contas_principais_faltantes();
  IF v_criadas <> 2 THEN RAISE EXCEPTION 'FALHA: backfill criou % contas (esperadas 2)', v_criadas; END IF;

  SELECT * INTO v_casa FROM public.contas_financeiras WHERE dashboard_id = 'eeeeeeee-1111-0000-0000-000000000005';
  SELECT * INTO v_freela FROM public.contas_financeiras WHERE dashboard_id = 'eeeeeeee-2222-0000-0000-000000000005';
  IF NOT v_casa.principal OR v_casa.nome <> 'Conta principal' OR v_casa.tipo <> 'corrente'
     OR v_casa.saldo_inicial <> 1750.00 OR v_casa.data_saldo_inicial IS DISTINCT FROM '2026-03-09'::date THEN
    RAISE EXCEPTION 'FALHA: perfil padrão com saldo % em %', v_casa.saldo_inicial, v_casa.data_saldo_inicial;
  END IF;
  IF NOT v_freela.principal OR v_freela.saldo_inicial <> 0 OR v_freela.data_saldo_inicial IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: perfil não padrão com saldo % em %', v_freela.saldo_inicial, v_freela.data_saldo_inicial;
  END IF;

  -- rodar de novo não cria segunda principal
  v_criadas := public._criar_contas_principais_faltantes();
  IF v_criadas <> 0 THEN RAISE EXCEPTION 'FALHA: backfill repetido criou % contas', v_criadas; END IF;
  IF EXISTS (SELECT 1 FROM public.contas_financeiras WHERE principal GROUP BY dashboard_id HAVING count(*) > 1)
     OR EXISTS (SELECT 1 FROM public.user_dashboards d
                WHERE NOT EXISTS (SELECT 1 FROM public.contas_financeiras c WHERE c.dashboard_id = d.id AND c.principal)) THEN
    RAISE EXCEPTION 'FALHA: perfil sem exatamente 1 conta principal';
  END IF;

  -- apagar o usuário leva as contas (a principal não trava a exclusão da conta de acesso)
  DELETE FROM auth.users WHERE id = 'eeeeeeee-0000-0000-0000-000000000005';
  IF EXISTS (SELECT 1 FROM public.contas_financeiras WHERE user_id = 'eeeeeeee-0000-0000-0000-000000000005') THEN
    RAISE EXCEPTION 'FALHA: contas sobraram depois de apagar o usuário';
  END IF;
END $$;
