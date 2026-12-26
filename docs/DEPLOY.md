# Guia de deploy da reestruturação

É um deploy único: banco, secrets, functions, Cakto e front. Siga de cima para baixo, sem pular passos, e faça dos
passos 3 ao 7 **de uma vez, no mesmo dia** (entre eles o banco já é novo e parte do app ainda é antiga).

- Projeto Supabase: `hbyozfmpsgbxofcetdez`
- Branch com o código novo: `claude/modest-maxwell-dra02s` (PR ainda em rascunho)
- "SQL Editor" é o do painel do Supabase desse projeto. Ele mostra só o resultado do **último** comando; por isso
  rode um bloco de cada vez.

**Se qualquer passo der erro, pare.** Copie a mensagem e peça ajuda antes de continuar.

## 1. Antes

### 1.1 Pré-requisitos (antes de tocar no banco)

1. **O n8n precisa usar a chave `service_role` ou conexão direta ao banco.** As migrações `20260927*` deixam várias
   funções do banco só para `service_role`; um n8n com a chave `anon` pararia, e com ele a entrada pelo WhatsApp.
   No n8n, confira cada credencial do Supabase e cada nó HTTP que chama o Supabase:
   - credencial "Supabase": o campo da chave deve ser a `service_role` (Supabase → Project Settings → API);
   - credencial "Postgres" (conexão direta, usuário `postgres`): está certo;
   - nó HTTP com cabeçalho `apikey`/`Authorization`: a chave **não pode** ser a `anon` (a `anon` é o valor de
     `VITE_SUPABASE_PUBLISHABLE_KEY` no arquivo `.env` do repositório).

   Se algum usar a `anon`, troque pela `service_role` antes de seguir. Nunca cole chaves em sites ou conversas.
2. **Inspeção do banco:** rode `docs/sql/inspecao-banco.sql` (um bloco por vez, só leitura), guarde os resultados e
   exporte os workflows do n8n.
3. **Chaves de desenvolvedor (A-09):** existem chaves antigas escritas no histórico do git, no arquivo
   `supabase/migrations/20250920201928_56a02693-bdf3-460a-82ce-3571ee25e23d.sql`. Se o secret `DEVELOPER_VALID_KEYS`
   tiver alguma delas (ou se você não souber o que ele tem), troque o secret por chaves novas
   (`openssl rand -hex 24`).
4. **Pare de editar no Lovable** até o passo 7 terminar.
5. No computador, tenha o repositório atualizado e o [Supabase CLI](https://supabase.com/docs/guides/cli):

```bash
git fetch origin
git checkout claude/modest-maxwell-dra02s
git pull
supabase login
supabase link --project-ref hbyozfmpsgbxofcetdez
git rev-parse origin/main   # ANOTE este código: é a versão antiga, usada na reversão
```

### 1.2 Backup do banco

No painel: **Database → Backups**, confirme que existe um backup de hoje. Se o seu plano não tiver backup, faça um
com o `pg_dump` (a "connection string" está no botão **Connect** do painel):

```bash
pg_dump "<connection string>" --schema=public --schema=auth -Fc -f ~/financy-antes-do-deploy.dump
```

O arquivo tem dados de clientes: guarde fora do repositório.

### 1.3 Pré-checagem

Cole o arquivo inteiro `docs/sql/pre-deploy.sql` no SQL Editor e rode. Ele só lê.

- **0 linhas** ("Success. No rows returned"): siga para o passo 2.
- **Alguma linha:** corrija conforme a tabela, rode de novo e só siga quando voltar 0 linhas. Troque `<...>` pelos
  valores da coluna `detalhe`.

| `verificacao` | O que fazer |
|---|---|
| `1-categoria-de-outro-usuario` ou `2-categoria-repetida-no-perfil` | `update public.categorias_personalizadas set dashboard_id = null where id = '<id>';` (o `id` está na linha `1`; a migração liga a categoria ao perfil padrão do dono dela). |
| `3-mais-de-um-perfil-padrao` | Escolha o perfil principal e, nos outros: `update public.user_dashboards set is_default = false where id = '<id do outro perfil>';` |
| `4-indice-do-perfil-padrao-ausente` | Resolva o item 3 antes e rode: `create unique index if not exists idx_unique_user_default_dashboard on public.user_dashboards (user_id) where is_default = true;` |
| `5-saldo-do-onboarding-invalido` | Corrija o valor: `update public.onboarding_data set saldo_conta = <valor certo>, saldo_carteira = <valor certo> where user_id = '<user_id>';` |
| `6-imposto-com-valor_tipo-invalido` | Veja o registro e corrija para `'fixo'` (valor em reais) ou `'porcentagem'`: `update public.impostos set valor_tipo = 'fixo' where id = <id>;` |
| `7-assinatura-ativa-com-tipo-pending` | Confira na Cakto se a pessoa pagou. Pagou: `update public.user_subscriptions set subscription_type = '<personal ou business>' where user_id = '<user_id>';`. Não pagou: `update public.user_subscriptions set status = 'pending_payment' where user_id = '<user_id>';` |
| `8-vault-sem-segredo-do-cron` | Gere um valor (`openssl rand -hex 32`) e rode: `select vault.create_secret('<valor>', 'cron_secret_token');`. Use o mesmo valor no passo 2. |
| `9-tabela-com-rls-forcada` | Não siga. Peça ajuda: as funções do banco dependem de a RLS não ser forçada. |
| `10-extensao-ausente` | **Database → Extensions**: ligue `pg_cron` (se faltar `cron`) e `pg_net` (se faltar `net`). |

**Duas consultas só informativas** (ficam fora do `pre-deploy.sql`: não corrigem nada e o deploy segue com qualquer
resultado). Rode uma de cada vez e guarde o que aparecer:

```sql
select event_type, category, count(*)
from public.cakto_webhook_logs
where category = 'approved'
  and event_type not in ('purchase_approved', 'payment_approved', 'order_paid', 'subscription_renewed')
group by 1, 2;
```

- **0 linhas:** nada a fazer.
- **Alguma linha:** são eventos que o webhook antigo tratou como pagamento aprovado só pelo `status` do payload (ex.:
  um `subscription_canceled` com status `paid`); o código novo segue o tipo do evento. Liste as pessoas com
  `select created_at, event_type, email_masked, user_id, transaction_id from public.cakto_webhook_logs where category = 'approved' and event_type not in ('purchase_approved', 'payment_approved', 'order_paid', 'subscription_renewed') order by created_at desc;`
  e confira na Cakto: num cancelamento (`subscription_canceled`, `refund`, `chargeback`…) que a pessoa de fato
  cancelou, peça ajuda para gravar o cancelamento; num `subscription_created`, se o pagamento foi aprovado.

```sql
select event_type, count(*) as eventos, count(distinct transaction_id) as ids_distintos
from public.cakto_webhook_logs
where category = 'approved' and created_at > now() - interval '60 days'
group by 1;
```

- Mostra quantos pagamentos aprovados chegaram por tipo, e com quantos ids diferentes. `eventos` maior que
  `ids_distintos` é normal (o reenvio da Cakto repete o id).
- Se aparecerem **dois tipos** (ex.: `purchase_approved` e `subscription_renewed`) com números parecidos, a Cakto pode
  mandar dois eventos, com ids diferentes, para a mesma cobrança, e cada um estenderia a assinatura. Para conferir:
  `select user_id, created_at::date as dia, array_agg(distinct event_type) as tipos, count(distinct transaction_id) as ids from public.cakto_webhook_logs where category = 'approved' and created_at > now() - interval '60 days' and user_id is not null group by 1, 2 having count(distinct transaction_id) > 1;`
  Alguma linha = a mesma pessoa com mais de um pagamento aprovado no mesmo dia. Não corrija agora: anote e avise. A
  chave que evita processar o mesmo pagamento duas vezes precisaria usar a assinatura (`subscriptionId`) mais o
  período, e isso é uma decisão para depois.

## 2. Secrets das functions

Os secrets ficam em **Edge Functions → Secrets** no painel.

1. **Crie o `N8N_WEBHOOK_SECRET`** (novo). Gere o valor numa variável e mostre-o uma vez:

```bash
N8N_WEBHOOK_SECRET="$(openssl rand -hex 32)"
echo "$N8N_WEBHOOK_SECRET"
```

   Copie o valor **agora** para um gerenciador de senhas: o Supabase não mostra o secret de novo, e o n8n vai precisar
   dele para validar o cabeçalho `x-financy-secret` (item "n8n" do passo 10). Só depois, no mesmo terminal, grave e apague a variável:

```bash
supabase secrets set N8N_WEBHOOK_SECRET="$N8N_WEBHOOK_SECRET" --project-ref hbyozfmpsgbxofcetdez
unset N8N_WEBHOOK_SECRET
```

2. **Confira que o `CRON_SECRET_TOKEN` é igual ao segredo do Vault.** No SQL Editor:

```sql
select name, encode(sha256(convert_to(decrypted_secret, 'UTF8')), 'hex') as digest
from vault.decrypted_secrets
where name in ('cron_secret', 'cron_secret_token');
```

   Compare com o "digest" do `CRON_SECRET_TOKEN` (`supabase secrets list --project-ref hbyozfmpsgbxofcetdez`, ou a
   tela de secrets). Se existir a linha `cron_secret`, é ela que vale; senão, `cron_secret_token`. Se for diferente
   (ou o secret não existir), copie o valor do Vault (`select decrypted_secret from vault.decrypted_secrets where
   name = '<nome da linha que vale>';`) e salve como `CRON_SECRET_TOKEN`. Se algo de fora (um nó do n8n, um
   agendador) usava o valor antigo, atualize lá também.

3. Confira que os demais existem:

| Secret | Functions que leem | Se faltar (falha fechada) |
|---|---|---|
| `CAKTO_WEBHOOK_SECRET` | `cakto-webhook` | Responde erro e nenhum pagamento é processado. Deve ser o mesmo configurado na Cakto. |
| `CRON_SECRET_TOKEN` | `process-recurring-transactions`, `daily-transaction-reminder`, `process-scheduled-webhooks`, `schedule-user-webhooks`, `novo-usuario-webhook` | Chamadas com esse segredo recebem 401: lembrete e avisos param. |
| `N8N_WEBHOOK_SECRET` (novo) | `daily-transaction-reminder`, `process-scheduled-webhooks`, `schedule-user-webhooks`, `novo-usuario-webhook` | Nada é enviado ao n8n (lembrete, avisos, boas-vindas). |
| `LOVABLE_API_KEY` | `ai-agent`, `ai-financial-insights`, `interpretar-lancamento`, `support-agent` | A IA não responde. Já deve existir (projeto do Lovable). |
| `OPENAI_API_KEY` | `ai-financial-agent`, `ai-support-agent`, `ai-tax-agent` | Elas respondem erro 500 ("Configuração do servidor inválida"). Nada no app as chama (remoção pendente, D-03): se o secret não existe, não precisa criar. Não apague o que existir: confira antes se o n8n as usa. |
| `DEVELOPER_VALID_KEYS` | `validate-developer-key` | Nenhuma chave de desenvolvedor é aceita. |
| `N8N_WEBHOOK_BASE_URL` (opcional) | as mesmas do n8n | Usa o endereço atual do n8n, que está no código. |
| `ALLOWED_ORIGINS` (opcional) | functions chamadas pelo navegador | Valem os domínios `financy.site`, o preview do Lovable e localhost. |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` são criados pelo próprio Supabase: não mexa.

## 3. Migrações

São 15, nesta ordem. Os arquivos estão em `supabase/migrations/`, no branch novo.

| # | Arquivo | O que faz |
|---|---|---|
| 1 | `20260927120000_seguranca_rpcs.sql` | Fecha funções do banco que qualquer usuário podia chamar. |
| 2 | `20260927120100_assinatura_ativa_e_paywall.sql` | Sem assinatura ativa o banco recusa gravação; limite de perfis. |
| 3 | `20260927120200_recorrencias.sql` | Recorrências e impostos gerados pelo próprio banco. |
| 4 | `20260927120300_onboarding_exclusoes_e_indices.sql` | Onboarding e exclusões em uma operação só; índices. |
| 5 | `20260927120400_cron_autenticado.sql` | Os jobs do cron passam a enviar o segredo. |
| 6 | `20261217120000_recorrencia_imposto_antecedencia.sql` | Imposto recorrente gera só a próxima obrigação. |
| 7 | `20261217120100_contas_e_lancamentos.sql` | Contas, transferências, conta principal por perfil e colunas novas dos lançamentos. |
| 8 | `20261217120200_rpcs_limites_recorrencia_cron.sql` | Cartão e fatura, baixa de pagamento, limite por tipo, carência da assinatura. |
| 9 | `20261217120300_importacao_open_finance.sql` | Importação de extrato e base do Open Finance. |
| 10 | `20261222120000_orcamentos_e_objetivos.sql` | Orçamentos e aportes de objetivos. |
| 11 | `20261222120100_categorias_por_perfil_e_impostos_pessoais.sql` | Categorias por perfil; impostos pessoais de valor fixo viram despesas. |
| 12 | `20261222120200_onboarding_tres_passos.sql` | Onboarding em 3 passos, com saldo e cartão. |
| 13 | `20261224120000_perfil_fiscal_e_parametros.sql` | Perfil fiscal, parâmetros fiscais, grupos da DRE; impostos das empresas viram despesas. |
| 14 | `20261224120100_contatos.sql` | Clientes e fornecedores, criados a partir dos lançamentos. |
| 15 | `20261224120200_folha_e_retirada.sql` | Folha (gera contas a pagar) e retirada do sócio. |

Escolha **um** dos dois jeitos.

**Jeito A — SQL Editor (recomendado).** Para cada arquivo, na ordem: abra, copie tudo, cole no SQL Editor e rode.
Deve aparecer "Success". Se der erro, não rode o próximo. A 14 pode demorar um pouco (liga cada lançamento antigo).
Ao terminar as 15, registre no histórico, para nunca serem reaplicadas (reaplicar a 14 recria contatos excluídos):

```bash
supabase migration repair --status applied 20260927120000 20260927120100 20260927120200 20260927120300 \
  20260927120400 20261217120000 20261217120100 20261217120200 20261217120300 20261222120000 20261222120100 \
  20261222120200 20261224120000 20261224120100 20261224120200 --linked
```

**Jeito B — `supabase db push`.** Antes, rode `supabase migration list --linked`. **Só as 15 acima** podem aparecer
como pendentes. Se aparecer qualquer outra, não use o `db push`: vá pelo jeito A. Se só as 15 estiverem pendentes:

```bash
supabase db push --linked
```

### Depois das migrações: conferência

Cole o arquivo inteiro `docs/sql/pos-deploy.sql` no SQL Editor e rode. **Todas as linhas devem ter `ok = true`**
(as que falharem aparecem primeiro). Ele confere: uma conta principal por perfil, os 15 parâmetros fiscais, tabelas,
gatilhos e funções novas, os jobs do cron e se algum pagamento ficou preso.

## 4. Administrador

Dá o papel `admin` à conta dona. Troque `<seu e-mail>` pelo e-mail da conta no Financy (mantenha as aspas):

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = '<seu e-mail>'
on conflict do nothing;
```

Confira (deve voltar 1 linha):

```sql
select u.id from public.user_roles r join auth.users u on u.id = r.user_id
where r.role = 'admin' and u.email = '<seu e-mail>';
```

## 5. Functions

No computador, **no branch novo** (`git branch --show-current` deve mostrar `claude/modest-maxwell-dra02s`), publique
as 15. Nenhuma foi publicada ainda, então publique todas:

```bash
supabase functions deploy ai-agent --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy ai-financial-agent --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy ai-financial-insights --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy ai-support-agent --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy ai-tax-agent --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy cakto-webhook --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy daily-transaction-reminder --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy get-main-dashboard --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy interpretar-lancamento --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy novo-usuario-webhook --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy process-recurring-transactions --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy process-scheduled-webhooks --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy schedule-user-webhooks --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy support-agent --project-ref hbyozfmpsgbxofcetdez
supabase functions deploy validate-developer-key --project-ref hbyozfmpsgbxofcetdez
```

(Sem Docker instalado, acrescente `--use-api`.)

- **Mudaram desde a `main`:** `ai-agent`, `ai-financial-agent`, `ai-financial-insights`, `cakto-webhook`,
  `daily-transaction-reminder`, `interpretar-lancamento` (nova) e `support-agent`.
- O código compartilhado (`_shared`) também mudou. Todas as outras, menos `get-main-dashboard`, usam algum arquivo
  que mudou: também precisam ser publicadas.
- **Nenhuma function é removida.** A remoção das que não têm uso (`ai-financial-agent`, `ai-support-agent`,
  `ai-tax-agent`, `validate-developer-key`, `get-main-dashboard`) é a decisão pendente D-03.

## 6. Cakto

A URL do webhook **não muda**:
`https://hbyozfmpsgbxofcetdez.supabase.co/functions/v1/cakto-webhook`

Enquanto os links não entrarem no catálogo, os cartões de plano mostram **"Em breve"** e ninguém consegue assinar um
plano novo. Se ainda não tiver os links, pule para o passo 7 e faça este depois (na `main`).

1. Crie na Cakto as 12 ofertas, com estes preços, e confira que o webhook acima vale para elas:

| `chaveCakto` | Plano | Cobrança | Preço |
|---|---|---|---|
| `pessoal_mensal` | Pessoal | mensal | R$ 24,90 |
| `pessoal_trimestral` | Pessoal | trimestral | R$ 59,90 |
| `pessoal_anual` | Pessoal | anual | R$ 179,90 |
| `pessoal_mais_mensal` | Pessoal Plus | mensal | R$ 39,90 |
| `pessoal_mais_trimestral` | Pessoal Plus | trimestral | R$ 97,90 |
| `pessoal_mais_anual` | Pessoal Plus | anual | R$ 299,90 |
| `empresa_mensal` | Empresa | mensal | R$ 59,90 |
| `empresa_trimestral` | Empresa | trimestral | R$ 149,90 |
| `empresa_anual` | Empresa | anual | R$ 499,90 |
| `empresa_pro_mensal` | Empresa Pro | mensal | R$ 119,90 |
| `empresa_pro_trimestral` | Empresa Pro | trimestral | R$ 299,90 |
| `empresa_pro_anual` | Empresa Pro | anual | R$ 999,90 |

2. **Se o merge do passo 7 já foi feito**, comece trazendo a `main` atualizada, para o commit dos links ir para ela:
   `git checkout main && git pull`.
   Os links entram no campo `checkoutUrl`, em `supabase/functions/_shared/planos.ts`. Cada link no formato
   `https://pay.cakto.com.br/<código>`, **sem** `?...` e sem barra no final. Logo acima da linha
   `const NOVOS: Plano[] = DEFINICOES.flatMap(...)`, acrescente, com os seus links entre as aspas:

```ts
const LINKS_DE_CHECKOUT: Record<string, string> = {
  pessoal_mensal: '',
  pessoal_trimestral: '',
  pessoal_anual: '',
  pessoal_mais_mensal: '',
  pessoal_mais_trimestral: '',
  pessoal_mais_anual: '',
  empresa_mensal: '',
  empresa_trimestral: '',
  empresa_anual: '',
  empresa_pro_mensal: '',
  empresa_pro_trimestral: '',
  empresa_pro_anual: '',
};
```

   E, dentro desse `NOVOS`, troque `checkoutUrl: ''` por
   ``checkoutUrl: LINKS_DE_CHECKOUT[`${d.chave}_${SUFIXO_CAKTO[periodo]}`] ?? ''``.
3. No arquivo `supabase/functions/_shared/planos.test.ts`, um teste exige os links vazios. Troque a linha
   `expect(PLANOS_A_VENDA.every((p) => p.checkoutUrl === '' && p.ofertasCakto.length === 0)).toBe(true);` por
   `expect(PLANOS_A_VENDA.every((p) => p.checkoutUrl.startsWith('https://pay.cakto.com.br/') && p.ofertasCakto.length > 0)).toBe(true);`
4. Teste, grave e publique de novo o webhook (o front é publicado no passo 7):

```bash
npm install --no-save
npm test
git add supabase/functions/_shared/planos.ts supabase/functions/_shared/planos.test.ts
git commit -m "feat(planos): links de checkout das 12 ofertas"
git push
supabase functions deploy cakto-webhook --project-ref hbyozfmpsgbxofcetdez
```

## 7. Merge e conferência no preview

1. No GitHub, tire o PR do rascunho ("Ready for review"), espere a verificação (CI) ficar verde e use
   **"Create a merge commit"** (não "Squash": a reversão depende disso).
2. O Lovable recebe a `main` e publica o front (se não publicar sozinho, use o botão de publicar do Lovable).
3. Cole no chat do Lovable o texto de `docs/PROMPT-LOVABLE.md`.
4. Marque cada item no preview:

- [ ] Login e logout.
- [ ] Conta sem assinatura: só Assinatura, Configurações, Central de Ajuda e Suporte.
- [ ] Modo pessoal, cada tela do menu: Início, Lançamentos, Contas e cartões, Orçamento, Objetivos, Relatórios,
  Assistente de IA.
- [ ] Modo empresarial, cada tela do menu: Início, Lançamentos, Contas e cartões, Fluxo de caixa, DRE, Impostos,
  Cadastros, Assistente de IA.
- [ ] Nos dois: Assinatura, Configurações, Central de Ajuda, Suporte.
- [ ] Um lançamento enviado pelo WhatsApp aparece em Lançamentos com o selo "via WhatsApp".
- [ ] Evento de teste da Cakto (compra): assinatura ativa com o vencimento certo; reenviar o mesmo evento não estende;
  o pagamento **não** vira receita na conta do cliente.
- [ ] Cancelamento de teste da Cakto: o acesso continua até o vencimento. Nos logs do `cakto-webhook` **não** deve
  aparecer `cakto.cancelamento_de_outra_assinatura` (se aparecer, os ids não conferem: peça ajuda). No SQL Editor,
  com o id do usuário de teste (`select id from public.profiles where email = '<e-mail de teste>';`):
  `select status, cancelled_at, expires_at from public.user_subscriptions where user_id = '<id>';` deve mostrar
  `status` = `active`, `cancelled_at` preenchido e o mesmo `expires_at` de antes. Estorno corta na hora.
- [ ] Cron de recorrências: crie uma despesa mensal recorrente com data do mês passado. No dia seguinte (o job roda
  00:01 de Brasília) a nova ocorrência existe e a consulta abaixo mostra `succeeded`:
  `select j.jobname, d.status, d.start_time from cron.job_run_details d join cron.job j using (jobid) order by d.start_time desc limit 10;`
- [ ] No dia seguinte, `select status_code, left(content::text, 160), created from net._http_response order by created desc limit 10;`
  mostra 200 (401 = segredo do cron errado).
- [ ] O assistente responde "qual meu saldo?" com o mesmo valor do Início.
- [ ] "Resumo do mês" (fim do Início) num plano com IA avançada (Pessoal Plus ou Empresa Pro) gera o texto; num plano
  sem (Pessoal ou Empresa) mostra os planos que têm e "Ver planos".
- [ ] No Safari do iPhone, em DRE → "Pacote do contador" (Empresa Pro), os **dois** arquivos baixam (o Safari pode
  pedir permissão para o segundo).
- [ ] Com o admin: `/admin/suporte`, `/admin/parametros-fiscais` e `/auditoria/webhooks-cakto` abrem.
- [ ] Rode `docs/sql/pos-deploy.sql` de novo: tudo `ok = true`.

## 8. Depois

- **DAS-MEI 2027:** quando o decreto do salário mínimo sair, abra `/admin/parametros-fiscais`, chave `das_mei`,
  vigência 2027, confirme os valores e desmarque "Provisório".
- **Reforma tributária:** as alíquotas de 2028 a 2033 são estimativas. A cada resolução do Senado, revise
  `reforma_aliquotas` na mesma tela.
- **Toda semana:** rode `docs/sql/pos-deploy.sql` e procure `cobranca-reivindicada-sem-renovacao`.

### Pagamento preso

O sistema reserva o pagamento antes de renovar a assinatura. Se algo cair no meio, o reenvio da Cakto responde "já
processado" e o cliente fica sem a renovação. Sinais: a linha acima, ou o erro `cakto.reivindicacao_presa` nos logs do
`cakto-webhook` (traz o `transaction_id`).

1. **Confirme primeiro** na Cakto que o pagamento foi aprovado e, em `user_subscriptions`, que a assinatura não foi
   renovada (se já foi, não faça nada: apagar e reenviar estenderia duas vezes).
2. `delete from public.payment_notifications where transaction_id = '<transaction_id>';`
3. Reenvie o evento pela Cakto.

Ao ver `cakto.assinatura_falhou` nos logs, confira a assinatura do cliente e reenvie o evento pela Cakto (um reenvio
que chegou durante o processamento recebeu "repetido" e não vale).

Caso raro: se a assinatura for gravada mas a confirmação se perder, o reenvio estende de novo (dias a mais para o
cliente).

## 9. Reversão

Só reverta o necessário. Em geral basta voltar o front e as functions; **o banco novo pode ficar**.

1. **Front:** `git checkout main && git pull && git revert -m 1 <código do merge> && git push`.
2. **Functions**, com o código anotado no passo 1.1:
   `git checkout <código antigo da main>`, repita os comandos do passo 5 (menos `interpretar-lancamento`, que não
   existia; para tirá-la do ar: `supabase functions delete interpretar-lancamento --project-ref hbyozfmpsgbxofcetdez`)
   e depois `git checkout main`.
3. **Atenção, se o banco ficar novo com o app antigo:** os impostos que viraram despesas aparecem nos dois lugares, e
   as telas antigas não atualizam a despesa convertida.
4. **Banco (último recurso):** cada migração tem no topo um bloco `-- REVERSÃO:`. Rode-os em **ordem inversa** (15
   até 1), lendo cada um antes. Eles **apagam** o que foi criado depois do deploy (contas, transferências, contatos,
   orçamentos, perfis fiscais etc.). A outra opção é restaurar o backup, que perde tudo o que entrou depois dele.

## 10. Notas das fases

**n8n (não muda, mas confira)**
- Os envios ao n8n têm o mesmo conteúdo e agora levam o cabeçalho `x-financy-secret`; validar esse cabeçalho no n8n
  (com o `N8N_WEBHOOK_SECRET`) é recomendado.
- Um "upsert" em `categorias_personalizadas` com `on_conflict=user_id,nome,tipo` passa a falhar (agora a unicidade é
  `dashboard_id,nome,tipo`).
- Imposto de valor fixo gravado depois do deploy vira despesa na hora; se o n8n lê `impostos.pago` para lembretes,
  ele não vê o pagamento feito pela despesa.
- Avisos de renovação já agendados (`schedule-user-webhooks`) ainda podem chegar a quem cancelou.
- `user_has_feature` e `get_user_subscription_limits` ainda não consideram a carência; para saber se há acesso, use
  `tem_assinatura_ativa`.
- `renew_subscription` continua só para o backend; agora soma 3 meses no trimestral e limpa o cancelamento.

**Assinatura**
- Carência de 3 dias depois do vencimento (também com renovação recusada), só para quem não cancelou.
- Cancelamento mantém o acesso até o vencimento (`status` continua `active`, com `cancelled_at`); estorno e
  chargeback cortam na hora; evento de outra assinatura é ignorado.
- Renovação recusada sobre assinatura já cancelada, estornada ou expirada fica `pending_payment`.
- Em carência (`active`) o aviso é neutro ("Aguardando a confirmação da renovação") e não oferece planos; com a
  renovação recusada (`past_due`), antes ou durante a carência, pede a atualização da forma de pagamento na Cakto.
  Os planos aparecem só no cancelamento agendado e para quem está sem acesso (decisão pendente D-22).
- O tipo do evento da Cakto decide o caminho; o `status` do payload só vale quando o tipo é desconhecido (antes, um
  cancelamento com status `paid` virava pagamento aprovado).
- Cancelamento e recusa gravam o id do evento em `metadata.last_event_transaction_id`; `metadata.transaction_id`
  continua o do pagamento aprovado.
- O lembrete diário vai só para assinantes com acesso e telefone.

**Banco**
- As funções `SECURITY DEFINER` novas pressupõem que o dono das tabelas ignora a RLS (nenhuma tabela com RLS forçada;
  a pré-checagem `9` confere).

**Dados**
- A Folha passa a gerar contas a pagar para os membros ativos com salário. Quem já lançava o salário à mão deve
  desligar o membro ou apagar as contas manuais. Membro religado direto pelo banco ou n8n: confira as contas dele.
- Pró-labore lançado como retirada e também pela Folha conta duas vezes (o app avisa; decisão pendente D-21).
- Receitas antigas "Pagamento de assinatura" continuam na conta do cliente; o webhook não cria novas.
- Valor guardado em objetivo alterado direto em `metas.valor_atual` vira um aporte de ajuste.
- Remover uma categoria apaga o limite de orçamento dela; renomear deixa o limite no nome antigo.
- Publique o front só depois das migrações (as telas novas dependem delas).
