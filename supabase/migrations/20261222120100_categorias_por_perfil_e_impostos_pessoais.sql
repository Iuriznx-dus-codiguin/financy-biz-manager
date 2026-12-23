-- =============================================================================
-- Categorias por perfil e "Contas e Compromissos" dos perfis pessoais como despesas (fase 2 — spec §10.4, D-06)
-- =============================================================================
-- 1. categorias_personalizadas passa a ser do perfil:
--    - backfill: a categoria sem perfil vai para o perfil padrão do usuário (user_dashboards.is_default). Usuário
--      sem perfil padrão fica como está;
--    - gatilho BEFORE INSERT preenche o perfil nulo com o padrão. Só preenche: um insert do n8n ou do app sem
--      dashboard_id continua aceito;
--    - o único (user_id, nome, tipo) vira (dashboard_id, nome, tipo): o mesmo nome pode existir em dois perfis. A
--      linha que continua sem perfil segue única por usuário (índice parcial);
--    - renomear uma categoria de gasto leva o limite de orçamento junto; removê-la (ativo = false ou DELETE)
--      apaga o limite (orcamentos guarda o nome). Os lançamentos antigos continuam com o nome antigo.
-- 2. Marcas da conversão:
--    - impostos.migrado_em (nova, nula) diz quando o imposto virou despesa. Imposto migrado não é convertido de
--      novo nem gera cópias, mesmo que o usuário apague a despesa;
--    - despesas.legado_imposto_id aponta o imposto de origem (único quando preenchido, a segunda trava contra
--      duplicar). Só o backend grava essa coluna: o que o cliente manda é ignorado.
-- 3. public._migrar_impostos_legados(tipo do perfil) converte em despesa cada imposto de valor fixo, ainda não
--    migrado, dos perfis do tipo pedido, e marca migrado_em no mesmo comando. O perfil é o do imposto, ou o padrão
--    do usuário quando nulo.
--    - pago → paga, senão pendente; data = vencimento; mesma descrição e valor; forma de pagamento boleto;
--      categoria impostos-taxas (pessoal) ou impostos (empresarial); origem app.
--    - Recorre só o imposto que o gerador antigo recorria (recorrente, com periodicidade e próxima data). A despesa
--      herda a periodicidade, a próxima data e o dia do vencimento como âncora, e gera as próximas "a pagar". O
--      recorrente sem regra vira despesa simples, e as cópias já geradas (recorrente = false) também.
--    - Percentuais ficam só em impostos. Nenhuma linha de impostos é apagada, e a conversão só preenche
--      migrado_em.
-- 4. _gerar_recorrencias_impostos ignora o imposto migrado: agora quem recorre é a despesa.
-- 5. Esta migração converte os perfis pessoais. Os empresariais ficam para a fase 3, com a mesma função.
-- 6. Imposto fixo inserido depois num perfil pessoal (n8n, telas antigas) é convertido na inserção, porque a
--    tela de impostos não existe no modo pessoal. Se a conversão falhar, o imposto é gravado do mesmo jeito.
-- Teste: scripts/db/testes/66_categorias_impostos.privilegiado.sql.
--
-- Idempotente. Não apaga dados.
--
-- REVERSÃO:
--   DROP TRIGGER IF EXISTS converter_imposto_inserido ON public.impostos;
--   DROP FUNCTION IF EXISTS public.converter_imposto_inserido();
--   DROP TRIGGER IF EXISTS proteger_legado_imposto ON public.despesas;
--   DROP FUNCTION IF EXISTS public.proteger_legado_imposto();
--   DROP TRIGGER IF EXISTS renomear_categoria_nos_orcamentos ON public.categorias_personalizadas;
--   DROP TRIGGER IF EXISTS remover_categoria_dos_orcamentos ON public.categorias_personalizadas;
--   DROP FUNCTION IF EXISTS public.acompanhar_categoria_nos_orcamentos();
--   -- 1. Categorias. O ADD CONSTRAINT falha (23505) se o mesmo nome/tipo já existir em dois perfis do mesmo
--   --    usuário: renomeie ou apague uma das duas antes. O dashboard_id preenchido pelo backfill pode ficar.
--   DROP TRIGGER IF EXISTS ensure_categoria_dashboard_trigger ON public.categorias_personalizadas;
--   DROP FUNCTION IF EXISTS public.ensure_categoria_has_dashboard();
--   DROP FUNCTION IF EXISTS public._preencher_perfil_das_categorias();
--   DROP INDEX IF EXISTS public.categorias_personalizadas_sem_perfil_nome_tipo_key;
--   ALTER TABLE public.categorias_personalizadas DROP CONSTRAINT IF EXISTS categorias_personalizadas_perfil_nome_tipo_key;
--   ALTER TABLE public.categorias_personalizadas
--     ADD CONSTRAINT categorias_personalizadas_user_id_nome_tipo_key UNIQUE (user_id, nome, tipo);
--   -- 2. Conversão. Antes de voltar o gerador antigo, devolva ao imposto a próxima data da despesa convertida;
--   --    senão ele gera de novo os períodos que a despesa já gerou:
--   UPDATE public.impostos i SET proxima_data = d.proxima_data
--   FROM public.despesas d
--   WHERE d.legado_imposto_id = i.id AND d.recorrente AND i.recorrente AND d.proxima_data IS NOT NULL;
--   DROP FUNCTION IF EXISTS public._migrar_impostos_legados(text);
--   DROP FUNCTION IF EXISTS public._converter_imposto_legado(bigint, text);
--   -- As despesas convertidas (e as ocorrências que geraram) são dados do cliente e ficam. Apagá-las é decisão do
--   -- produto: DELETE FROM public.despesas WHERE legado_imposto_id IS NOT NULL; e só então
--   -- DROP INDEX IF EXISTS public.despesas_legado_imposto_id_key;
--   -- ALTER TABLE public.despesas DROP COLUMN IF EXISTS legado_imposto_id;
--   -- 3. Gerador de impostos: definição de 20261217120000_recorrencia_imposto_antecedencia.sql:
--   CREATE OR REPLACE FUNCTION public._gerar_recorrencias_impostos(p_user_id uuid)
--   RETURNS integer
--   LANGUAGE plpgsql
--   SECURITY DEFINER
--   SET search_path = public
--   AS $$
--   DECLARE
--     r record;
--     v_hoje date := public.hoje_brasil();
--     v_proxima date;
--     v_ancora integer;
--     v_limite date;
--     v_total integer := 0;
--     v_geradas integer;
--   BEGIN
--     FOR r IN
--       SELECT * FROM public.impostos
--       WHERE recorrente = true
--         AND proxima_data IS NOT NULL
--         AND tipo_recorrencia IS NOT NULL
--         AND (p_user_id IS NULL OR user_id = p_user_id)
--       ORDER BY proxima_data
--       FOR UPDATE SKIP LOCKED
--     LOOP
--       BEGIN
--         v_ancora := extract(day FROM r.vencimento)::integer;
--         -- hoje + 1 período (sem âncora): a obrigação seguinte só aparece quando estiver a até um período de hoje
--         v_limite := public.proxima_ocorrencia(v_hoje, r.tipo_recorrencia);
--         v_proxima := r.proxima_data;
--         v_geradas := 0;
--         WHILE v_proxima IS NOT NULL AND v_limite IS NOT NULL AND v_proxima <= v_limite AND v_geradas < 400 LOOP
--           INSERT INTO public.impostos (
--             user_id, dashboard_id, tipo, descricao, valor, valor_tipo, vencimento, pago, recorrente
--           ) VALUES (
--             r.user_id, r.dashboard_id, r.tipo, r.descricao, r.valor, r.valor_tipo, v_proxima, false, false
--           );
--           v_geradas := v_geradas + 1;
--           v_proxima := public.proxima_ocorrencia(v_proxima, r.tipo_recorrencia, v_ancora);
--         END LOOP;
--         IF v_geradas > 0 THEN
--           UPDATE public.impostos SET proxima_data = v_proxima WHERE id = r.id;
--         END IF;
--         v_total := v_total + v_geradas;
--       EXCEPTION WHEN OTHERS THEN
--         RAISE WARNING 'Recorrência de imposto % não processada: %', r.id, SQLERRM;
--       END;
--     END LOOP;
--     RETURN v_total;
--   END;
--   $$;
--   -- 4. Marca dos impostos migrados: só depois do gerador antigo, porque o atual lê a coluna. Sem ela, um imposto
--   --    recorrente cuja despesa convertida foi apagada volta a gerar cópias, e a conversão o converteria de novo.
--   ALTER TABLE public.impostos DROP COLUMN IF EXISTS migrado_em;
-- =============================================================================

-- 1. Categorias por perfil ---------------------------------------------------------------------------

-- Backfill idempotente: a categoria sem perfil vai para o perfil padrão do usuário. Fica sem perfil quando o
-- usuário não tem perfil padrão ou quando o padrão já tem uma categoria com o mesmo nome e tipo (só acontece ao
-- reaplicar, depois do único novo). Devolve quantas preencheu.
CREATE OR REPLACE FUNCTION public._preencher_perfil_das_categorias()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_preenchidas integer;
BEGIN
  UPDATE public.categorias_personalizadas c
  SET dashboard_id = p.id
  FROM (SELECT DISTINCT ON (d.user_id) d.user_id, d.id
        FROM public.user_dashboards d
        WHERE d.is_default
        ORDER BY d.user_id, d.created_at, d.id) p
  WHERE c.dashboard_id IS NULL
    AND p.user_id = c.user_id
    AND NOT EXISTS (SELECT 1 FROM public.categorias_personalizadas o
                    WHERE o.dashboard_id = p.id AND o.nome = c.nome AND o.tipo = c.tipo);
  GET DIAGNOSTICS v_preenchidas = ROW_COUNT;
  RETURN v_preenchidas;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._preencher_perfil_das_categorias() FROM PUBLIC, anon, authenticated;

SELECT public._preencher_perfil_das_categorias();

-- Mesmo padrão de ensure_meta_has_dashboard (20251023001150), sem criar perfil: só preenche o perfil nulo com o
-- padrão do usuário. Sem perfil padrão, a categoria fica sem perfil.
CREATE OR REPLACE FUNCTION public.ensure_categoria_has_dashboard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.dashboard_id IS NULL THEN
    SELECT id INTO NEW.dashboard_id
    FROM public.user_dashboards
    WHERE user_id = NEW.user_id
      AND is_default = true
    ORDER BY created_at, id
    LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ensure_categoria_dashboard_trigger ON public.categorias_personalizadas;
CREATE TRIGGER ensure_categoria_dashboard_trigger
  BEFORE INSERT ON public.categorias_personalizadas
  FOR EACH ROW EXECUTE FUNCTION public.ensure_categoria_has_dashboard();

ALTER TABLE public.categorias_personalizadas DROP CONSTRAINT IF EXISTS categorias_personalizadas_user_id_nome_tipo_key;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'public.categorias_personalizadas'::regclass
                   AND conname = 'categorias_personalizadas_perfil_nome_tipo_key') THEN
    ALTER TABLE public.categorias_personalizadas
      ADD CONSTRAINT categorias_personalizadas_perfil_nome_tipo_key UNIQUE (dashboard_id, nome, tipo);
  END IF;
END;
$$;

-- No único acima, perfil nulo não se compara: a linha sem perfil continua única por usuário, como antes.
CREATE UNIQUE INDEX IF NOT EXISTS categorias_personalizadas_sem_perfil_nome_tipo_key
  ON public.categorias_personalizadas (user_id, nome, tipo) WHERE dashboard_id IS NULL;

-- O orçamento guarda o nome da categoria (orcamentos.categoria_personalizada): renomear leva o limite junto e
-- remover apaga. Vale para qualquer caminho (app, n8n, excluir_dashboard). Só categorias de gasto, e só quando
-- não sobra outra categoria de gasto ativa com o mesmo nome no perfil (ex.: uma 'despesa' e uma 'ambos').
-- SECURITY INVOKER: quem pode alterar ou apagar a categoria pode o mesmo no próprio orçamento (apagar não pede
-- assinatura; renomear e desativar já pedem). Conveniência: se falhar, a categoria é gravada do mesmo jeito.
CREATE OR REPLACE FUNCTION public.acompanhar_categoria_nos_orcamentos()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_novo text;
BEGIN
  -- v_novo nulo = a categoria saiu (apagada ou desativada).
  IF TG_OP = 'UPDATE' THEN
    IF NOT OLD.ativo OR (NEW.nome = OLD.nome AND NEW.ativo) THEN
      RETURN NULL;
    END IF;
    IF NEW.ativo THEN
      v_novo := NEW.nome;
    END IF;
  END IF;
  IF OLD.tipo = 'receita' OR OLD.dashboard_id IS NULL THEN
    RETURN NULL;
  END IF;

  BEGIN
    IF EXISTS (SELECT 1 FROM public.categorias_personalizadas c
               WHERE c.dashboard_id = OLD.dashboard_id AND c.nome = OLD.nome AND c.id <> OLD.id
                 AND c.ativo AND c.tipo <> 'receita') THEN
      RETURN NULL;
    END IF;
    IF v_novo IS NULL THEN
      DELETE FROM public.orcamentos o
      WHERE o.dashboard_id = OLD.dashboard_id AND o.user_id = OLD.user_id AND o.categoria_personalizada = OLD.nome;
    ELSE
      -- Se já houver limite com o nome novo, ele vale e o antigo fica como está.
      UPDATE public.orcamentos o SET categoria_personalizada = v_novo
      WHERE o.dashboard_id = OLD.dashboard_id AND o.user_id = OLD.user_id AND o.categoria_personalizada = OLD.nome
        AND NOT EXISTS (SELECT 1 FROM public.orcamentos x
                        WHERE x.dashboard_id = o.dashboard_id AND x.categoria = o.categoria
                          AND x.categoria_personalizada = v_novo);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Orçamento da categoria % não atualizado: %', OLD.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS renomear_categoria_nos_orcamentos ON public.categorias_personalizadas;
CREATE TRIGGER renomear_categoria_nos_orcamentos
  AFTER UPDATE OF nome, ativo ON public.categorias_personalizadas
  FOR EACH ROW EXECUTE FUNCTION public.acompanhar_categoria_nos_orcamentos();

DROP TRIGGER IF EXISTS remover_categoria_dos_orcamentos ON public.categorias_personalizadas;
CREATE TRIGGER remover_categoria_dos_orcamentos
  AFTER DELETE ON public.categorias_personalizadas
  FOR EACH ROW EXECUTE FUNCTION public.acompanhar_categoria_nos_orcamentos();

-- 2. Marcas da conversão ------------------------------------------------------------------------------

ALTER TABLE public.impostos ADD COLUMN IF NOT EXISTS migrado_em timestamptz;

COMMENT ON COLUMN public.impostos.migrado_em IS
  'Quando o imposto virou despesa (_migrar_impostos_legados). Migrado não é convertido de novo nem gera cópias.';

ALTER TABLE public.despesas ADD COLUMN IF NOT EXISTS legado_imposto_id bigint;

COMMENT ON COLUMN public.despesas.legado_imposto_id IS
  'impostos.id de onde a despesa foi convertida ("Contas e Compromissos" antigas); nulo nas demais.';

CREATE UNIQUE INDEX IF NOT EXISTS despesas_legado_imposto_id_key
  ON public.despesas (legado_imposto_id) WHERE legado_imposto_id IS NOT NULL;

-- A marca é do backend: senão um cliente apontaria a própria despesa para o imposto de outra pessoa, que nunca
-- seria convertido. SECURITY INVOKER de propósito: current_user é o papel da API na escrita direta do cliente e
-- o dono das funções na conversão (SECURITY DEFINER), mesmo quando quem inseriu o imposto foi o cliente.
CREATE OR REPLACE FUNCTION public.proteger_legado_imposto()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF TG_OP = 'INSERT' THEN
      NEW.legado_imposto_id := NULL;
    ELSE
      NEW.legado_imposto_id := OLD.legado_imposto_id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS proteger_legado_imposto ON public.despesas;
CREATE TRIGGER proteger_legado_imposto
  BEFORE INSERT OR UPDATE ON public.despesas
  FOR EACH ROW EXECUTE FUNCTION public.proteger_legado_imposto();

-- 3. Conversão ---------------------------------------------------------------------------------------------

-- Converte um imposto em despesa, se ele for de valor fixo, ainda não migrado e de um perfil do tipo pedido. Os
-- gatilhos de despesas completam o resto: conta principal do perfil, competência e data de pagamento da paga.
-- Imposto cujo perfil não existe mais, ou é de outro usuário, fica de fora. O imposto convertido recebe
-- migrado_em no mesmo comando; já migrado não volta, nem quando o usuário apagou a despesa.
CREATE OR REPLACE FUNCTION public._converter_imposto_legado(p_imposto_id bigint, p_tipo_perfil text DEFAULT 'personal')
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_criadas integer;
BEGIN
  WITH convertidas AS (
    INSERT INTO public.despesas (
      user_id, dashboard_id, data, descricao, categoria, valor, forma_pagamento, status,
      recorrente, tipo_recorrencia, proxima_data, status_recorrencia, configuracao_recorrencia,
      origem, legado_imposto_id
    )
    SELECT i.user_id, d.id, i.vencimento, i.descricao,
           CASE WHEN p_tipo_perfil = 'personal' THEN 'impostos-taxas' ELSE 'impostos' END,
           i.valor, 'boleto',
           CASE WHEN coalesce(i.pago, false) THEN 'paga' ELSE 'pendente' END,
           r.recorre,
           CASE WHEN r.recorre THEN i.tipo_recorrencia END,
           CASE WHEN r.recorre THEN i.proxima_data END,
           CASE WHEN r.recorre THEN 'pendente' END,
           CASE WHEN r.recorre THEN jsonb_build_object('dia_ancora', extract(day FROM i.vencimento)::integer) END,
           'app', i.id
    FROM public.impostos i
    CROSS JOIN LATERAL (
      SELECT coalesce(i.dashboard_id,
                      (SELECT p.id FROM public.user_dashboards p
                       WHERE p.user_id = i.user_id AND p.is_default
                       ORDER BY p.created_at, p.id
                       LIMIT 1)) AS dashboard_id,
             -- como o gerador antigo: sem periodicidade ou sem próxima data, não recorre
             (coalesce(i.recorrente, false) AND i.tipo_recorrencia IS NOT NULL AND i.proxima_data IS NOT NULL) AS recorre
    ) r
    JOIN public.user_dashboards d ON d.id = r.dashboard_id AND d.user_id = i.user_id AND d.type = p_tipo_perfil
    WHERE i.id = p_imposto_id
      AND i.valor_tipo = 'fixo'
      AND i.migrado_em IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.despesas x WHERE x.legado_imposto_id = i.id AND x.user_id = i.user_id)
    ON CONFLICT (legado_imposto_id) WHERE legado_imposto_id IS NOT NULL DO NOTHING
    RETURNING legado_imposto_id, user_id
  )
  UPDATE public.impostos i
  SET migrado_em = now()
  FROM convertidas c
  WHERE i.id = c.legado_imposto_id AND i.user_id = c.user_id;
  GET DIAGNOSTICS v_criadas = ROW_COUNT;
  RETURN v_criadas > 0;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._converter_imposto_legado(bigint, text) FROM PUBLIC, anon, authenticated;

-- Lote: todos os impostos dos perfis do tipo pedido. Devolve quantas despesas criou.
CREATE OR REPLACE FUNCTION public._migrar_impostos_legados(p_tipo_perfil text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id bigint;
  v_criadas integer := 0;
BEGIN
  IF p_tipo_perfil IS NULL OR p_tipo_perfil NOT IN ('personal', 'business') THEN
    RAISE EXCEPTION 'Tipo de perfil inválido: %', p_tipo_perfil USING ERRCODE = '22023';
  END IF;

  FOR v_id IN SELECT i.id FROM public.impostos i
              WHERE i.valor_tipo = 'fixo' AND i.migrado_em IS NULL ORDER BY i.id LOOP
    IF public._converter_imposto_legado(v_id, p_tipo_perfil) THEN
      v_criadas := v_criadas + 1;
    END IF;
  END LOOP;
  RETURN v_criadas;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._migrar_impostos_legados(text) FROM PUBLIC, anon, authenticated;

-- Imposto inserido depois desta migração num perfil pessoal (n8n, telas antigas) vira despesa na hora. O insert
-- nunca é recusado: se a conversão falhar, o imposto fica em impostos com um aviso no log.
CREATE OR REPLACE FUNCTION public.converter_imposto_inserido()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public._converter_imposto_legado(NEW.id, 'personal');
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Imposto % não convertido em despesa: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS converter_imposto_inserido ON public.impostos;
CREATE TRIGGER converter_imposto_inserido
  AFTER INSERT ON public.impostos
  FOR EACH ROW EXECUTE FUNCTION public.converter_imposto_inserido();

-- 4. Gerador de impostos -----------------------------------------------------------------------------------

-- Corpo de 20261217120000_recorrencia_imposto_antecedencia.sql; só acrescenta a condição de ignorar o imposto
-- migrado.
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
      -- migrado para despesa (_migrar_impostos_legados): a despesa é que recorre, mesmo se o usuário a apagou
      AND migrado_em IS NULL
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

-- CREATE OR REPLACE mantém os privilégios; reafirmados como em 20260927120200 (só o backend).
REVOKE EXECUTE ON FUNCTION public._gerar_recorrencias_impostos(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._gerar_recorrencias_impostos(uuid) TO service_role;

-- 5. Conversão dos perfis pessoais ---------------------------------------------------------------------------

-- Imposto que já tem despesa convertida mas está sem a marca (reaplicação depois de uma reversão que manteve as
-- despesas e tirou a coluna) é marcado, para o gerador antigo não voltar a copiá-lo.
UPDATE public.impostos i
SET migrado_em = now()
WHERE i.migrado_em IS NULL
  AND EXISTS (SELECT 1 FROM public.despesas d WHERE d.legado_imposto_id = i.id AND d.user_id = i.user_id);

SELECT public._migrar_impostos_legados('personal');
