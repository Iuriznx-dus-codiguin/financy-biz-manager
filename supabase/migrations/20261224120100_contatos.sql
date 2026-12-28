-- =============================================================================
-- Clientes e fornecedores (fase 3 — spec §10 e §11)
-- =============================================================================
-- 1. public.normalizar_nome: a mesma regra de normalizarNome (_shared/contatos.ts), para comparar nomes.
-- 2. public.contatos: clientes e fornecedores do perfil, únicos pelo nome normalizado. RLS do dono com posse do
--    perfil + policies restritivas do paywall.
-- 3. receitas.contato_id e despesas.contato_id (opcionais; excluir o contato só tira o vínculo).
-- 4. vincular_contato_trigger: nos perfis empresariais, liga o lançamento ao contato pelo texto de cliente ou
--    fornecedor, criando-o se preciso. Vale para qualquer insert (app, functions, n8n) e nunca recusa o lançamento.
-- 5. Backfill: os nomes já lançados nos perfis empresariais viram contatos e os lançamentos são ligados.
-- Teste: scripts/db/testes/69_contatos.sql e 69_contatos.privilegiado.sql.
--
-- Idempotente. Não apaga dados; o texto de cliente e fornecedor não é alterado.
--
-- REVERSÃO (apaga os contatos e os vínculos; o texto dos lançamentos fica):
--   DROP TRIGGER IF EXISTS vincular_contato_trigger ON public.receitas;
--   DROP TRIGGER IF EXISTS vincular_contato_trigger ON public.despesas;
--   DROP FUNCTION IF EXISTS public.vincular_contato();
--   DROP FUNCTION IF EXISTS public._backfill_contatos();
--   ALTER TABLE public.receitas DROP COLUMN IF EXISTS contato_id;   -- leva o índice
--   ALTER TABLE public.despesas DROP COLUMN IF EXISTS contato_id;   -- leva o índice
--   DROP TABLE IF EXISTS public.contatos;                           -- leva gatilhos e policies
--   DROP FUNCTION IF EXISTS public.preencher_contato();
--   DROP FUNCTION IF EXISTS public.normalizar_nome(text);
--   DROP FUNCTION IF EXISTS public.aparar_nome(text);
-- =============================================================================

-- 1. Nomes -------------------------------------------------------------------------------------
-- A classe de espaços é a do \s do JavaScript (inclui o espaço não separável, U+00A0).

CREATE OR REPLACE FUNCTION public.aparar_nome(p_nome text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT regexp_replace(p_nome,
    '^[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$',
    '', 'g');
$$;

COMMENT ON FUNCTION public.aparar_nome(text) IS 'Tira os espaços (de qualquer tipo) das pontas do nome.';

-- Sem acento (decompõe e tira as marcas combinantes), em minúsculas, com espaços únicos; NULL quando vazio.
CREATE OR REPLACE FUNCTION public.normalizar_nome(p_nome text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT nullif(btrim(regexp_replace(
    lower(regexp_replace(normalize(p_nome, NFD), '[\u0300-\u036f]', '', 'g')),
    '[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+', ' ', 'g')), '');
$$;

COMMENT ON FUNCTION public.normalizar_nome(text) IS
  'Nome para comparação, como normalizarNome em _shared/contatos.ts (NULL quando vazio).';

-- 2. Contatos ----------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.contatos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  dashboard_id uuid NOT NULL REFERENCES public.user_dashboards (id) ON DELETE CASCADE,
  nome text NOT NULL CONSTRAINT contatos_nome_check
    CHECK (char_length(nome) BETWEEN 1 AND 120 AND nome = public.aparar_nome(nome)),
  nome_normalizado text NOT NULL,
  tipo text NOT NULL DEFAULT 'cliente' CONSTRAINT contatos_tipo_check
    CHECK (tipo IN ('cliente', 'fornecedor', 'ambos')),
  documento text CONSTRAINT contatos_documento_check CHECK (char_length(documento) <= 20),
  email text CONSTRAINT contatos_email_check CHECK (char_length(email) <= 120),
  telefone text CONSTRAINT contatos_telefone_check CHECK (char_length(telefone) <= 20),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT contatos_perfil_nome_key UNIQUE (dashboard_id, nome_normalizado)
);

COMMENT ON TABLE public.contatos IS
  'Clientes e fornecedores do perfil. Nos empresariais, criados também pelo nome digitado no lançamento.';
COMMENT ON COLUMN public.contatos.id IS 'Identificador do contato.';
COMMENT ON COLUMN public.contatos.user_id IS 'Dono.';
COMMENT ON COLUMN public.contatos.dashboard_id IS 'Perfil do contato.';
COMMENT ON COLUMN public.contatos.nome IS 'Nome como aparece na tela, sem espaços nas pontas.';
COMMENT ON COLUMN public.contatos.nome_normalizado IS 'Preenchido por gatilho (normalizar_nome); único no perfil.';
COMMENT ON COLUMN public.contatos.tipo IS 'cliente, fornecedor ou ambos.';
COMMENT ON COLUMN public.contatos.documento IS 'CPF ou CNPJ.';
COMMENT ON COLUMN public.contatos.email IS 'E-mail.';
COMMENT ON COLUMN public.contatos.telefone IS 'Telefone.';
COMMENT ON COLUMN public.contatos.created_at IS 'Quando o contato foi criado.';
COMMENT ON COLUMN public.contatos.updated_at IS 'Última alteração.';

CREATE INDEX IF NOT EXISTS idx_contatos_user ON public.contatos (user_id);

CREATE OR REPLACE FUNCTION public.preencher_contato()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.nome := public.aparar_nome(NEW.nome);
  NEW.nome_normalizado := public.normalizar_nome(NEW.nome);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS preencher_contato ON public.contatos;
CREATE TRIGGER preencher_contato
  BEFORE INSERT OR UPDATE ON public.contatos
  FOR EACH ROW EXECUTE FUNCTION public.preencher_contato();

DROP TRIGGER IF EXISTS update_contatos_updated_at ON public.contatos;
CREATE TRIGGER update_contatos_updated_at
  BEFORE UPDATE ON public.contatos
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.contatos ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  v_dono constant text := 'auth.uid() = user_id AND public.user_has_dashboard_access(auth.uid(), dashboard_id)';
BEGIN
  DROP POLICY IF EXISTS "Dono vê" ON public.contatos;
  EXECUTE format('CREATE POLICY "Dono vê" ON public.contatos FOR SELECT TO authenticated USING (%s)', v_dono);
  DROP POLICY IF EXISTS "Dono cria" ON public.contatos;
  EXECUTE format('CREATE POLICY "Dono cria" ON public.contatos FOR INSERT TO authenticated WITH CHECK (%s)', v_dono);
  DROP POLICY IF EXISTS "Dono altera" ON public.contatos;
  EXECUTE format('CREATE POLICY "Dono altera" ON public.contatos FOR UPDATE TO authenticated USING (%s) WITH CHECK (%s)',
                 v_dono, v_dono);
  DROP POLICY IF EXISTS "Dono apaga" ON public.contatos;
  EXECUTE format('CREATE POLICY "Dono apaga" ON public.contatos FOR DELETE TO authenticated USING (%s)', v_dono);
END;
$$;

-- Paywall: iguais às de receitas (20260927120100_assinatura_ativa_e_paywall.sql).
DROP POLICY IF EXISTS "Assinatura ativa para inserir" ON public.contatos;
CREATE POLICY "Assinatura ativa para inserir" ON public.contatos AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.minha_assinatura_ativa()));
DROP POLICY IF EXISTS "Assinatura ativa para alterar" ON public.contatos;
CREATE POLICY "Assinatura ativa para alterar" ON public.contatos AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((SELECT public.minha_assinatura_ativa()))
  WITH CHECK ((SELECT public.minha_assinatura_ativa()));

-- Os privilégios padrão do schema dão tudo (até TRUNCATE) a anon e authenticated.
REVOKE ALL ON public.contatos FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contatos TO authenticated;
GRANT ALL ON public.contatos TO service_role;

-- 3. Vínculo dos lançamentos -------------------------------------------------------------------

ALTER TABLE public.receitas
  ADD COLUMN IF NOT EXISTS contato_id uuid REFERENCES public.contatos (id) ON DELETE SET NULL;
ALTER TABLE public.despesas
  ADD COLUMN IF NOT EXISTS contato_id uuid REFERENCES public.contatos (id) ON DELETE SET NULL;

COMMENT ON COLUMN public.receitas.contato_id IS 'Cliente no cadastro (preenchido pelo nome nos perfis empresariais).';
COMMENT ON COLUMN public.despesas.contato_id IS
  'Fornecedor no cadastro (preenchido pelo nome nos perfis empresariais).';

CREATE INDEX IF NOT EXISTS idx_receitas_contato ON public.receitas (contato_id) WHERE contato_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_despesas_contato ON public.despesas (contato_id) WHERE contato_id IS NOT NULL;

-- 4. Gatilho -----------------------------------------------------------------------------------

-- BEFORE em receitas e despesas. O nome do gatilho ordena depois de ensure_*_dashboard_trigger (que preenche o
-- perfil) e de preencher_lancamento. SECURITY INVOKER: a criação do contato segue a RLS de quem lança. Só
-- preenche: qualquer erro vira aviso e o lançamento segue sem contato (ou com o vínculo que já tinha, se a
-- alteração não mexeu nele).
CREATE OR REPLACE FUNCTION public.vincular_contato()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_tipo text;
  v_texto text;
  v_texto_antigo text;
  v_nome text;          -- o texto como nome de contato (sem pontas, até 120)
  v_chave text;         -- v_nome normalizado; NULL = texto vazio
  v_nome_do_contato text;
  v_texto_mudou boolean := false;
  v_contato_excluido boolean := false;
  v_empresarial boolean;
  v_manter_vinculo boolean := false;  -- alteração que não mexe em nada do vínculo: um erro não o desfaz
BEGIN
  -- ON DELETE SET NULL também é uma alteração que deixa contato_id nulo: o contato excluído não pode voltar.
  IF TG_OP = 'UPDATE' THEN
    v_contato_excluido := OLD.contato_id IS NOT NULL AND NEW.contato_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.contatos c WHERE c.id = OLD.contato_id);
  END IF;

  IF TG_TABLE_NAME = 'receitas' THEN
    v_tipo := 'cliente';
    v_texto := NEW.cliente;
    IF TG_OP = 'UPDATE' THEN v_texto_antigo := OLD.cliente; END IF;
  ELSE
    v_tipo := 'fornecedor';
    v_texto := NEW.fornecedor;
    IF TG_OP = 'UPDATE' THEN v_texto_antigo := OLD.fornecedor; END IF;
  END IF;
  v_nome := public.aparar_nome(left(public.aparar_nome(v_texto), 120));
  v_chave := public.normalizar_nome(v_nome);
  -- Calculado antes de tudo que consulta ou grava contatos: no EXCEPTION, NEW já pode ter sido mexido.
  IF TG_OP = 'UPDATE' THEN
    v_manter_vinculo := NEW.contato_id IS NOT DISTINCT FROM OLD.contato_id
      AND NEW.dashboard_id IS NOT DISTINCT FROM OLD.dashboard_id
      AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id
      AND v_chave IS NOT DISTINCT FROM
          public.normalizar_nome(public.aparar_nome(left(public.aparar_nome(v_texto_antigo), 120)));
  END IF;
  v_empresarial := EXISTS (SELECT 1 FROM public.user_dashboards d
                           WHERE d.id = NEW.dashboard_id AND d.user_id = NEW.user_id AND d.type = 'business');

  -- Outro nome sem escolher o contato: o vínculo antigo não vale mais. Mudar só a grafia mantém.
  IF TG_OP = 'UPDATE' AND v_empresarial THEN
    v_texto_mudou := NEW.contato_id IS NOT DISTINCT FROM OLD.contato_id
      AND v_chave IS DISTINCT FROM
          public.normalizar_nome(public.aparar_nome(left(public.aparar_nome(v_texto_antigo), 120)));
    IF v_texto_mudou THEN NEW.contato_id := NULL; END IF;
  END IF;

  -- Contato informado: precisa ser do mesmo perfil e dono (vale para qualquer perfil).
  IF NEW.contato_id IS NOT NULL THEN
    SELECT c.nome INTO v_nome_do_contato FROM public.contatos c
    WHERE c.id = NEW.contato_id AND c.dashboard_id = NEW.dashboard_id AND c.user_id = NEW.user_id;
    IF NOT FOUND THEN
      NEW.contato_id := NULL;
    ELSIF v_empresarial AND v_chave IS NULL THEN
      IF TG_TABLE_NAME = 'receitas' THEN
        NEW.cliente := v_nome_do_contato;
      ELSE
        NEW.fornecedor := v_nome_do_contato;
      END IF;
    END IF;
  END IF;

  -- Sem contato e com nome: acha ou cria, no insert e na alteração (não há "desligar mantendo o texto"; a tela
  -- manda contato_id nulo com texto livre). Só a exclusão do contato deixa o nome sem vínculo.
  IF v_empresarial AND NEW.contato_id IS NULL AND v_chave IS NOT NULL AND NOT v_contato_excluido THEN
    SELECT c.id INTO NEW.contato_id FROM public.contatos c
    WHERE c.dashboard_id = NEW.dashboard_id AND c.user_id = NEW.user_id AND c.nome_normalizado = v_chave;
    IF NEW.contato_id IS NULL THEN
      INSERT INTO public.contatos (user_id, dashboard_id, nome, tipo)
      VALUES (NEW.user_id, NEW.dashboard_id, v_nome, v_tipo)
      ON CONFLICT (dashboard_id, nome_normalizado) DO NOTHING;
      SELECT c.id INTO NEW.contato_id FROM public.contatos c
      WHERE c.dashboard_id = NEW.dashboard_id AND c.user_id = NEW.user_id AND c.nome_normalizado = v_chave;
    END IF;
    UPDATE public.contatos c SET tipo = 'ambos' WHERE c.id = NEW.contato_id AND c.tipo NOT IN (v_tipo, 'ambos');
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Lançamento sem contato (%): %', TG_TABLE_NAME, SQLERRM;
  NEW.contato_id := CASE WHEN v_manter_vinculo THEN OLD.contato_id END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS vincular_contato_trigger ON public.receitas;
CREATE TRIGGER vincular_contato_trigger
  BEFORE INSERT OR UPDATE OF cliente, contato_id, dashboard_id ON public.receitas
  FOR EACH ROW EXECUTE FUNCTION public.vincular_contato();

DROP TRIGGER IF EXISTS vincular_contato_trigger ON public.despesas;
CREATE TRIGGER vincular_contato_trigger
  BEFORE INSERT OR UPDATE OF fornecedor, contato_id, dashboard_id ON public.despesas
  FOR EACH ROW EXECUTE FUNCTION public.vincular_contato();

-- 5. Backfill ----------------------------------------------------------------------------------

-- Só olha lançamentos sem contato, então rodar de novo não duplica nem recria nomes já ligados. O nome é a grafia
-- do lançamento mais recente; um contato que aparece dos dois lados vira 'ambos'.
CREATE OR REPLACE FUNCTION public._backfill_contatos()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  WITH lancamentos AS (
    SELECT user_id, dashboard_id, cliente AS texto, 'cliente' AS tipo, data, created_at, id
    FROM public.receitas WHERE contato_id IS NULL
    UNION ALL
    SELECT user_id, dashboard_id, fornecedor, 'fornecedor', data, created_at, id
    FROM public.despesas WHERE contato_id IS NULL
  ), nomes AS (
    SELECT l.user_id, l.dashboard_id, public.aparar_nome(left(public.aparar_nome(l.texto), 120)) AS nome,
           l.tipo, l.data, l.created_at, l.id
    FROM lancamentos l
    JOIN public.user_dashboards d ON d.id = l.dashboard_id AND d.user_id = l.user_id AND d.type = 'business'
    JOIN auth.users u ON u.id = l.user_id
  )
  INSERT INTO public.contatos (user_id, dashboard_id, nome, tipo)
  SELECT user_id, dashboard_id,
         (array_agg(nome ORDER BY data DESC, created_at DESC, id DESC))[1],
         CASE WHEN min(tipo) = max(tipo) THEN min(tipo) ELSE 'ambos' END
  FROM nomes
  WHERE public.normalizar_nome(nome) IS NOT NULL
  GROUP BY user_id, dashboard_id, public.normalizar_nome(nome)
  ON CONFLICT (dashboard_id, nome_normalizado) DO UPDATE SET tipo = 'ambos'
    WHERE contatos.tipo NOT IN (excluded.tipo, 'ambos');

  UPDATE public.receitas l SET contato_id = c.id
  FROM public.contatos c, public.user_dashboards d
  WHERE l.contato_id IS NULL AND c.dashboard_id = l.dashboard_id AND c.user_id = l.user_id
    AND d.id = l.dashboard_id AND d.type = 'business'
    AND c.nome_normalizado = public.normalizar_nome(public.aparar_nome(left(public.aparar_nome(l.cliente), 120)));

  UPDATE public.despesas l SET contato_id = c.id
  FROM public.contatos c, public.user_dashboards d
  WHERE l.contato_id IS NULL AND c.dashboard_id = l.dashboard_id AND c.user_id = l.user_id
    AND d.id = l.dashboard_id AND d.type = 'business'
    AND c.nome_normalizado = public.normalizar_nome(public.aparar_nome(left(public.aparar_nome(l.fornecedor), 120)));
END;
$$;

REVOKE EXECUTE ON FUNCTION public._backfill_contatos() FROM PUBLIC, anon, authenticated;

SELECT public._backfill_contatos();
