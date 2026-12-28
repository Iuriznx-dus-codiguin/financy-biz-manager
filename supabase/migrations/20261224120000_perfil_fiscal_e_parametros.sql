-- =============================================================================
-- Perfil fiscal, parâmetros fiscais, grupo da DRE e impostos das empresas (fase 3 — spec §10 e §11)
-- =============================================================================
-- 1. public.parametros_fiscais: todo valor fiscal usado pelo app (nada fica fixo no código), uma linha por chave e
--    vigência, com a fonte. Todos os usuários leem; só o admin (user_roles) grava. As sementes não sobrescrevem o
--    que o admin editou (ON CONFLICT DO NOTHING).
-- 2. public.perfil_fiscal: regime, anexo, atividade, UF e início da atividade de cada perfil empresarial. RLS do
--    dono com posse do perfil (escrita só em perfil 'business') + policies restritivas do paywall.
-- 3. categorias_personalizadas.grupo_dre (opcional): grupo da DRE, conferido pelo tipo da categoria como em
--    gruposPermitidos (_shared/categorias.ts). Insert sem o grupo (n8n, telas atuais) continua aceito.
-- 4. concluir_onboarding (redefine 20261222120200, mesma assinatura): aceita a chave opcional
--    perfil_fiscal { regime, anexo_simples?, atividade_mei?, uf?, inicio_atividade? }, só quando user_type é
--    'empresarial' (senão é ignorada). Fora da forma → 22023 antes de qualquer escrita. Grava no perfil padrão
--    quando ele é empresarial, sem sobrescrever o que já existe.
-- 5. Impostos de valor fixo dos perfis empresariais viram despesas, pela mesma função dos pessoais
--    (20261222120100): os existentes agora e os inseridos depois (n8n, telas antigas). Percentuais ficam só em
--    impostos, e nenhuma linha de impostos é apagada.
-- Teste: scripts/db/testes/68_fiscal.sql e 68_fiscal.privilegiado.sql.
--
-- Idempotente. Não apaga dados.
--
-- REVERSÃO (apaga os perfis fiscais, os parâmetros, inclusive os editados pelo admin, e os grupos da DRE):
--   -- 1. Impostos: a conversão volta a valer só para os perfis pessoais. As despesas já convertidas são dados do
--   --    cliente e ficam (os impostos continuam marcados em migrado_em).
--   CREATE OR REPLACE FUNCTION public.converter_imposto_inserido()
--   RETURNS trigger
--   LANGUAGE plpgsql
--   SECURITY DEFINER
--   SET search_path = public
--   AS $$
--   BEGIN
--     BEGIN
--       PERFORM public._converter_imposto_legado(NEW.id, 'personal');
--     EXCEPTION WHEN OTHERS THEN
--       RAISE WARNING 'Imposto % não convertido em despesa: %', NEW.id, SQLERRM;
--     END;
--     RETURN NULL;
--   END;
--   $$;
--   -- 2. Onboarding: reaplique a definição anterior (antes de apagar perfil_fiscal), rodando de novo o arquivo
--   --    idempotente 20261222120200_onboarding_tres_passos.sql.
--   -- 3. Tabelas e coluna:
--   DROP TABLE IF EXISTS public.perfil_fiscal;       -- leva gatilho e policies
--   DROP TABLE IF EXISTS public.parametros_fiscais;  -- leva gatilho e policies
--   ALTER TABLE public.categorias_personalizadas
--     DROP CONSTRAINT IF EXISTS categorias_personalizadas_grupo_dre_check;
--   ALTER TABLE public.categorias_personalizadas DROP COLUMN IF EXISTS grupo_dre;
-- =============================================================================

-- 1. Parâmetros fiscais ------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.parametros_fiscais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chave text NOT NULL CONSTRAINT parametros_fiscais_chave_check CHECK (chave ~ '^[a-z0-9_]+$'),
  vigencia_inicio date NOT NULL,
  vigencia_fim date,
  valor jsonb NOT NULL,
  fonte text NOT NULL CONSTRAINT parametros_fiscais_fonte_check
    CHECK (char_length(fonte) <= 500 AND char_length(btrim(fonte)) >= 1),
  provisorio boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT parametros_fiscais_vigencia_check CHECK (vigencia_fim IS NULL OR vigencia_fim >= vigencia_inicio),
  CONSTRAINT parametros_fiscais_chave_vigencia_key UNIQUE (chave, vigencia_inicio)
);

COMMENT ON TABLE public.parametros_fiscais IS
  'Valores fiscais por chave e vigência (teto e DAS do MEI, Simples, reforma, calendário). Escrita só do admin.';
COMMENT ON COLUMN public.parametros_fiscais.id IS 'Identificador da linha.';
COMMENT ON COLUMN public.parametros_fiscais.chave IS
  'Nome do parâmetro (ex.: das_mei); as chaves usadas pelo app estão em _shared/fiscal.ts.';
COMMENT ON COLUMN public.parametros_fiscais.vigencia_inicio IS 'Primeiro dia em que o valor vale.';
COMMENT ON COLUMN public.parametros_fiscais.vigencia_fim IS 'Último dia em que o valor vale (nulo = sem fim).';
COMMENT ON COLUMN public.parametros_fiscais.valor IS 'JSON na forma da chave (validarParametro em _shared/fiscal.ts).';
COMMENT ON COLUMN public.parametros_fiscais.fonte IS 'Lei, decreto ou critério de onde o valor saiu; aparece na tela.';
COMMENT ON COLUMN public.parametros_fiscais.provisorio IS 'Valor estimado, ainda sem a norma publicada.';
COMMENT ON COLUMN public.parametros_fiscais.created_at IS 'Quando a linha foi criada.';
COMMENT ON COLUMN public.parametros_fiscais.updated_at IS 'Última alteração.';

DROP TRIGGER IF EXISTS update_parametros_fiscais_updated_at ON public.parametros_fiscais;
CREATE TRIGGER update_parametros_fiscais_updated_at
  BEFORE UPDATE ON public.parametros_fiscais
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.parametros_fiscais ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Autenticados leem" ON public.parametros_fiscais;
CREATE POLICY "Autenticados leem" ON public.parametros_fiscais FOR SELECT TO authenticated USING (true);
DROP POLICY IF EXISTS "Admin gerencia" ON public.parametros_fiscais;
CREATE POLICY "Admin gerencia" ON public.parametros_fiscais FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Os privilégios padrão do schema dão tudo (até TRUNCATE) a anon e authenticated.
REVOKE ALL ON public.parametros_fiscais FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.parametros_fiscais TO authenticated;
GRANT ALL ON public.parametros_fiscais TO service_role;

-- Sementes (alíquotas em fração: 0.04 = 4%). Não sobrescrevem edição do admin.
INSERT INTO public.parametros_fiscais (chave, vigencia_inicio, vigencia_fim, valor, provisorio, fonte) VALUES
  ('mei_teto', '2018-01-01', NULL, '{"anual":81000,"tolerancia":0.2}',
   false,
   'LC 123/2006, art. 18-A, §§ 1º e 7º (redação da LC 155/2016)'),
  ('das_mei', '2026-01-01', '2026-12-31', '{"inss":81.05,"icms":1,"iss":5}',
   false,
   'Salário mínimo de R$ 1.621 (Decreto 12.797/2025): INSS de 5%, mais R$ 1 de ICMS e R$ 5 de ISS (LC 123/2006, art. 18-A, § 3º)'),
  ('das_mei', '2027-01-01', NULL, '{"inss":87.15,"icms":1,"iss":5}',
   true,
   'Salário mínimo de R$ 1.743 anunciado para 2027 (decreto ainda não publicado em 24/12/2026)'),
  ('simples_anexos', '2018-01-01', NULL, '{
    "I": [
      {"ate":180000,"aliquota":0.04,"deducao":0},
      {"ate":360000,"aliquota":0.073,"deducao":5940},
      {"ate":720000,"aliquota":0.095,"deducao":13860},
      {"ate":1800000,"aliquota":0.107,"deducao":22500},
      {"ate":3600000,"aliquota":0.143,"deducao":87300},
      {"ate":4800000,"aliquota":0.19,"deducao":378000}
    ],
    "II": [
      {"ate":180000,"aliquota":0.045,"deducao":0},
      {"ate":360000,"aliquota":0.078,"deducao":5940},
      {"ate":720000,"aliquota":0.1,"deducao":13860},
      {"ate":1800000,"aliquota":0.112,"deducao":22500},
      {"ate":3600000,"aliquota":0.147,"deducao":85500},
      {"ate":4800000,"aliquota":0.3,"deducao":720000}
    ],
    "III": [
      {"ate":180000,"aliquota":0.06,"deducao":0},
      {"ate":360000,"aliquota":0.112,"deducao":9360},
      {"ate":720000,"aliquota":0.135,"deducao":17640},
      {"ate":1800000,"aliquota":0.16,"deducao":35640},
      {"ate":3600000,"aliquota":0.21,"deducao":125640},
      {"ate":4800000,"aliquota":0.33,"deducao":648000}
    ],
    "IV": [
      {"ate":180000,"aliquota":0.045,"deducao":0},
      {"ate":360000,"aliquota":0.09,"deducao":8100},
      {"ate":720000,"aliquota":0.102,"deducao":12420},
      {"ate":1800000,"aliquota":0.14,"deducao":39780},
      {"ate":3600000,"aliquota":0.22,"deducao":183780},
      {"ate":4800000,"aliquota":0.33,"deducao":828000}
    ],
    "V": [
      {"ate":180000,"aliquota":0.155,"deducao":0},
      {"ate":360000,"aliquota":0.18,"deducao":4500},
      {"ate":720000,"aliquota":0.195,"deducao":9900},
      {"ate":1800000,"aliquota":0.205,"deducao":17100},
      {"ate":3600000,"aliquota":0.23,"deducao":62100},
      {"ate":4800000,"aliquota":0.305,"deducao":540000}
    ]
  }',
   false,
   'LC 123/2006, Anexos I a V (redação da LC 155/2016)'),
  ('fator_r', '2018-01-01', NULL, '{"meta":0.28}',
   false,
   'LC 123/2006, art. 18, §§ 5º-J e 5º-M'),
  ('dividendos_retencao', '2026-01-01', NULL, '{"limite_mensal":50000,"aliquota":0.10}',
   false,
   'Lei 15.270/2025 (retenção de 10% sobre lucros e dividendos acima de R$ 50 mil por mês, de uma mesma empresa a uma mesma pessoa física)'),
  ('calendario_fiscal', '2018-01-01', NULL, '{
    "mei": [
      {"chave":"das-mei","nome":"DAS-MEI","periodicidade":"mensal","dia":20,"pagamento":true},
      {"chave":"dasn-simei","nome":"DASN-SIMEI","periodicidade":"anual","dia":31,"mes":5,"pagamento":false}
    ],
    "simples": [
      {"chave":"das","nome":"DAS do Simples","periodicidade":"mensal","dia":20,"pagamento":true},
      {"chave":"defis","nome":"DEFIS","periodicidade":"anual","dia":31,"mes":3,"pagamento":false}
    ],
    "presumido": [],
    "real": []
  }',
   false,
   'Resolução CGSN 140/2018 (DAS no dia 20; DASN-SIMEI até 31/05; DEFIS até 31/03)'),
  ('reforma_aliquotas', '2026-01-01', '2026-12-31', '{"cbs":0.009,"ibs":0.001,"marco":"Ano de teste: CBS de 0,9% e IBS de 0,1% destacados na nota, sem recolhimento para quem cumpre as obrigações acessórias."}',
   false,
   'LC 214/2025 (ano de teste)'),
  ('reforma_aliquotas', '2027-01-01', '2027-12-31', '{"cbs":0.104,"ibs":0.001,"marco":"A CBS substitui PIS e Cofins; o IBS segue em 0,1% de teste."}',
   false,
   'Resolução do Senado nº 61/2026 (referência de 10,5% menos 0,1 ponto do IBS de teste)'),
  ('reforma_aliquotas', '2028-01-01', '2028-12-31', '{"cbs":0.104,"ibs":0.001,"marco":"Mesmas regras de 2027; a CBS é fixada a cada ano."}',
   true,
   'Estimativa: repete 2027'),
  ('reforma_aliquotas', '2029-01-01', '2029-12-31', '{"cbs":0.105,"ibs":0.016,"marco":"ICMS e ISS caem 10% e o IBS começa a subir."}',
   true,
   'Estimativa: CBS de referência de 2027 e IBS de referência de 16% (trava de 26,5% da LC 214/2025 menos a CBS)'),
  ('reforma_aliquotas', '2030-01-01', '2030-12-31', '{"cbs":0.105,"ibs":0.032,"marco":"ICMS e ISS caem 20%."}',
   true,
   'Estimativa: CBS de referência de 2027 e IBS de referência de 16% (trava de 26,5% da LC 214/2025 menos a CBS)'),
  ('reforma_aliquotas', '2031-01-01', '2031-12-31', '{"cbs":0.105,"ibs":0.048,"marco":"ICMS e ISS caem 30%."}',
   true,
   'Estimativa: CBS de referência de 2027 e IBS de referência de 16% (trava de 26,5% da LC 214/2025 menos a CBS)'),
  ('reforma_aliquotas', '2032-01-01', '2032-12-31', '{"cbs":0.105,"ibs":0.064,"marco":"ICMS e ISS caem 40%."}',
   true,
   'Estimativa: CBS de referência de 2027 e IBS de referência de 16% (trava de 26,5% da LC 214/2025 menos a CBS)'),
  ('reforma_aliquotas', '2033-01-01', NULL, '{"cbs":0.105,"ibs":0.16,"marco":"ICMS e ISS acabam; IBS e CBS integrais."}',
   true,
   'Estimativa: CBS de referência de 2027 e IBS de referência de 16% (trava de 26,5% da LC 214/2025 menos a CBS)')
ON CONFLICT (chave, vigencia_inicio) DO NOTHING;

-- 2. Perfil fiscal -----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.perfil_fiscal (
  dashboard_id uuid PRIMARY KEY REFERENCES public.user_dashboards (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  regime text NOT NULL CONSTRAINT perfil_fiscal_regime_check
    CHECK (regime IN ('mei', 'simples', 'presumido', 'real')),
  anexo_simples text CONSTRAINT perfil_fiscal_anexo_check CHECK (anexo_simples IN ('I', 'II', 'III', 'IV', 'V')),
  atividade_mei text CONSTRAINT perfil_fiscal_atividade_check
    CHECK (atividade_mei IN ('comercio_industria', 'servicos', 'ambos')),
  uf text CONSTRAINT perfil_fiscal_uf_check CHECK (uf ~ '^[A-Z]{2}$'),
  inicio_atividade date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT perfil_fiscal_anexo_so_no_simples_check CHECK (anexo_simples IS NULL OR regime = 'simples'),
  CONSTRAINT perfil_fiscal_atividade_so_no_mei_check CHECK (atividade_mei IS NULL OR regime = 'mei')
);

COMMENT ON TABLE public.perfil_fiscal IS 'Dados fiscais de um perfil empresarial (no máximo um por perfil).';
COMMENT ON COLUMN public.perfil_fiscal.dashboard_id IS 'Perfil empresarial (user_dashboards.type = ''business'').';
COMMENT ON COLUMN public.perfil_fiscal.user_id IS 'Dono do perfil.';
COMMENT ON COLUMN public.perfil_fiscal.regime IS 'Regime tributário: mei, simples, presumido ou real.';
COMMENT ON COLUMN public.perfil_fiscal.anexo_simples IS 'Anexo do Simples Nacional (I a V); só no regime simples.';
COMMENT ON COLUMN public.perfil_fiscal.atividade_mei IS 'Atividade do MEI (define ICMS e ISS no DAS); só no regime mei.';
COMMENT ON COLUMN public.perfil_fiscal.uf IS 'Sigla do estado, em maiúsculas.';
COMMENT ON COLUMN public.perfil_fiscal.inicio_atividade IS 'Abertura da empresa (teto proporcional do MEI).';
COMMENT ON COLUMN public.perfil_fiscal.created_at IS 'Quando a linha foi criada.';
COMMENT ON COLUMN public.perfil_fiscal.updated_at IS 'Última alteração.';

CREATE INDEX IF NOT EXISTS idx_perfil_fiscal_user ON public.perfil_fiscal (user_id);

DROP TRIGGER IF EXISTS update_perfil_fiscal_updated_at ON public.perfil_fiscal;
CREATE TRIGGER update_perfil_fiscal_updated_at
  BEFORE UPDATE ON public.perfil_fiscal
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.perfil_fiscal ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_dono constant text := 'auth.uid() = user_id AND public.user_has_dashboard_access(auth.uid(), dashboard_id)';
  v_empresa constant text := ' AND EXISTS (SELECT 1 FROM public.user_dashboards d
    WHERE d.id = perfil_fiscal.dashboard_id AND d.type = ''business'')';
BEGIN
  DROP POLICY IF EXISTS "Dono vê" ON public.perfil_fiscal;
  EXECUTE format('CREATE POLICY "Dono vê" ON public.perfil_fiscal FOR SELECT TO authenticated USING (%s)', v_dono);
  DROP POLICY IF EXISTS "Dono cria" ON public.perfil_fiscal;
  EXECUTE format('CREATE POLICY "Dono cria" ON public.perfil_fiscal FOR INSERT TO authenticated WITH CHECK (%s)',
                 v_dono || v_empresa);
  DROP POLICY IF EXISTS "Dono altera" ON public.perfil_fiscal;
  EXECUTE format(
    'CREATE POLICY "Dono altera" ON public.perfil_fiscal FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
    v_dono, v_dono || v_empresa);
  DROP POLICY IF EXISTS "Dono apaga" ON public.perfil_fiscal;
  EXECUTE format('CREATE POLICY "Dono apaga" ON public.perfil_fiscal FOR DELETE TO authenticated USING (%s)', v_dono);
END;
$$;

-- Paywall: iguais às de contas_financeiras (20261217120100_contas_e_lancamentos.sql).
DROP POLICY IF EXISTS "Assinatura ativa para inserir" ON public.perfil_fiscal;
CREATE POLICY "Assinatura ativa para inserir" ON public.perfil_fiscal AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.minha_assinatura_ativa()));
DROP POLICY IF EXISTS "Assinatura ativa para alterar" ON public.perfil_fiscal;
CREATE POLICY "Assinatura ativa para alterar" ON public.perfil_fiscal AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.minha_assinatura_ativa()))
  WITH CHECK ((SELECT public.minha_assinatura_ativa()));

REVOKE ALL ON public.perfil_fiscal FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.perfil_fiscal TO authenticated;
GRANT ALL ON public.perfil_fiscal TO service_role;

-- 3. Grupo da DRE nas categorias personalizadas -----------------------------------------------------

ALTER TABLE public.categorias_personalizadas ADD COLUMN IF NOT EXISTS grupo_dre text;

COMMENT ON COLUMN public.categorias_personalizadas.grupo_dre IS
  'Grupo da DRE (só perfil empresarial); nulo = padrão do tipo (receita bruta ou administrativas).';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conrelid = 'public.categorias_personalizadas'::regclass
                   AND conname = 'categorias_personalizadas_grupo_dre_check') THEN
    ALTER TABLE public.categorias_personalizadas
      ADD CONSTRAINT categorias_personalizadas_grupo_dre_check CHECK (
        grupo_dre IS NULL
        OR (tipo = 'receita' AND grupo_dre IN ('receita_bruta', 'financeiro', 'abaixo_da_linha'))
        OR (tipo IN ('despesa', 'ambos') AND grupo_dre IN (
              'impostos_vendas', 'custos_variaveis', 'pessoal', 'pro_labore', 'ocupacao', 'administrativas',
              'marketing', 'financeiro', 'irpj_csll', 'abaixo_da_linha')));
  END IF;
END;
$$;

-- 4. Onboarding com o perfil fiscal ------------------------------------------------------------------

-- Corpo de 20261222120200_onboarding_tres_passos.sql; acrescenta só o perfil fiscal (leitura, validação e gravação).
CREATE OR REPLACE FUNCTION public.concluir_onboarding(p_dados jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_tipo_usuario text := coalesce(nullif(p_dados ->> 'user_type', ''), 'pessoal');
  v_tipo_dashboard text;
  v_nome_preferido text := left(nullif(trim(p_dados ->> 'nome_preferido'), ''), 120);
  v_nome_empresa text := left(nullif(trim(p_dados ->> 'nome_empresa'), ''), 120);
  v_nome_dashboard text;
  v_telefone text := nullif(trim(p_dados ->> 'whatsapp'), '');
  v_dashboard uuid;
  v_dashboard_vazio boolean;
  v_gasto jsonb;
  v_valor numeric;
  v_meses integer;
  v_valor_meta numeric;
  v_hoje date := public.hoje_brasil();
  v_prazo date;
  v_saldo_conta numeric;
  v_saldo_carteira numeric;
  v_cartao jsonb := nullif(p_dados -> 'cartao', 'null'::jsonb);
  v_cartao_nome text;
  v_cartao_limite numeric;
  v_dia_fechamento numeric;
  v_dia_vencimento numeric;
  v_principal uuid;
  v_fiscal jsonb := nullif(p_dados -> 'perfil_fiscal', 'null'::jsonb);
  v_regime text;
  v_anexo text;
  v_atividade text;
  v_uf text;
  v_inicio_atividade date;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Não autenticado' USING ERRCODE = '42501';
  END IF;
  IF v_tipo_usuario NOT IN ('pessoal', 'empresarial') THEN
    RAISE EXCEPTION 'Tipo de usuário inválido' USING ERRCODE = '22023';
  END IF;

  -- Idempotente: concluir de novo não duplica gastos nem metas.
  IF EXISTS (SELECT 1 FROM public.onboarding_data WHERE user_id = v_uid) THEN
    SELECT id INTO v_dashboard FROM public.user_dashboards WHERE user_id = v_uid AND is_default LIMIT 1;
    RETURN jsonb_build_object('dashboard_id', v_dashboard, 'ja_concluido', true);
  END IF;

  -- O tipo numeric aceita "NaN" e "Infinity": o saldo da conta principal ficaria inutilizável.
  v_saldo_conta := (p_dados ->> 'saldo_conta')::numeric;
  v_saldo_carteira := (p_dados ->> 'saldo_carteira')::numeric;
  IF v_saldo_conta IN ('NaN', 'Infinity', '-Infinity') OR v_saldo_carteira IN ('NaN', 'Infinity', '-Infinity') THEN
    RAISE EXCEPTION 'Saldo inválido.' USING ERRCODE = '22023';
  END IF;

  -- Cartão opcional (mesmas regras da tela) e prazo do objetivo: recusados antes de qualquer escrita.
  IF v_cartao IS NOT NULL THEN
    IF jsonb_typeof(v_cartao) <> 'object' THEN
      RAISE EXCEPTION 'Dados do cartão inválidos.' USING ERRCODE = '22023';
    END IF;
    v_cartao_nome := btrim(coalesce(v_cartao ->> 'nome', ''));
    IF char_length(v_cartao_nome) NOT BETWEEN 1 AND 60 THEN
      RAISE EXCEPTION 'Informe o nome do cartão, com até 60 caracteres.' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_cartao -> 'limite') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Informe o limite do cartão, de 0 a 99.999.999.' USING ERRCODE = '22023';
    END IF;
    v_cartao_limite := (v_cartao ->> 'limite')::numeric;
    IF v_cartao_limite NOT BETWEEN 0 AND 99999999 THEN
      RAISE EXCEPTION 'Informe o limite do cartão, de 0 a 99.999.999.' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_cartao -> 'dia_fechamento') IS DISTINCT FROM 'number'
       OR jsonb_typeof(v_cartao -> 'dia_vencimento') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Informe os dias de fechamento e vencimento, de 1 a 31.' USING ERRCODE = '22023';
    END IF;
    v_dia_fechamento := (v_cartao ->> 'dia_fechamento')::numeric;
    v_dia_vencimento := (v_cartao ->> 'dia_vencimento')::numeric;
    IF v_dia_fechamento NOT BETWEEN 1 AND 31 OR v_dia_fechamento <> trunc(v_dia_fechamento)
       OR v_dia_vencimento NOT BETWEEN 1 AND 31 OR v_dia_vencimento <> trunc(v_dia_vencimento) THEN
      RAISE EXCEPTION 'Informe os dias de fechamento e vencimento, de 1 a 31.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF nullif(p_dados ->> 'prazo', '') IS NOT NULL THEN
    BEGIN
      IF p_dados ->> 'prazo' !~ '^\d{4}-\d{2}-\d{2}$' THEN
        RAISE EXCEPTION 'Prazo do objetivo inválido.' USING ERRCODE = '22023';
      END IF;
      v_prazo := (p_dados ->> 'prazo')::date;
    EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
      RAISE EXCEPTION 'Prazo do objetivo inválido.' USING ERRCODE = '22023';
    END;
  END IF;

  -- Perfil fiscal opcional, só no empresarial: fora da forma, é recusado antes de qualquer escrita.
  IF v_tipo_usuario <> 'empresarial' THEN
    v_fiscal := NULL;
  END IF;
  IF v_fiscal IS NOT NULL THEN
    IF jsonb_typeof(v_fiscal) <> 'object' THEN
      RAISE EXCEPTION 'Perfil fiscal inválido.' USING ERRCODE = '22023';
    END IF;
    v_regime := v_fiscal ->> 'regime';
    v_anexo := nullif(v_fiscal ->> 'anexo_simples', '');
    v_atividade := nullif(v_fiscal ->> 'atividade_mei', '');
    v_uf := nullif(v_fiscal ->> 'uf', '');
    IF v_regime IS NULL OR v_regime NOT IN ('mei', 'simples', 'presumido', 'real') THEN
      RAISE EXCEPTION 'Regime tributário inválido.' USING ERRCODE = '22023';
    END IF;
    IF v_anexo IS NOT NULL AND (v_regime <> 'simples' OR v_anexo NOT IN ('I', 'II', 'III', 'IV', 'V')) THEN
      RAISE EXCEPTION 'Anexo do Simples inválido.' USING ERRCODE = '22023';
    END IF;
    IF v_atividade IS NOT NULL
       AND (v_regime <> 'mei' OR v_atividade NOT IN ('comercio_industria', 'servicos', 'ambos')) THEN
      RAISE EXCEPTION 'Atividade do MEI inválida.' USING ERRCODE = '22023';
    END IF;
    IF v_uf IS NOT NULL AND v_uf !~ '^[A-Z]{2}$' THEN
      RAISE EXCEPTION 'UF inválida.' USING ERRCODE = '22023';
    END IF;
    IF nullif(v_fiscal ->> 'inicio_atividade', '') IS NOT NULL THEN
      BEGIN
        IF v_fiscal ->> 'inicio_atividade' !~ '^\d{4}-\d{2}-\d{2}$' THEN
          RAISE EXCEPTION 'Data de início da atividade inválida.' USING ERRCODE = '22023';
        END IF;
        v_inicio_atividade := (v_fiscal ->> 'inicio_atividade')::date;
      EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN
        RAISE EXCEPTION 'Data de início da atividade inválida.' USING ERRCODE = '22023';
      END;
    END IF;
  END IF;

  v_tipo_dashboard := CASE WHEN v_tipo_usuario = 'empresarial' THEN 'business' ELSE 'personal' END;
  v_nome_dashboard := coalesce(CASE WHEN v_tipo_usuario = 'empresarial' THEN v_nome_empresa END,
                               v_nome_preferido, 'Perfil Principal');

  PERFORM pg_advisory_xact_lock(hashtext('user_dashboards:' || v_uid::text));
  SELECT id INTO v_dashboard FROM public.user_dashboards WHERE user_id = v_uid AND is_default LIMIT 1;

  IF v_dashboard IS NULL THEN
    INSERT INTO public.user_dashboards (user_id, name, type, is_default)
    VALUES (v_uid, v_nome_dashboard, v_tipo_dashboard, true)
    RETURNING id INTO v_dashboard;
  ELSE
    -- O app cria um dashboard padrão ao entrar, antes do onboarding. Enquanto ele está vazio,
    -- assume o tipo e o nome escolhidos aqui (antes todo usuário PF ficava com dashboard PJ).
    v_dashboard_vazio := NOT EXISTS (SELECT 1 FROM public.receitas WHERE dashboard_id = v_dashboard)
      AND NOT EXISTS (SELECT 1 FROM public.despesas WHERE dashboard_id = v_dashboard)
      AND NOT EXISTS (SELECT 1 FROM public.impostos WHERE dashboard_id = v_dashboard)
      AND NOT EXISTS (SELECT 1 FROM public.metas WHERE dashboard_id = v_dashboard)
      AND NOT EXISTS (SELECT 1 FROM public.equipe_membros WHERE dashboard_id = v_dashboard);
    IF v_dashboard_vazio THEN
      UPDATE public.user_dashboards
      SET type = v_tipo_dashboard,
          name = CASE WHEN EXISTS (SELECT 1 FROM public.user_dashboards
                                   WHERE user_id = v_uid AND name = v_nome_dashboard AND id <> v_dashboard)
                      THEN name ELSE v_nome_dashboard END
      WHERE id = v_dashboard;
    ELSIF v_tipo_usuario = 'empresarial' AND v_nome_empresa IS NOT NULL THEN
      UPDATE public.user_dashboards SET name = v_nome_empresa
      WHERE id = v_dashboard
        AND NOT EXISTS (SELECT 1 FROM public.user_dashboards WHERE user_id = v_uid AND name = v_nome_empresa AND id <> v_dashboard);
    END IF;
  END IF;

  -- Perfil fiscal no perfil padrão, só se ele é empresarial (um perfil pessoal já em uso continua pessoal).
  IF v_fiscal IS NOT NULL THEN
    INSERT INTO public.perfil_fiscal (
      dashboard_id, user_id, regime, anexo_simples, atividade_mei, uf, inicio_atividade
    )
    SELECT d.id, v_uid, v_regime, v_anexo, v_atividade, v_uf, v_inicio_atividade
    FROM public.user_dashboards d
    WHERE d.id = v_dashboard AND d.user_id = v_uid AND d.type = 'business'
    ON CONFLICT (dashboard_id) DO NOTHING;
  END IF;

  IF v_telefone IS NOT NULL THEN
    BEGIN
      UPDATE public.profiles
      SET telefone = v_telefone,
          nome_completo = coalesce(v_nome_preferido, nome_completo)
      WHERE id = v_uid;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'Este número de telefone já está cadastrado' USING ERRCODE = '23505';
    END;
  END IF;

  INSERT INTO public.onboarding_data (
    user_id, user_type, how_did_you_know, salary_range, revenue_range, nome_preferido, termos_aceitos,
    saldo_conta, saldo_carteira, dividas_atuais, receita_extra
  ) VALUES (
    v_uid, v_tipo_usuario, nullif(p_dados ->> 'how_did_you_know', ''), nullif(p_dados ->> 'salary_range', ''),
    nullif(p_dados ->> 'revenue_range', ''), v_nome_preferido, coalesce((p_dados ->> 'termos_aceitos')::boolean, false),
    v_saldo_conta, v_saldo_carteira,
    (p_dados ->> 'dividas_atuais')::numeric, (p_dados ->> 'receita_mensal')::numeric
  );

  -- Conta principal do perfil padrão (criada pelo gatilho do perfil): recebe o saldo de hoje. Sem saldo no corpo,
  -- fica como está.
  SELECT id INTO v_principal FROM public.contas_financeiras
  WHERE dashboard_id = v_dashboard AND user_id = v_uid AND principal;
  IF v_saldo_conta IS NOT NULL OR v_saldo_carteira IS NOT NULL THEN
    UPDATE public.contas_financeiras
    SET saldo_inicial = round(coalesce(v_saldo_conta, 0) + coalesce(v_saldo_carteira, 0), 2),
        data_saldo_inicial = v_hoje
    WHERE id = v_principal;
  END IF;

  -- O cartão é criado aqui porque o paywall recusa o insert direto antes do pagamento (não há limite de contas).
  IF v_cartao IS NOT NULL THEN
    INSERT INTO public.contas_financeiras (
      user_id, dashboard_id, nome, tipo, limite, dia_fechamento, dia_vencimento, conta_pagamento_id
    ) VALUES (
      v_uid, v_dashboard, v_cartao_nome, 'cartao_credito', round(v_cartao_limite, 2), v_dia_fechamento,
      v_dia_vencimento, v_principal
    );
  END IF;

  IF jsonb_typeof(p_dados -> 'gastos_iniciais') = 'array' THEN
    FOR v_gasto IN SELECT value FROM jsonb_array_elements(p_dados -> 'gastos_iniciais') LIMIT 50 LOOP
      v_valor := nullif(v_gasto ->> 'valor_mensal', '')::numeric;
      CONTINUE WHEN v_valor IS NULL OR v_valor <= 0 OR v_valor > 99999999
                 OR nullif(trim(v_gasto ->> 'descricao'), '') IS NULL;
      INSERT INTO public.despesas (user_id, dashboard_id, data, valor, descricao, categoria, forma_pagamento, fornecedor)
      VALUES (v_uid, v_dashboard, v_hoje, round(v_valor, 2), left(trim(v_gasto ->> 'descricao'), 200),
              coalesce(nullif(v_gasto ->> 'categoria', ''), 'outros'),
              coalesce(nullif(v_gasto ->> 'forma_pagamento', ''), 'pix'), '');
    END LOOP;
  END IF;

  v_valor_meta := nullif(p_dados ->> 'valor_meta', '')::numeric;
  IF nullif(trim(p_dados ->> 'meta_financeira'), '') IS NOT NULL AND v_valor_meta > 0 THEN
    v_meses := CASE p_dados ->> 'prazo_meta'
      WHEN '3-meses' THEN 3 WHEN '6-meses' THEN 6 WHEN '1-ano' THEN 12 WHEN '2-anos' THEN 24 WHEN '5-anos' THEN 60
      ELSE 12 END;
    INSERT INTO public.metas (user_id, dashboard_id, titulo, categoria, valor_meta, valor_atual, prazo, progresso, status)
    VALUES (v_uid, v_dashboard, left(trim(p_dados ->> 'meta_financeira'), 200), 'Financeira', round(v_valor_meta, 2), 0,
            coalesce(v_prazo, (v_hoje + make_interval(months => v_meses))::date), 0, 'em_andamento');
  END IF;

  RETURN jsonb_build_object('dashboard_id', v_dashboard, 'ja_concluido', false);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.concluir_onboarding(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.concluir_onboarding(jsonb) TO authenticated, service_role;

-- 5. Impostos das empresas ----------------------------------------------------------------------------

-- Redefine a de 20261222120100 (o gatilho já existe): tenta o perfil pessoal e depois o empresarial (cada chamada
-- só converte o imposto do seu tipo de perfil). O insert nunca é recusado.
CREATE OR REPLACE FUNCTION public.converter_imposto_inserido()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public._converter_imposto_legado(NEW.id, 'personal');
    PERFORM public._converter_imposto_legado(NEW.id, 'business');
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Imposto % não convertido em despesa: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

SELECT public._migrar_impostos_legados('business');
