-- Fase 3 (Tarefa 4): sementes dos parâmetros fiscais, escrita pelo admin e impostos das empresas, como postgres.

-- Sementes
DO $$
DECLARE
  v jsonb;
  v_p public.parametros_fiscais;
BEGIN
  IF (SELECT count(*) FROM public.parametros_fiscais) <> 15 THEN
    RAISE EXCEPTION 'FALHA: % sementes (esperadas 15)', (SELECT count(*) FROM public.parametros_fiscais);
  END IF;
  IF (SELECT (valor ->> 'inss')::numeric FROM public.parametros_fiscais
      WHERE chave = 'das_mei' AND vigencia_inicio = '2026-01-01' AND vigencia_fim = '2026-12-31' AND NOT provisorio)
     IS DISTINCT FROM 81.05 THEN
    RAISE EXCEPTION 'FALHA: DAS-MEI de 2026';
  END IF;
  SELECT valor INTO v FROM public.parametros_fiscais WHERE chave = 'simples_anexos';
  IF (v #>> '{III,1,aliquota}')::numeric IS DISTINCT FROM 0.112 OR (v #>> '{III,1,deducao}')::numeric <> 9360
     OR (v #>> '{I,0,aliquota}')::numeric <> 0.04 OR (v #>> '{V,5,deducao}')::numeric <> 540000
     OR (SELECT count(*) FROM jsonb_each(v) WHERE jsonb_array_length(value) = 6) <> 5 THEN
    RAISE EXCEPTION 'FALHA: anexos do Simples %', v;
  END IF;
  SELECT * INTO v_p FROM public.parametros_fiscais
  WHERE chave = 'reforma_aliquotas' AND vigencia_inicio = '2027-01-01';
  IF (v_p.valor ->> 'cbs')::numeric IS DISTINCT FROM 0.104 OR v_p.provisorio OR v_p.vigencia_fim <> '2027-12-31' THEN
    RAISE EXCEPTION 'FALHA: reforma de 2027 %', row_to_json(v_p);
  END IF;
  -- um ano por linha, de 2026 a 2033 (a última sem fim)
  IF (SELECT array_agg(extract(year FROM vigencia_inicio)::integer ORDER BY vigencia_inicio)
      FROM public.parametros_fiscais WHERE chave = 'reforma_aliquotas')
     IS DISTINCT FROM ARRAY[2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033]
     OR (SELECT vigencia_fim FROM public.parametros_fiscais
         WHERE chave = 'reforma_aliquotas' AND vigencia_inicio = '2033-01-01') IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: linhas da reforma';
  END IF;
  SELECT valor INTO v FROM public.parametros_fiscais WHERE chave = 'calendario_fiscal';
  IF v #>> '{mei,1,chave}' IS DISTINCT FROM 'dasn-simei' OR (v #>> '{mei,1,mes}')::integer <> 5
     OR v #>> '{simples,0,nome}' <> 'DAS do Simples' OR jsonb_array_length(v -> 'presumido') <> 0
     OR jsonb_array_length(v -> 'real') <> 0 THEN
    RAISE EXCEPTION 'FALHA: calendário fiscal %', v;
  END IF;
END $$;

-- Admin (papel em user_roles) grava uma vigência nova, mesmo sem assinatura; as restrições valem para ele
INSERT INTO public.user_roles (user_id, role) VALUES ('bbbbbbbb-0000-0000-0000-000000000002', 'admin');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-0000-0000-000000000002', true),
       set_config('request.jwt.claim.role', 'authenticated', true);
DO $$
DECLARE
  v_n integer;
  v_ruim text;
BEGIN
  INSERT INTO public.parametros_fiscais (chave, vigencia_inicio, valor, fonte)
  VALUES ('das_mei', '2028-01-01', '{"inss":90,"icms":1,"iss":5}', 'Decreto de teste');
  UPDATE public.parametros_fiscais SET provisorio = true WHERE chave = 'das_mei' AND vigencia_inicio = '2028-01-01';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: admin não alterou o parâmetro'; END IF;
  FOREACH v_ruim IN ARRAY ARRAY[
    $q$('DAS MEI', '2029-01-01', NULL, '{}', 'x')$q$,
    $q$('das_mei', '2029-01-01', '2028-12-31', '{}', 'x')$q$,
    $q$('das_mei', '2029-01-01', NULL, '{}', '  ')$q$,
    $q$('das_mei', '2029-01-01', NULL, '{}', repeat('x', 501))$q$
  ] LOOP
    BEGIN
      EXECUTE 'INSERT INTO public.parametros_fiscais (chave, vigencia_inicio, vigencia_fim, valor, fonte) VALUES '
              || v_ruim;
      RAISE EXCEPTION 'FALHA: aceitou %', v_ruim;
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  BEGIN
    INSERT INTO public.parametros_fiscais (chave, vigencia_inicio, valor, fonte)
    VALUES ('das_mei', '2028-01-01', '{}', 'repetida');
    RAISE EXCEPTION 'FALHA: duas linhas da mesma chave e vigência';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;
  DELETE FROM public.parametros_fiscais WHERE chave = 'das_mei' AND vigencia_inicio = '2028-01-01';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: admin não apagou o parâmetro'; END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '', true), set_config('request.jwt.claim.role', '', true);

-- Impostos das empresas -----------------------------------------------------------------------------

-- (dados de teste) linhas que já existiam quando a migração rodou: o gatilho fica desligado
ALTER TABLE public.impostos DISABLE TRIGGER converter_imposto_inserido;
INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, valor_tipo, vencimento) VALUES
  ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', 'imposto', 'ISS antigo', 300,
   'fixo', '2026-12-15'),
  ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', 'imposto', 'Alíquota antiga', 6,
   'porcentagem', '2026-12-20');
ALTER TABLE public.impostos ENABLE TRIGGER converter_imposto_inserido;

DO $$
DECLARE
  v_n integer;
  v_d public.despesas;
BEGIN
  v_n := public._migrar_impostos_legados('business');
  IF v_n <> 1 THEN RAISE EXCEPTION 'FALHA: conversão empresarial criou % despesas (esperada 1)', v_n; END IF;
  SELECT d.* INTO v_d FROM public.despesas d JOIN public.impostos i ON i.id = d.legado_imposto_id
  WHERE i.descricao = 'ISS antigo';
  IF v_d.categoria IS DISTINCT FROM 'impostos' OR v_d.valor <> 300 OR v_d.status <> 'pendente'
     OR v_d.dashboard_id <> 'cccccccc-1111-0000-0000-000000000003' THEN
    RAISE EXCEPTION 'FALHA: despesa do imposto empresarial %', row_to_json(v_d);
  END IF;
  -- reaplicar não duplica
  IF public._migrar_impostos_legados('business') <> 0
     OR (SELECT count(*) FROM public.despesas WHERE descricao = 'ISS antigo') <> 1 THEN
    RAISE EXCEPTION 'FALHA: conversão reaplicada duplicou';
  END IF;
END $$;

-- imposto inserido depois (n8n, pelo service_role) num perfil empresarial: fixo vira despesa, percentual não
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claim.role', 'service_role', true);
DO $$
DECLARE
  v_fixo bigint;
  v_percentual bigint;
BEGIN
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, pago)
  VALUES ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', 'imposto', 'DAS novo', 80,
          '2026-12-20', true) RETURNING id INTO v_fixo;
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, valor_tipo, vencimento)
  VALUES ('cccccccc-0000-0000-0000-000000000003', 'cccccccc-1111-0000-0000-000000000003', 'imposto', 'Simples 6%', 6,
          'porcentagem', '2026-12-20') RETURNING id INTO v_percentual;
  IF (SELECT count(*) FROM public.despesas
      WHERE legado_imposto_id = v_fixo AND categoria = 'impostos' AND valor = 80 AND status = 'paga') <> 1
     OR (SELECT migrado_em FROM public.impostos WHERE id = v_fixo) IS NULL THEN
    RAISE EXCEPTION 'FALHA: imposto fixo novo do empresarial não virou despesa';
  END IF;
  IF EXISTS (SELECT 1 FROM public.despesas WHERE legado_imposto_id = v_percentual)
     OR (SELECT migrado_em FROM public.impostos WHERE id = v_percentual) IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: imposto percentual convertido';
  END IF;
END $$;
RESET ROLE;
SELECT set_config('request.jwt.claim.role', '', true);
