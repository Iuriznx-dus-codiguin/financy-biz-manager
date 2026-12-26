# Texto para colar no chat do Lovable

Use depois do merge na `main` (passo 7 de `docs/DEPLOY.md`), com as migrações já aplicadas. Copie o bloco abaixo.

```text
Contexto: o projeto passou por uma reestruturação feita fora do Lovable e já está na branch main. As 15 migrações
novas já foram aplicadas no banco e as edge functions já foram publicadas. Não crie funcionalidades nem refatore nada.

Não altere:
- o arquivo .env, o project_id de supabase/config.toml, src/integrations/supabase/client.ts, o lovable-tagger,
  o bloco "server" do vite.config.ts e os lockfiles;
- nenhum arquivo em supabase/migrations (não edite, não apague, não recrie e não reaplique);
- as edge functions, o cakto-webhook, os jobs do cron, e tabelas, colunas e funções do banco que o n8n usa;
- preços, planos e regras de negócio. O front não pode passar a depender de variável de ambiente nova.
Leia o arquivo CLAUDE.md, que tem as regras do projeto.

O que peço:
1. Regenere src/integrations/supabase/types.ts a partir do banco já migrado (só esse arquivo gerado pode mudar).
2. Confira que o build passa.
3. Se aparecer algum erro (no build, nos tipos ou no preview), NÃO corrija editando migração ou banco: me relate o
   erro completo e pare.
4. Confira no preview, sem alterar código, e me diga o que funcionou e o que não funcionou:
   - login e logout;
   - conta sem assinatura só acessa Assinatura, Configurações, Central de Ajuda e Suporte;
   - modo pessoal: Início, Lançamentos, Contas e cartões, Orçamento, Objetivos, Relatórios, Assistente de IA;
   - modo empresarial: Início, Lançamentos, Contas e cartões, Fluxo de caixa, DRE, Impostos, Cadastros,
     Assistente de IA;
   - nos dois: Assinatura, Configurações, Central de Ajuda, Suporte;
   - lançamento feito pelo WhatsApp aparece com "via WhatsApp";
   - evento de teste da Cakto ativa a assinatura, e o reenvio não estende o prazo;
   - o cron de recorrências gera a próxima ocorrência;
   - o assistente responde o mesmo saldo que o Início mostra;
   - "Resumo do mês" num plano com IA avançada gera o texto e num plano sem mostra "Ver planos";
   - no Safari do iPhone, o "Pacote do contador" (DRE) baixa os dois arquivos.
   O que você não conseguir testar (WhatsApp, Cakto, iPhone), diga que não testou.

Observação para o futuro: a tabela categorias_personalizadas agora é única por (dashboard_id, nome, tipo), não mais
por (user_id, nome, tipo).
```

## Rota alternativa: o agente do Lovable aplica as migrações

Use só se preferir não aplicar pelo SQL Editor (passo 3 de `docs/DEPLOY.md`). Faça antes os passos 1 e 2 (inclusive a
pré-checagem e o backup) e o merge na `main`, sem publicar o front. Depois cole:

```text
Aplique no banco, nesta ordem, uma de cada vez, o conteúdo exato destes arquivos de supabase/migrations, sem editar,
resumir, juntar ou criar migração nova:
1. 20260927120000_seguranca_rpcs.sql
2. 20260927120100_assinatura_ativa_e_paywall.sql
3. 20260927120200_recorrencias.sql
4. 20260927120300_onboarding_exclusoes_e_indices.sql
5. 20260927120400_cron_autenticado.sql
6. 20261217120000_recorrencia_imposto_antecedencia.sql
7. 20261217120100_contas_e_lancamentos.sql
8. 20261217120200_rpcs_limites_recorrencia_cron.sql
9. 20261217120300_importacao_open_finance.sql
10. 20261222120000_orcamentos_e_objetivos.sql
11. 20261222120100_categorias_por_perfil_e_impostos_pessoais.sql
12. 20261222120200_onboarding_tres_passos.sql
13. 20261224120000_perfil_fiscal_e_parametros.sql
14. 20261224120100_contatos.sql
15. 20261224120200_folha_e_retirada.sql
PARE NO PRIMEIRO ERRO: não tente corrigir, não rode as seguintes e me mostre a mensagem completa.
Ao terminar, me diga quais foram aplicadas.
```

Depois rode `docs/sql/pos-deploy.sql`, siga os passos 4 a 6 do guia, publique o front e use o primeiro texto acima.
