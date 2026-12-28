# Mensagens para o chat do Lovable

Use no projeto **Financy** (o publicado), **depois do merge** na `main` e depois do passo 1 de `docs/DEPLOY.md` (n8n
com a chave `service_role` e backup do banco).

- Envie **uma mensagem de cada vez**, na ordem. Só envie a próxima quando a anterior terminar sem erro.
- Quando o Lovable pedir aprovação de uma migração, aprove só se o SQL for o do arquivo indicado, sem mudanças.
- **Não clique em Publicar** até o passo 5 do guia.
- Se o agente der erro, recusar ou mudar alguma coisa, pare e siga o Plano B (passo 8 do guia).
- O passo do administrador (3.6) é no SQL Editor, não no chat.

## Mensagem 1 — contexto, regras e pré-checagem

```text
Contexto: este projeto passou por uma reestruturação feita fora do Lovable, que acabou de chegar na branch main pelo
GitHub. Vou pedir o deploy em várias mensagens, uma de cada vez. Leia primeiro os arquivos CLAUDE.md e
docs/DEPLOY.md.

Regras para todas as mensagens:
- Faça só o que cada mensagem pede. Não crie funcionalidades, não refatore e não "melhore" nada.
- Não altere: .env, o project_id de supabase/config.toml, src/integrations/supabase/client.ts, o lovable-tagger, o
  bloco "server" do vite.config.ts e os lockfiles. O único arquivo gerado que pode mudar é
  src/integrations/supabase/types.ts, regenerado depois das migrações.
- Não edite, não apague e não renomeie os arquivos que já existem em supabase/migrations.
- Não mude preços, planos, regras de negócio, o cakto-webhook (URL e payload), os jobs do cron, nem tabelas, colunas
  e funções do banco que o n8n usa.
- Nunca leia, mostre ou peça no chat o valor de um secret.
- No primeiro erro, pare: não tente corrigir, me mostre a mensagem completa e espere.

Agora, só leitura, sem alterar nada e sem aplicar migração:
1. Rode o conteúdo do arquivo docs/sql/pre-deploy.sql como consulta e me mostre o resultado (0 linhas = tudo certo).
2. Rode esta consulta e me mostre o resultado:
select event_type, category, count(*) from public.cakto_webhook_logs where category = 'approved' and event_type not in ('purchase_approved', 'payment_approved', 'order_paid', 'subscription_renewed') group by 1, 2;
3. Rode esta consulta e me mostre o resultado:
select event_type, count(*) as eventos, count(distinct transaction_id) as ids_distintos from public.cakto_webhook_logs where category = 'approved' and created_at > now() - interval '60 days' group by 1;
```

Se a consulta 1 voltar alguma linha, corrija no SQL Editor pela tabela do passo 3.1 do guia e peça ao Lovable para
rodar a consulta 1 de novo. Só siga com 0 linhas.

## Mensagem 2 — migrações 1 a 5

```text
Aplique estas migrações no banco, nesta ordem, uma de cada vez, cada uma como uma migração separada:
1. supabase/migrations/20260927120000_seguranca_rpcs.sql
2. supabase/migrations/20260927120100_assinatura_ativa_e_paywall.sql
3. supabase/migrations/20260927120200_recorrencias.sql
4. supabase/migrations/20260927120300_onboarding_exclusoes_e_indices.sql
5. supabase/migrations/20260927120400_cron_autenticado.sql
Use o conteúdo de cada arquivo exatamente como está: sem editar, resumir, dividir, juntar ou corrigir nada. A
migração que você salvar deve ser uma cópia idêntica; não mexa no arquivo original. Elas já foram testadas e podem
ser aplicadas mais de uma vez. Depois de cada uma, diga se deu certo. No primeiro erro, pare e me mostre a mensagem
completa, sem tentar outra coisa.
```

## Mensagem 3 — migrações 6 a 10

```text
Mesmas regras da mensagem anterior (conteúdo exato, uma de cada vez, parar no primeiro erro). Aplique, nesta ordem:
6. supabase/migrations/20261217120000_recorrencia_imposto_antecedencia.sql
7. supabase/migrations/20261217120100_contas_e_lancamentos.sql
8. supabase/migrations/20261217120200_rpcs_limites_recorrencia_cron.sql
9. supabase/migrations/20261217120300_importacao_open_finance.sql
10. supabase/migrations/20261222120000_orcamentos_e_objetivos.sql
```

## Mensagem 4 — migrações 11 a 15

```text
Mesmas regras (conteúdo exato, uma de cada vez, parar no primeiro erro). Aplique, nesta ordem:
11. supabase/migrations/20261222120100_categorias_por_perfil_e_impostos_pessoais.sql
12. supabase/migrations/20261222120200_onboarding_tres_passos.sql
13. supabase/migrations/20261224120000_perfil_fiscal_e_parametros.sql
14. supabase/migrations/20261224120100_contatos.sql (pode demorar um pouco)
15. supabase/migrations/20261224120200_folha_e_retirada.sql
Depois da 15, regenere src/integrations/supabase/types.ts a partir do banco. Não altere nenhum outro arquivo.
```

## Mensagem 5 — conferência

```text
Só leitura: rode o conteúdo do arquivo docs/sql/pos-deploy.sql como consulta e me mostre as linhas com ok = false,
ou diga que todas estão com ok = true. Não altere nada.
```

Todas devem estar com `ok = true`. Se alguma não estiver, pare e peça ajuda.

## Mensagem 6 — secrets

```text
Secrets, sem nunca ver nem mostrar os valores:
1. Abra o formulário seguro para eu criar o secret novo N8N_WEBHOOK_SECRET (eu gero o valor).
2. Liste os NOMES dos secrets das edge functions que já existem e diga quais destes faltam: CAKTO_WEBHOOK_SECRET,
   CRON_SECRET_TOKEN, LOVABLE_API_KEY, DEVELOPER_VALID_KEYS. Não crie nem altere nenhum deles.
3. Só leitura: rode esta consulta e me mostre o resultado (é só o digest SHA-256, não o valor):
select name, encode(sha256(convert_to(decrypted_secret, 'UTF8')), 'hex') as digest from vault.decrypted_secrets where name in ('cron_secret', 'cron_secret_token');
```

Compare o digest com o do `CRON_SECRET_TOKEN` em **Supabase → Edge Functions → Secrets** (passo 3.4 do guia). Se
algum secret faltar, ou se o passo 1 do guia pediu a troca do `DEVELOPER_VALID_KEYS`, envie:

```text
Abra o formulário seguro para eu salvar o secret <NOME DO SECRET>. Não altere mais nada.
```

## Mensagem 7 — edge functions e build

```text
1. Publique (deploy) estas 15 edge functions de supabase/functions, sem alterar o código: ai-agent,
   ai-financial-agent, ai-financial-insights, ai-support-agent, ai-tax-agent, cakto-webhook,
   daily-transaction-reminder, get-main-dashboard, interpretar-lancamento, novo-usuario-webhook,
   process-recurring-transactions, process-scheduled-webhooks, schedule-user-webhooks, support-agent,
   validate-developer-key. Não remova nenhuma function.
2. Confira que o verify_jwt de cada uma ficou igual ao de supabase/config.toml. O cakto-webhook precisa ficar com
   verify_jwt = false.
3. Confira que o build passa com o types.ts regenerado. Se o build ou os tipos derem erro, não corrija editando
   migração, banco ou código: me mostre o erro completo e pare.
```

## Mensagem 8 — teste no preview

```text
Teste no preview, sem alterar código, e me diga o que funcionou, o que não funcionou e o que você não conseguiu
testar:
- login e logout;
- conta sem assinatura só acessa Assinatura, Configurações, Central de Ajuda e Suporte;
- modo pessoal: Início, Lançamentos, Contas e cartões, Orçamento, Objetivos, Relatórios, Assistente de IA;
- modo empresarial: Início, Lançamentos, Contas e cartões, Fluxo de caixa, DRE, Impostos, Cadastros, Assistente de IA;
- nos dois modos: Assinatura, Configurações, Central de Ajuda, Suporte;
- o assistente responde "qual meu saldo?" com o mesmo valor do Início;
- nos logs das edge functions, algum erro desde o deploy.
WhatsApp, Cakto e iPhone eu testo por fora: não precisa simular.
```

Depois, marque no preview o resto da lista do passo 3.7 do guia e publique (passo 5).

## Mensagem 9 — links da Cakto (quando tiver os 12 links)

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
```

O CI do GitHub roda os testes nesse commit: confira que ficou verde. Depois publique o site de novo.
