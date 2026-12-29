-- Deploy: funções de gatilho SECURITY DEFINER fora da API (20261229120000_gatilhos_sem_execute_publico.sql),
-- como postgres. Os gatilhos em si seguem cobertos pelos testes 60–70, que rodam depois da migração.

DO $$
DECLARE
  v_lista text;
BEGIN
  -- Nenhuma função de gatilho SECURITY DEFINER do public executável por anon ou authenticated.
  SELECT string_agg(p.oid::regprocedure::text || ' por ' || r.papel, ', ')
  INTO v_lista
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  CROSS JOIN (VALUES ('anon'), ('authenticated')) r(papel)
  WHERE n.nspname = 'public' AND p.prorettype = 'trigger'::regtype AND p.prosecdef
    AND has_function_privilege(r.papel, p.oid, 'EXECUTE');
  IF v_lista IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: funções de gatilho ainda executáveis: %', v_lista;
  END IF;

  -- As nove da reestruturação existem e continuam SECURITY DEFINER (só perderam o EXECUTE).
  SELECT string_agg(nome, ', ')
  INTO v_lista
  FROM unnest(ARRAY['validar_limite_de_dashboards', 'criar_conta_principal', 'proteger_conta_principal',
                    'ajustar_aportes_da_meta', 'desvincular_transferencias_da_meta', 'recalcular_valor_atual_meta',
                    'converter_imposto_inserido', 'ensure_categoria_has_dashboard', 'encerrar_folha_do_membro']) nome
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = nome AND p.prorettype = 'trigger'::regtype AND p.prosecdef
  );
  IF v_lista IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: funções de gatilho ausentes: %', v_lista;
  END IF;

  -- As RPCs que o app chama logado continuam executáveis por authenticated e não por anon.
  SELECT string_agg(f::text, ', ')
  INTO v_lista
  FROM unnest(ARRAY[
    'public.tem_assinatura_ativa(uuid)', 'public.concluir_onboarding(jsonb)', 'public.apagar_meus_dados()',
    'public.excluir_dashboard(uuid)',
    'public.registrar_retirada(uuid, text, numeric, date, uuid, text, uuid, uuid)',
    'public.salvar_membro_folha(uuid, uuid, text, text, numeric, text, integer, boolean)'
  ]::regprocedure[]) f
  WHERE NOT has_function_privilege('authenticated', f, 'EXECUTE')
     OR has_function_privilege('anon', f, 'EXECUTE');
  IF v_lista IS NOT NULL THEN
    RAISE EXCEPTION 'FALHA: RPCs com EXECUTE errado: %', v_lista;
  END IF;
END $$;
