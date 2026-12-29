-- =============================================================================
-- Funções de gatilho fora da API (deploy da reestruturação)
-- =============================================================================
-- O linter de segurança do Supabase aponta "SECURITY DEFINER Function executável por anon/authenticated" para as
-- funções de gatilho criadas nas migrações da reestruturação (validar_limite_de_dashboards, criar_conta_principal,
-- proteger_conta_principal, ajustar_aportes_da_meta, desvincular_transferencias_da_meta,
-- recalcular_valor_atual_meta, converter_imposto_inserido, ensure_categoria_has_dashboard,
-- encerrar_folha_do_membro) e para as antigas do mesmo tipo. Uma função de gatilho só roda como gatilho: o
-- Postgres não confere EXECUTE ao disparar o gatilho, e chamá-la por /rest/v1/rpc já falha. Tirar o EXECUTE de
-- PUBLIC, anon e authenticated só a esconde da API; os gatilhos continuam iguais.
--
-- Ficam de fora, de propósito: as RPCs que o app chama logado (tem_assinatura_ativa, que as policies de RLS usam;
-- concluir_onboarding, apagar_meus_dados, excluir_dashboard, registrar_retirada, salvar_membro_folha e as
-- anteriores). Cada uma confere auth.uid() por dentro, e o aviso "Signed-In Users Can Execute" delas é esperado.
-- Funções de extensão também ficam de fora.
--
-- Pode ser aplicada em qualquer ponto do deploy e mais de uma vez: alcança as funções de gatilho que existirem.
-- Teste: scripts/db/testes/71_gatilhos_sem_execute.privilegiado.sql (e todos os testes de gatilho continuam).
--
-- Idempotente. Não apaga dados.
--
-- REVERSÃO (devolve o EXECUTE padrão do Supabase às funções de gatilho do schema public):
--   DO $$ DECLARE f regprocedure; BEGIN
--     FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--              WHERE n.nspname = 'public' AND p.prorettype = 'trigger'::regtype AND p.prosecdef LOOP
--       EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO PUBLIC, anon, authenticated', f);
--     END LOOP; END $$;
-- =============================================================================

DO $$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prorettype = 'trigger'::regtype
      AND p.prosecdef
      AND NOT EXISTS (
        SELECT 1 FROM pg_depend d
        WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e'
      )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $$;
