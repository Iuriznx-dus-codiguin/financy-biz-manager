-- =============================================================================
-- Impostos recorrentes: no máximo um período de antecedência (corrige 20260927120200)
-- =============================================================================
-- A regra documentada em 20260927120200 é gerar a próxima obrigação "com até um período de
-- antecedência". O limite era proxima_ocorrencia(hoje, tipo, dia_âncora), que pula para o dia-âncora
-- do período seguinte: quando o dia de hoje era menor que o dia-âncora (ex.: hoje 09/10, vencimento
-- todo dia 29), saíam duas obrigações de uma vez (29/10 e 29/11). O limite passa a ser hoje + um
-- período (proxima_ocorrencia sem âncora, com o mesmo ajuste de fim de mês).
--
-- Só muda a linha do limite. Obrigações já geradas antes da hora continuam válidas e não se
-- repetem: proxima_data já avançou e a próxima geração espera o limite alcançá-la.
--
-- Idempotente. Não apaga dados.
--
-- REVERSÃO: reaplicar public._gerar_recorrencias_impostos(uuid) de 20260927120200_recorrencias.sql.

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
      -- Hoje + um período (sem âncora): no máximo uma obrigação futura em aberto.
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
