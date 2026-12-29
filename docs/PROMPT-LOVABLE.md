# Prompt único para o chat do Lovable

Use no projeto **Financy** (o publicado), **depois do merge** na `main` e depois do passo 1 de `docs/DEPLOY.md` (n8n
com a chave `service_role` e backup do banco).

- Cole o bloco inteiro abaixo numa mensagem só. O agente segue as etapas na ordem e para sozinho no primeiro erro.
- Quando o Lovable pedir aprovação de uma migração, aprove só se o SQL for o do arquivo indicado, sem mudanças.
- O agente para em dois pontos de propósito: se a pré-checagem voltar alguma linha (corrija pela tabela do passo 3.1
  do guia) e se a conferência depois das migrações tiver algum `ok = false` (peça ajuda).
- Avisos de segurança do Lovable durante as migrações: os esperados estão listados no prompt e o agente segue; um aviso
  fora da lista faz o agente parar (peça ajuda). A lista com o porquê de cada um está no passo 3.2 do guia.
- **Não clique em Publicar** antes do relatório final estar todo certo.
- O administrador (passo 3.6 do guia) é no SQL Editor, não no chat.

```text
Contexto: este projeto passou por uma reestruturação feita fora do Lovable, que já está na branch main (veio do
GitHub). Faça o deploy dela no banco e nas edge functions seguindo as etapas abaixo, NA ORDEM. Antes de começar,
leia os arquivos CLAUDE.md e docs/DEPLOY.md.

REGRAS (valem para todas as etapas)
- Faça só o que está pedido. Não crie funcionalidades, não refatore e não "melhore" nada.
- Não altere: .env, o project_id de supabase/config.toml, src/integrations/supabase/client.ts, o lovable-tagger, o
  bloco "server" do vite.config.ts e os lockfiles. O único arquivo gerado que pode mudar é
  src/integrations/supabase/types.ts.
- Não edite, não apague e não renomeie os arquivos que já existem em supabase/migrations.
- Não mude preços, planos, regras de negócio, o cakto-webhook (URL e payload), os jobs do cron, nem tabelas, colunas
  e funções do banco que o n8n usa.
- Nunca leia, mostre ou peça no chat o valor de um secret.
- No primeiro erro, ou quando uma etapa mandar parar: pare tudo, não tente corrigir, me mostre a mensagem completa e
  espere a minha resposta. Não pule etapas.
- Não publique o site (Publish). Eu publico depois.

AVISOS DE SEGURANÇA ESPERADOS (não pare por eles)
Depois de algumas migrações o linter mostra avisos "Public Can Execute SECURITY DEFINER Function" ou "Signed-In
Users Can Execute SECURITY DEFINER Function" e diz para não prosseguir. Já conheço e autorizo seguir quando o aviso
novo for SOMENTE um destes:
- funções de gatilho (anon e authenticated): validar_limite_de_dashboards, criar_conta_principal,
  proteger_conta_principal, ajustar_aportes_da_meta, desvincular_transferencias_da_meta,
  recalcular_valor_atual_meta, converter_imposto_inserido, ensure_categoria_has_dashboard, encerrar_folha_do_membro.
  Elas só rodam como gatilho; a migração 2.16 tira o acesso delas pela API e esses avisos somem.
- RPCs que o app chama logado (só authenticated, nunca anon): tem_assinatura_ativa, concluir_onboarding,
  apagar_meus_dados, excluir_dashboard, registrar_retirada, salvar_membro_folha. São assim de propósito: cada uma
  confere o usuário por dentro. Não as altere.
Não corrija nenhum aviso por conta própria. Se aparecer um aviso novo que não está nesta lista, ou qualquer aviso de
nível ERROR, PARE e me mostre o aviso completo. Os avisos antigos (que já existiam antes) não importam.

ETAPA 1 — Pré-checagem (só leitura, sem alterar nada)
1.1 Rode o conteúdo do arquivo docs/sql/pre-deploy.sql como consulta e me mostre o resultado. Se voltar qualquer
    linha, PARE.
1.2 Rode e me mostre o resultado (só informativo, siga com qualquer resultado):
select event_type, category, count(*) from public.cakto_webhook_logs where category = 'approved' and event_type not in ('purchase_approved', 'payment_approved', 'order_paid', 'subscription_renewed') group by 1, 2;
1.3 Rode e me mostre o resultado (só informativo, siga com qualquer resultado):
select event_type, count(*) as eventos, count(distinct transaction_id) as ids_distintos from public.cakto_webhook_logs where category = 'approved' and created_at > now() - interval '60 days' group by 1;

ETAPA 2 — Migrações
Aplique no banco as 16 migrações abaixo, nesta ordem, uma de cada vez, cada uma como uma migração separada. Use o
conteúdo de cada arquivo exatamente como está: sem editar, resumir, dividir, juntar ou corrigir nada. A migração que
você salvar deve ser uma cópia idêntica; não mexa no arquivo original. Elas já foram testadas e podem ser aplicadas
mais de uma vez. Depois de cada uma, diga se deu certo e quais avisos de segurança novos apareceram.
2.1 supabase/migrations/20260927120000_seguranca_rpcs.sql
2.2 supabase/migrations/20260927120100_assinatura_ativa_e_paywall.sql
2.3 supabase/migrations/20260927120200_recorrencias.sql
2.4 supabase/migrations/20260927120300_onboarding_exclusoes_e_indices.sql
2.5 supabase/migrations/20260927120400_cron_autenticado.sql
2.6 supabase/migrations/20261217120000_recorrencia_imposto_antecedencia.sql
2.7 supabase/migrations/20261217120100_contas_e_lancamentos.sql
2.8 supabase/migrations/20261217120200_rpcs_limites_recorrencia_cron.sql
2.9 supabase/migrations/20261217120300_importacao_open_finance.sql
2.10 supabase/migrations/20261222120000_orcamentos_e_objetivos.sql
2.11 supabase/migrations/20261222120100_categorias_por_perfil_e_impostos_pessoais.sql
2.12 supabase/migrations/20261222120200_onboarding_tres_passos.sql
2.13 supabase/migrations/20261224120000_perfil_fiscal_e_parametros.sql
2.14 supabase/migrations/20261224120100_contatos.sql (pode demorar um pouco)
2.15 supabase/migrations/20261224120200_folha_e_retirada.sql
2.16 supabase/migrations/20261229120000_gatilhos_sem_execute_publico.sql (depois dela, os avisos das funções de
     gatilho devem sumir; confira e me diga)
2.17 Depois da 2.16, regenere src/integrations/supabase/types.ts a partir do banco.

ETAPA 3 — Conferência (só leitura)
3.1 Rode o conteúdo do arquivo docs/sql/pos-deploy.sql como consulta e me mostre as linhas com ok = false. Se houver
    alguma, PARE.

ETAPA 4 — Secrets (sem nunca ver nem mostrar os valores)
4.1 Abra o formulário seguro para eu criar o secret novo N8N_WEBHOOK_SECRET e espere eu salvar.
4.2 Liste os NOMES dos secrets das edge functions e diga quais destes faltam: CAKTO_WEBHOOK_SECRET,
    CRON_SECRET_TOKEN, LOVABLE_API_KEY, DEVELOPER_VALID_KEYS. Para cada um que faltar, abra o formulário seguro para
    eu salvar. Não altere os que já existem.
4.3 Rode e me mostre o resultado (é só o digest SHA-256, não o valor; eu comparo com o do CRON_SECRET_TOKEN):
select name, encode(sha256(convert_to(decrypted_secret, 'UTF8')), 'hex') as digest from vault.decrypted_secrets where name in ('cron_secret', 'cron_secret_token');

ETAPA 5 — Edge functions e build
5.1 Publique (deploy) estas 15 edge functions de supabase/functions, sem alterar o código e sem remover nenhuma:
    ai-agent, ai-financial-agent, ai-financial-insights, ai-support-agent, ai-tax-agent, cakto-webhook,
    daily-transaction-reminder, get-main-dashboard, interpretar-lancamento, novo-usuario-webhook,
    process-recurring-transactions, process-scheduled-webhooks, schedule-user-webhooks, support-agent,
    validate-developer-key.
5.2 Confira que o verify_jwt de cada uma ficou igual ao de supabase/config.toml. O cakto-webhook precisa ficar com
    verify_jwt = false.
5.3 Confira que o build passa com o types.ts regenerado. Se o build ou os tipos derem erro, PARE (não corrija
    editando migração, banco ou código).

ETAPA 6 — Teste no preview (sem alterar código)
6.1 Login e logout.
6.2 Conta sem assinatura só acessa Assinatura, Configurações, Central de Ajuda e Suporte.
6.3 Modo pessoal abre: Início, Lançamentos, Contas e cartões, Orçamento, Objetivos, Relatórios, Assistente de IA.
6.4 Modo empresarial abre: Início, Lançamentos, Contas e cartões, Fluxo de caixa, DRE, Impostos, Cadastros,
    Assistente de IA.
6.5 Nos dois modos abrem: Assinatura, Configurações, Central de Ajuda, Suporte.
6.6 O assistente responde "qual meu saldo?" com o mesmo valor do Início.
6.7 Nos logs das edge functions, não há erro desde o deploy.
WhatsApp, Cakto e iPhone eu testo por fora: não precisa simular.

VERIFICAÇÃO FINAL — cada solicitação, uma por uma
Quando terminar (ou se parar antes), confira de novo CADA item numerado acima, individualmente, sem confiar na
memória: rode de novo docs/sql/pos-deploy.sql, liste as migrações registradas no banco
(supabase_migrations.schema_migrations), as edge functions publicadas com o verify_jwt de cada uma e os secrets
existentes (só os nomes). Depois me entregue uma tabela com UMA LINHA POR ITEM (1.1 a 1.3, 2.1 a 2.17, 3.1, 4.1 a
4.3, cada uma das 15 functions do 5.1, 5.2, 5.3 e 6.1 a 6.7), com as colunas:
- Item: o número e o que foi pedido;
- Status: ✅ feito e conferido, ❌ falhou, ⏸️ não feito (parou antes) ou ⚠️ não deu para testar;
- Evidência: o que comprova (resultado da consulta, nome do arquivo de migração salvo, versão publicada, mensagem
  do build ou o que apareceu no preview).
No fim da tabela, diga quantos itens ficaram em cada status e liste os ❌, ⏸️ e ⚠️ com o motivo.
```

## Retomar a primeira execução (parou depois da 2.2)

Na primeira execução o agente aplicou a 2.1 e a 2.2 e parou por causa dos avisos de segurança da 2.2, que são
esperados (funções de gatilho e `tem_assinatura_ativa`). Espere o Lovable sincronizar a `main` (o arquivo
`supabase/migrations/20261229120000_gatilhos_sem_execute_publico.sql` precisa aparecer no projeto) e envie:

```text
Os 3 avisos de segurança da migração 2.2 (validar_limite_de_dashboards para anon e authenticated, e
tem_assinatura_ativa para authenticated) são esperados: não corrija nada. Pode continuar a partir do item 2.3, com as
mesmas regras e etapas da minha primeira mensagem, com três mudanças:
1. Antes de continuar, leia de novo docs/PROMPT-LOVABLE.md (veio da main) e siga a seção "AVISOS DE SEGURANÇA
   ESPERADOS" do prompt: os avisos listados lá não são motivo para parar; qualquer outro aviso novo ou aviso de nível
   ERROR é.
2. Na etapa 2 entrou a migração 2.16 = supabase/migrations/20261229120000_gatilhos_sem_execute_publico.sql (aplique
   depois da 2.15, do mesmo jeito que as outras; depois dela os avisos das funções de gatilho devem sumir) e a
   regeneração do types.ts passou a ser o item 2.17.
3. O docs/sql/pos-deploy.sql ganhou a linha gatilhos-executaveis-pela-api; rode o arquivo como está agora.
Não reaplique a 2.1 nem a 2.2. No fim, faça a mesma verificação final item por item (1.1 a 1.3, 2.1 a 2.17, 3.1, 4.1
a 4.3, cada uma das 15 functions do 5.1, 5.2, 5.3 e 6.1 a 6.7), com status e evidência.
```

## Se o agente parar no meio

Resolva o motivo (a tabela do passo 3.1 do guia, ou peça ajuda) e envie:

```text
Pode continuar a partir do item <número>, com as mesmas regras e a mesma verificação final item por item.
```

Se o Lovable recusar uma migração, mudar o SQL ou não conseguir publicar as functions, pare e siga o Plano B (passo 8
do guia).

## Depois: links da Cakto (quando tiver os 12 links)

Troque cada `<link>` pelo link da oferta, no formato `https://pay.cakto.com.br/<código>` (sem `?...` e sem barra no
final). A tabela de ofertas e preços está no passo 4 do guia.

```text
Coloque os links de checkout da Cakto no catálogo de planos, sem mudar preços, nomes ou qualquer outra coisa:
1. Em supabase/functions/_shared/planos.ts, logo acima da linha "const NOVOS: Plano[] = DEFINICOES.flatMap(",
   acrescente:
const LINKS_DE_CHECKOUT: Record<string, string> = {
  pessoal_mensal: '<link>',
  pessoal_trimestral: '<link>',
  pessoal_anual: '<link>',
  pessoal_mais_mensal: '<link>',
  pessoal_mais_trimestral: '<link>',
  pessoal_mais_anual: '<link>',
  empresa_mensal: '<link>',
  empresa_trimestral: '<link>',
  empresa_anual: '<link>',
  empresa_pro_mensal: '<link>',
  empresa_pro_trimestral: '<link>',
  empresa_pro_anual: '<link>',
};
2. Dentro desse NOVOS, troque checkoutUrl: '' por
   checkoutUrl: LINKS_DE_CHECKOUT[`${d.chave}_${SUFIXO_CAKTO[periodo]}`] ?? ''
3. Em supabase/functions/_shared/planos.test.ts, troque a linha
   expect(PLANOS_A_VENDA.every((p) => p.checkoutUrl === '' && p.ofertasCakto.length === 0)).toBe(true);
   por
   expect(PLANOS_A_VENDA.every((p) => p.checkoutUrl.startsWith('https://pay.cakto.com.br/') && p.ofertasCakto.length > 0)).toBe(true);
4. Publique de novo a edge function cakto-webhook, com verify_jwt = false.
Ao terminar, confira cada um dos 4 itens individualmente e me diga, item por item, o status e a evidência.
```

O CI do GitHub roda os testes nesse commit: confira que ficou verde. Depois publique o site de novo.
