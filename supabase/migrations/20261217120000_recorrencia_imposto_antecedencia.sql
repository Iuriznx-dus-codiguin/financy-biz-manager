-- =============================================================================
-- Recorrência de imposto: a próxima obrigação aparece com UM período de antecedência
-- =============================================================================
-- Em _gerar_recorrencias_impostos (20260927120200) o limite de antecedência era calculado com a âncora do
-- vencimento: proxima_ocorrencia(hoje, tipo, dia_do_vencimento). Quando o dia do vencimento é maior que o dia de
-- hoje, isso empurra o limite para o dia do vencimento do período SEGUINTE e gera duas obrigações de uma vez
-- (ex.: hoje 05/12, vencimento todo dia 25 → 25/12 e 25/01). Era a causa do teste de recorrências falhar nos dias
-- 1 a 10 de cada mês no CI. O limite passa a ser hoje + 1 período, sem âncora.
-- Teste: scripts/db/testes/32_imposto_antecedencia.privilegiado.sql (com "hoje" fixo).
--
-- REVERSÃO: reaplicar a definição de public._gerar_recorrencias_impostos de 20260927120200_recorrencias.sql.
-- =============================================================================

CREATE OR REPLACE FUNCTION public._gerar_recorrencias_impostos(p_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_hoje date := public.hoje_brasil();
  v_proxima date;
  v_ancora integer;
  v_limite date;
  v_total integer := 0;
  v_geradas integer;
BEGIN
  FOR r IN
    SELECT * FROM public.impostos
    WHERE recorrente = true
      AND proxima_data IS NOT NULL
      AND tipo_recorrencia IS NOT NULL
      AND (p_user_id IS NULL OR user_id = p_user_id)
    ORDER BY proxima_data
    FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      v_ancora := extract(day FROM r.vencimento)::integer;
      -- hoje + 1 período (sem âncora): a obrigação seguinte só aparece quando estiver a até um período de hoje
      v_limite := public.proxima_ocorrencia(v_hoje, r.tipo_recorrencia);
      v_proxima := r.proxima_data;
      v_geradas := 0;
      WHILE v_proxima IS NOT NULL AND v_limite IS NOT NULL AND v_proxima <= v_limite AND v_geradas < 400 LOOP
        INSERT INTO public.impostos (
          user_id, dashboard_id, tipo, descricao, valor, valor_tipo, vencimento, pago, recorrente
        ) VALUES (
          r.user_id, r.dashboard_id, r.tipo, r.descricao, r.valor, r.valor_tipo, v_proxima, false, false
        );
        v_geradas := v_geradas + 1;
        v_proxima := public.proxima_ocorrencia(v_proxima, r.tipo_recorrencia, v_ancora);
      END LOOP;
      IF v_geradas > 0 THEN
        UPDATE public.impostos SET proxima_data = v_proxima WHERE id = r.id;
      END IF;
      v_total := v_total + v_geradas;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'Recorrência de imposto % não processada: %', r.id, SQLERRM;
    END;
  END LOOP;
  RETURN v_total;
END;
$$;
