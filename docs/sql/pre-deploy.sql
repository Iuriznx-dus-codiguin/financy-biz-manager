-- =============================================================================
-- Financy — checagem ANTES do deploy (SOMENTE LEITURA)
-- =============================================================================
-- Rode o arquivo INTEIRO no SQL Editor do Supabase (projeto hbyozfmpsgbxofcetdez), antes de aplicar
-- as migrações. É uma consulta só.
--   * 0 linhas ("Success. No rows returned") = pode seguir.
--   * Qualquer linha = PARE e veja, em docs/DEPLOY.md (passo 1), o que fazer com a "verificacao".
-- Não altera nada.
-- =============================================================================

-- 1. Categoria que aponta para o perfil de outro usuário.
SELECT '1-categoria-de-outro-usuario' AS verificacao,
       'categoria id=' || c.id || ' user_id=' || c.user_id || ' dashboard_id=' || c.dashboard_id AS detalhe
FROM public.categorias_personalizadas c
JOIN public.user_dashboards d ON d.id = c.dashboard_id
WHERE d.user_id <> c.user_id

UNION ALL

-- 2. Mesmo perfil, nome e tipo de categoria em usuários diferentes (faria a migração 20261222120100 falhar).
SELECT '2-categoria-repetida-no-perfil',
       'dashboard_id=' || dashboard_id || ' nome=' || nome || ' tipo=' || tipo
FROM public.categorias_personalizadas
WHERE dashboard_id IS NOT NULL
GROUP BY dashboard_id, nome, tipo
HAVING count(DISTINCT user_id) > 1

UNION ALL

-- 3. Mais de um perfil padrão no mesmo usuário (o saldo inicial seria somado em dois perfis).
SELECT '3-mais-de-um-perfil-padrao',
       'user_id=' || user_id || ' perfis_padrao=' || count(*)
FROM public.user_dashboards
WHERE is_default
GROUP BY user_id
HAVING count(*) > 1

UNION ALL

-- 4. Índice que garante um perfil padrão por usuário. A linha só aparece quando ele NÃO existe.
SELECT '4-indice-do-perfil-padrao-ausente', 'idx_unique_user_default_dashboard não existe'
WHERE NOT EXISTS (
  SELECT 1 FROM pg_indexes
  WHERE schemaname = 'public' AND indexname = 'idx_unique_user_default_dashboard'
)

UNION ALL

-- 5. Saldo do onboarding que não cabe em numeric(14,2) (a criação das contas principais falharia).
SELECT '5-saldo-do-onboarding-invalido',
       'user_id=' || user_id || ' saldo_conta=' || coalesce(saldo_conta::text, 'nulo')
         || ' saldo_carteira=' || coalesce(saldo_carteira::text, 'nulo')
FROM public.onboarding_data
WHERE coalesce(saldo_conta, 0) + coalesce(saldo_carteira, 0) = 'NaN'::numeric
   OR abs(coalesce(saldo_conta, 0) + coalesce(saldo_carteira, 0)) >= 1000000000000

UNION ALL

-- 6. Tipo de valor de imposto fora de 'fixo'/'porcentagem' (quebraria o CHECK novo).
--    to_jsonb faz a consulta funcionar mesmo quando a coluna ainda não existe.
SELECT '6-imposto-com-valor_tipo-invalido',
       'imposto id=' || i.id || ' valor_tipo=' || (to_jsonb(i) ->> 'valor_tipo')
FROM public.impostos i
WHERE to_jsonb(i) ->> 'valor_tipo' NOT IN ('fixo', 'porcentagem')

UNION ALL

-- 7. Assinatura 'active'/'past_due' com tipo 'pending': perderia o acesso com a regra nova.
SELECT '7-assinatura-ativa-com-tipo-pending',
       'user_id=' || user_id || ' status=' || status
FROM public.user_subscriptions
WHERE status IN ('active', 'past_due') AND subscription_type = 'pending'

UNION ALL

-- 8. Segredo do cron no Vault. A linha só aparece quando NÃO existe nenhum dos dois nomes.
SELECT '8-vault-sem-segredo-do-cron', 'crie cron_secret_token no Vault'
WHERE NOT EXISTS (
  SELECT 1 FROM vault.secrets WHERE name IN ('cron_secret', 'cron_secret_token')
)

UNION ALL

-- 9. RLS "forçada" quebraria as funções SECURITY DEFINER (nenhuma tabela deve ter).
SELECT '9-tabela-com-rls-forcada', relname::text
FROM pg_class
WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p') AND relforcerowsecurity

UNION ALL

-- 10. Extensões do agendador. A linha só aparece quando falta alguma.
SELECT '10-extensao-ausente', e.nome
FROM (VALUES ('cron'), ('net')) AS e(nome)
WHERE to_regnamespace(e.nome) IS NULL

ORDER BY 1, 2;
