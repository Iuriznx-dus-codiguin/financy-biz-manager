-- Recorrência de imposto: a próxima obrigação aparece com UM período de antecedência, em qualquer dia do mês.
-- O "hoje" é fixado só dentro desta transação (o runner desfaz tudo no fim), para o teste não depender da data
-- em que o CI roda. Antes da correção, nos dias em que o dia de vencimento é maior que o dia de hoje
-- (ex.: hoje 05/12, vencimento todo dia 25), eram geradas duas obrigações: 25/12 e 25/01.
CREATE OR REPLACE FUNCTION public.hoje_brasil() RETURNS date LANGUAGE sql STABLE AS $f$ SELECT date '2026-12-05' $f$;

-- O imposto fixo inserido vira despesa (20261224120000) e sai do gerador antigo. Aqui o gatilho fica desligado: os
-- casos testam o gerador, que continua valendo para o que não foi convertido.
ALTER TABLE public.impostos DISABLE TRIGGER converter_imposto_inserido;

DO $$
DECLARE
  v_dash constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  v_user constant uuid := 'cccccccc-0000-0000-0000-000000000003';
  v_id bigint;
BEGIN
  -- vencimento todo dia 25; a última obrigação foi 25/11; a próxima é 25/12
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, recorrente,
                               tipo_recorrencia, proxima_data)
  VALUES (v_user, v_dash, 'imposto', 'DAS dia 25', 80, date '2026-11-25', true, 'mensal', date '2026-12-25')
  RETURNING id INTO v_id;

  IF public.processar_impostos_recorrentes() <> 1 THEN
    RAISE EXCEPTION 'FALHA: hoje 05/12 com vencimento dia 25 deveria gerar só a obrigação de 25/12';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.impostos WHERE descricao = 'DAS dia 25' AND vencimento = date '2026-12-25'
                 AND NOT pago AND NOT recorrente) THEN
    RAISE EXCEPTION 'FALHA: obrigação de 25/12 não gerada';
  END IF;
  IF (SELECT proxima_data FROM public.impostos WHERE id = v_id) <> date '2027-01-25' THEN
    RAISE EXCEPTION 'FALHA: próxima data deveria avançar para 25/01';
  END IF;
  IF public.processar_impostos_recorrentes() <> 0 THEN
    RAISE EXCEPTION 'FALHA: segunda execução no mesmo dia gerou obrigação';
  END IF;
END $$;

-- Mesmo cadastro, mais tarde no mês (dia de vencimento menor que o de hoje): continua uma por período.
CREATE OR REPLACE FUNCTION public.hoje_brasil() RETURNS date LANGUAGE sql STABLE AS $f$ SELECT date '2026-12-20' $f$;

DO $$
DECLARE
  v_dash constant uuid := 'cccccccc-1111-0000-0000-000000000003';
  v_user constant uuid := 'cccccccc-0000-0000-0000-000000000003';
BEGIN
  -- vencimento todo dia 10; a última obrigação foi 10/12; a próxima é 10/01
  INSERT INTO public.impostos (user_id, dashboard_id, tipo, descricao, valor, vencimento, recorrente,
                               tipo_recorrencia, proxima_data)
  VALUES (v_user, v_dash, 'taxa', 'Taxa dia 10', 30, date '2026-12-10', true, 'mensal', date '2027-01-10');

  IF public.processar_impostos_recorrentes() <> 1 THEN
    RAISE EXCEPTION 'FALHA: hoje 20/12 com vencimento dia 10 deveria gerar só a obrigação de 10/01';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.impostos WHERE descricao = 'Taxa dia 10' AND vencimento = date '2027-01-10') THEN
    RAISE EXCEPTION 'FALHA: obrigação de 10/01 não gerada';
  END IF;
END $$;
