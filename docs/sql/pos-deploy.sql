-- =============================================================================
-- Financy — conferência DEPOIS do deploy (SOMENTE LEITURA)
-- =============================================================================
-- Rode o arquivo INTEIRO no SQL Editor, depois das 16 migrações. É uma consulta só.
-- Resultado esperado: TODAS as linhas com ok = true. As que falharem aparecem primeiro.
-- Erro "relation ... does not exist" = alguma migração não foi aplicada.
--
-- ACOMPANHAMENTO (rode de novo de tempos em tempos, por exemplo toda semana): linhas
-- "cobranca-reivindicada-sem-renovacao" são pagamentos que a Cakto mandou, o sistema reservou
-- e não renovou a assinatura. Veja docs/DEPLOY.md, "Pagamento preso".
-- Não altera nada.
-- =============================================================================

WITH checagens(verificacao, esperado, encontrado, ok) AS (

  -- 1. Contas principais = perfis.
  SELECT 'perfis-sem-conta-principal', '0', count(*)::text, count(*) = 0
  FROM public.user_dashboards d
  JOIN auth.users u ON u.id = d.user_id
  WHERE NOT EXISTS (SELECT 1 FROM public.contas_financeiras c WHERE c.dashboard_id = d.id AND c.principal)

  UNION ALL

  -- 2. Parâmetros fiscais (15 sementes; o admin pode acrescentar vigências).
  SELECT 'parametros-fiscais', '15 ou mais', count(*)::text, count(*) >= 15
  FROM public.parametros_fiscais

  UNION ALL

  -- 3. Tabelas novas, com RLS ligada.
  SELECT 'tabela ' || t.nome, 'existe com RLS',
         CASE WHEN c.oid IS NULL THEN 'ausente' WHEN c.relrowsecurity THEN 'existe com RLS' ELSE 'sem RLS' END,
         coalesce(c.relrowsecurity, false)
  FROM (VALUES ('contas_financeiras'), ('transferencias'), ('conexoes_bancarias'), ('transacoes_externas'),
               ('orcamentos'), ('metas_aportes'), ('parametros_fiscais'), ('perfil_fiscal'), ('contatos')) AS t(nome)
  LEFT JOIN pg_class c ON c.relname = t.nome AND c.relnamespace = 'public'::regnamespace

  UNION ALL

  -- 4. Gatilhos.
  SELECT 'gatilho ' || g.tabela || '.' || g.nome, 'existe',
         CASE WHEN t.oid IS NULL THEN 'ausente' ELSE 'existe' END, t.oid IS NOT NULL
  FROM (VALUES
    ('user_dashboards', 'criar_conta_principal'), ('user_dashboards', 'validar_limite_de_dashboards'),
    ('contas_financeiras', 'proteger_conta_principal'), ('contas_financeiras', 'validar_conta_do_perfil'),
    ('transferencias', 'validar_conta_do_perfil'),
    ('receitas', 'preencher_lancamento'), ('despesas', 'preencher_lancamento'),
    ('receitas', 'vincular_contato_trigger'), ('despesas', 'vincular_contato_trigger'),
    ('receitas', 'sincronizar_vinculo'), ('despesas', 'sincronizar_vinculo'),
    ('despesas', 'proteger_legado_imposto'), ('impostos', 'converter_imposto_inserido'),
    ('metas', 'ajustar_aportes_da_meta'), ('metas', 'calcular_progresso_meta'),
    ('metas', 'validar_conta_da_meta'), ('metas', 'desvincular_transferencias_da_meta'),
    ('metas_aportes', 'preencher_aporte'), ('metas_aportes', 'recalcular_valor_atual_meta'),
    ('metas_aportes', 'apagar_transferencia_do_aporte'),
    ('categorias_personalizadas', 'ensure_categoria_dashboard_trigger'),
    ('categorias_personalizadas', 'desativar_categoria_nos_orcamentos'),
    ('categorias_personalizadas', 'remover_categoria_dos_orcamentos'),
    ('contatos', 'preencher_contato'), ('equipe_membros', 'encerrar_folha_do_membro'),
    ('transacoes_externas', 'preencher_transacao_externa')
  ) AS g(tabela, nome)
  LEFT JOIN pg_trigger t
    ON t.tgname = g.nome AND t.tgrelid = to_regclass('public.' || g.tabela) AND NOT t.tgisinternal

  UNION ALL

  -- 5. RPCs novas.
  SELECT 'rpc ' || f.nome, 'existe',
         CASE WHEN p.proname IS NULL THEN 'ausente' ELSE 'existe' END, p.proname IS NOT NULL
  FROM (VALUES ('criar_compra_parcelada'), ('pagar_fatura'), ('marcar_como_pago'), ('confirmar_importacao'),
               ('registrar_aporte'), ('salvar_membro_folha'), ('registrar_retirada'), ('excluir_retirada'),
               ('concluir_onboarding'), ('apagar_meus_dados'), ('excluir_dashboard'),
               ('tem_assinatura_ativa'), ('minha_assinatura_ativa'), ('limite_de_perfis')) AS f(nome)
  LEFT JOIN (SELECT DISTINCT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace) p
    ON p.proname = f.nome

  UNION ALL

  -- 6. renew_subscription não pode ser chamada pelo app (só pelo backend).
  SELECT 'renew_subscription-fechada', 'false',
         has_function_privilege('authenticated', p.oid, 'EXECUTE')::text,
         NOT has_function_privilege('authenticated', p.oid, 'EXECUTE')
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'renew_subscription'

  UNION ALL

  -- 7. Jobs do cron ativos.
  SELECT 'cron ' || j.nome, 'ativo',
         CASE WHEN c.jobid IS NULL THEN 'ausente' WHEN c.active THEN 'ativo' ELSE 'desligado' END,
         coalesce(c.active, false)
  FROM (VALUES ('process-recurring-transactions'), ('daily-transaction-reminder'),
               ('process-scheduled-webhooks-daily')) AS j(nome)
  LEFT JOIN cron.job c ON c.jobname = j.nome

  UNION ALL

  -- 8. Os dois jobs que chamam functions leem o segredo do Vault pelos dois nomes.
  SELECT 'cron-le-cron_secret_token', '2', count(*)::text, count(*) = 2
  FROM cron.job
  WHERE jobname IN ('daily-transaction-reminder', 'process-scheduled-webhooks-daily')
    AND command LIKE '%cron_secret_token%'

  UNION ALL

  SELECT 'vault-com-segredo-do-cron', '1 ou mais', count(*)::text, count(*) >= 1
  FROM vault.secrets
  WHERE name IN ('cron_secret', 'cron_secret_token')

  UNION ALL

  -- 9. Imposto de valor fixo de um perfil existente que não virou despesa.
  SELECT 'impostos-nao-convertidos', '0', count(*)::text, count(*) = 0
  FROM public.impostos i
  JOIN public.user_dashboards d
    ON d.user_id = i.user_id
   AND d.id = coalesce(i.dashboard_id, (SELECT p.id FROM public.user_dashboards p
                                        WHERE p.user_id = i.user_id AND p.is_default
                                        ORDER BY p.created_at, p.id LIMIT 1))
  WHERE i.valor_tipo = 'fixo' AND i.migrado_em IS NULL

  UNION ALL

  -- 10. Objetivo com valor guardado e sem aporte.
  SELECT 'objetivos-sem-aporte', '0', count(*)::text, count(*) = 0
  FROM public.metas m
  JOIN public.user_dashboards d ON d.id = m.dashboard_id
  WHERE round(m.valor_atual, 2) BETWEEN 0.01 AND 99999999.99
    AND NOT EXISTS (SELECT 1 FROM public.metas_aportes a WHERE a.meta_id = m.id)

  UNION ALL

  -- 11. Funções de gatilho fora da API (migração 20261229120000).
  SELECT 'gatilhos-executaveis-pela-api', '0', count(*)::text, count(*) = 0
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prorettype = 'trigger'::regtype AND p.prosecdef
    AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))

  UNION ALL

  -- 12. ACOMPANHAMENTO: pagamento reservado nos últimos 30 dias sem renovação depois dele.
  --     Num pagamento normal, renewed_at é gravado quase junto com a reserva (a folga de 5 minutos
  --     cobre isso). Sem linha nenhuma = nada preso.
  SELECT 'cobranca-reivindicada-sem-renovacao', 'nenhuma linha',
         'transaction_id=' || coalesce(n.transaction_id, 'nulo') || ' user_id=' || n.user_id
           || ' em ' || to_char(n.created_at AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'),
         false
  FROM public.payment_notifications n
  LEFT JOIN public.user_subscriptions s ON s.user_id = n.user_id
  WHERE n.created_at > now() - interval '30 days'
    AND (s.renewed_at IS NULL OR n.created_at > s.renewed_at + interval '5 minutes')
)
SELECT * FROM checagens
ORDER BY ok, verificacao;
