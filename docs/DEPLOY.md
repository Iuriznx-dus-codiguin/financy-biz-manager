# Guia de deploy da reestruturação

O código vai primeiro para a `main` (merge do PR). Depois, **o agente do Lovable** faz o deploy no chat do projeto,
com o prompt único de `docs/PROMPT-LOVABLE.md`: pré-checagem, as 16 migrações, a conferência, os secrets, as edge
functions, o teste no preview e, no fim, um relatório que confere cada item individualmente. Por último você publica.

- Projeto do Lovable: **Financy** (o publicado). A "copia financy" não entra neste deploy. Não a ligue ao mesmo
  projeto Supabase: dois projetos do Lovable no mesmo Supabase sobrescrevem os secrets um do outro (inclusive o
  `LOVABLE_API_KEY`).
- Projeto Supabase: `hbyozfmpsgbxofcetdez` (banco próprio, ligado ao Lovable pela integração do Supabase).
- "SQL Editor" é o do painel do Supabase desse projeto. Ele mostra só o resultado do **último** comando: rode um
  bloco de cada vez.

**Por que o merge pode vir antes.** Quando um commit chega pelo GitHub, o Lovable só atualiza o código e o preview.
Ele **não** roda migração nem publica edge function sozinho, e o site publicado só muda quando você clica em
**Publicar**. Assim, depois do merge, nada muda em produção até você pedir no chat.

**Se qualquer passo der erro, pare.** Copie a mensagem e peça ajuda antes de continuar.

## 1. Antes do merge (fora do Lovable)

1. **O n8n precisa usar a chave `service_role` ou conexão direta ao banco.** As migrações `20260927*` deixam várias
   funções do banco só para `service_role`. Um n8n com a chave `anon` pararia, e com ele a entrada pelo WhatsApp.
   No n8n, confira cada credencial do Supabase e cada nó HTTP que chama o Supabase:
   - credencial "Supabase": o campo da chave deve ser a `service_role` (Supabase → Project Settings → API);
   - credencial "Postgres" (conexão direta, usuário `postgres`): está certo;
   - nó HTTP com cabeçalho `apikey`/`Authorization`: a chave **não pode** ser a `anon` (a `anon` é o valor de
     `VITE_SUPABASE_PUBLISHABLE_KEY` no arquivo `.env` do repositório).

   Se algum usar a `anon`, troque pela `service_role` antes de seguir. Nunca cole chaves em sites ou conversas.
2. **Backup do banco.** No painel do Supabase: **Database → Backups**, confirme que existe um backup de hoje. Se o
   seu plano não tiver backup, faça um com o `pg_dump` (a "connection string" está no botão **Connect** do painel):
   `pg_dump "<connection string>" --schema=public --schema=auth -Fc -f ~/financy-antes-do-deploy.dump`. O arquivo
   tem dados de clientes: guarde fora do repositório. Exporte também os workflows do n8n.
3. **Chaves de desenvolvedor (A-09).** Existem chaves antigas escritas no histórico do git, no arquivo
   `supabase/migrations/20250920201928_56a02693-bdf3-460a-82ce-3571ee25e23d.sql`. Se o secret `DEVELOPER_VALID_KEYS`
   tiver alguma delas (ou se você não souber o que ele tem), troque-o por chaves novas no passo 3.4.
4. **Pare de editar no Lovable** até o merge terminar. Uma edição feita ali vai para a `main` e pode conflitar com o
   merge.
5. **Reserve um tempo seguido** para os passos 3 a 5. Entre as migrações e a publicação, o site publicado (antigo) roda
   sobre o banco novo. Com o app sem usuários, o risco é pequeno, mas não deixe para o dia seguinte.

## 2. Merge

O PR sai do rascunho, a verificação (CI) precisa estar verde e o merge é por **"Create a merge commit"** (não
"Squash": a reversão depende disso). **Anote o código do commit de merge**: ele é usado na reversão.

Depois do merge, abra o projeto no Lovable e espere o código novo aparecer. O preview pode mostrar avisos de tabela
ausente até as migrações: é esperado.

## 3. No chat do Lovable

Cole o prompt único de `docs/PROMPT-LOVABLE.md` numa mensagem só. O agente segue as etapas abaixo na ordem, para no
primeiro erro e termina com uma tabela que confere cada item, um por um (✅ feito e conferido, ❌ falhou, ⏸️ não
feito, ⚠️ não testado), com a evidência de cada um. Se ele parar no meio, resolva o motivo e peça para continuar a
partir do item em que parou (o texto está no mesmo arquivo).

### 3.1 Pré-checagem (etapa 1 do prompt)

O agente roda `docs/sql/pre-deploy.sql`, que só lê. Se ele não conseguir rodar consultas, cole o arquivo inteiro no
SQL Editor.

- **0 linhas:** siga.
- **Alguma linha:** corrija no SQL Editor conforme a tabela, rode de novo e só siga quando voltar 0 linhas. Troque
  `<...>` pelos valores da coluna `detalhe`.

| `verificacao` | O que fazer |
|---|---|
| `1-categoria-de-outro-usuario` ou `2-categoria-repetida-no-perfil` | `update public.categorias_personalizadas set dashboard_id = null where id = '<id>';` (o `id` está na linha `1`; a migração liga a categoria ao perfil padrão do dono dela). |
| `3-mais-de-um-perfil-padrao` | Escolha o perfil principal e, nos outros: `update public.user_dashboards set is_default = false where id = '<id do outro perfil>';` |
| `4-indice-do-perfil-padrao-ausente` | Resolva o item 3 antes e rode: `create unique index if not exists idx_unique_user_default_dashboard on public.user_dashboards (user_id) where is_default = true;` |
| `5-saldo-do-onboarding-invalido` | Corrija o valor: `update public.onboarding_data set saldo_conta = <valor certo>, saldo_carteira = <valor certo> where user_id = '<user_id>';` |
| `6-imposto-com-valor_tipo-invalido` | Veja o registro e corrija para `'fixo'` (valor em reais) ou `'porcentagem'`: `update public.impostos set valor_tipo = 'fixo' where id = <id>;` |
| `7-assinatura-ativa-com-tipo-pending` | Confira na Cakto se a pessoa pagou. Pagou: `update public.user_subscriptions set subscription_type = '<personal ou business>' where user_id = '<user_id>';`. Não pagou: `update public.user_subscriptions set status = 'pending_payment' where user_id = '<user_id>';` |
| `8-vault-sem-segredo-do-cron` | Gere um valor longo e aleatório (um gerenciador de senhas serve) e rode: `select vault.create_secret('<valor>', 'cron_secret_token');`. Use o mesmo valor no `CRON_SECRET_TOKEN` (passo 3.4). |
| `9-tabela-com-rls-forcada` | Não siga. Peça ajuda: as funções do banco dependem de a RLS não ser forçada. |
| `10-extensao-ausente` | **Database → Extensions**: ligue `pg_cron` (se faltar `cron`) e `pg_net` (se faltar `net`). |

A etapa 1 também roda **duas consultas só informativas** sobre a Cakto. Elas não corrigem nada e o deploy segue com
qualquer resultado:

- **Eventos tratados como aprovados só pelo `status`.** 0 linhas: nada a fazer. Alguma linha: o webhook antigo tratou
  esses eventos como pagamento aprovado só pelo `status` do payload (ex.: um `subscription_canceled` com status
  `paid`); o código novo segue o tipo do evento. Liste as pessoas com
  `select created_at, event_type, email_masked, user_id, transaction_id from public.cakto_webhook_logs where category = 'approved' and event_type not in ('purchase_approved', 'payment_approved', 'order_paid', 'subscription_renewed') order by created_at desc;`
  e confira na Cakto: num cancelamento (`subscription_canceled`, `refund`, `chargeback`…) que a pessoa de fato fez,
  peça ajuda para gravar o cancelamento; num `subscription_created`, se o pagamento foi aprovado.
- **Pagamentos aprovados por tipo (60 dias).** `eventos` maior que `ids_distintos` é normal (o reenvio da Cakto
  repete o id). Se aparecerem **dois tipos** (ex.: `purchase_approved` e `subscription_renewed`) com números
  parecidos, a Cakto pode mandar dois eventos, com ids diferentes, para a mesma cobrança, e cada um estenderia a
  assinatura. Para conferir:
  `select user_id, created_at::date as dia, array_agg(distinct event_type) as tipos, count(distinct transaction_id) as ids from public.cakto_webhook_logs where category = 'approved' and created_at > now() - interval '60 days' and user_id is not null group by 1, 2 having count(distinct transaction_id) > 1;`
  Alguma linha: a mesma pessoa com mais de um pagamento aprovado no mesmo dia. Não corrija agora: anote e avise.

### 3.2 Migrações (etapa 2 do prompt)

São 16, nesta ordem. Para cada uma, o Lovable mostra o SQL e pede a sua
aprovação; aprove só se o SQL for o do arquivo indicado, sem mudanças.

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
| 14 | `20261224120100_contatos.sql` | Clientes e fornecedores, criados a partir dos lançamentos (pode demorar um pouco). |
| 15 | `20261224120200_folha_e_retirada.sql` | Folha (gera contas a pagar) e retirada do sócio. |
| 16 | `20261229120000_gatilhos_sem_execute_publico.sql` | Tira da API as funções de gatilho (resolve os avisos de segurança delas). |

**Avisos de segurança esperados.** Depois de algumas migrações, o Lovable mostra avisos "SECURITY DEFINER Function
executável" e manda parar. Eles são esperados, e o prompt já autoriza o agente a seguir quando o aviso é um destes:

| Migração | Função | Por quê |
|---|---|---|
| 2, 7, 10, 11, 15 | Funções de gatilho: `validar_limite_de_dashboards`, `criar_conta_principal`, `proteger_conta_principal`, `ajustar_aportes_da_meta`, `desvincular_transferencias_da_meta`, `recalcular_valor_atual_meta`, `converter_imposto_inserido`, `ensure_categoria_has_dashboard`, `encerrar_folha_do_membro` (anon e authenticated) | Só rodam como gatilho; a migração 16 tira o acesso pela API e os avisos somem. |
| 2 | `tem_assinatura_ativa` (authenticated) | As regras de RLS usam; só responde sobre o próprio usuário. Fica. |
| 4 | `concluir_onboarding`, `apagar_meus_dados`, `excluir_dashboard` (authenticated) | O app chama logado; cada uma confere o usuário por dentro. Ficam. |
| 15 | `registrar_retirada`, `salvar_membro_folha` (authenticated) | Idem. Ficam. |

Qualquer outro aviso novo, ou um aviso de nível ERROR, faz o agente parar: peça ajuda. Na primeira execução o agente
parou depois da migração 2 por causa desses avisos; o texto para retomar está em `docs/PROMPT-LOVABLE.md`.

- Ao executar, o Lovable salva uma **cópia** de cada migração em `supabase/migrations/`, com outro nome. Isso é
  esperado. As 16 foram testadas aplicadas duas e três vezes seguidas, com todos os testes do banco passando: a
  cópia não quebra o CI.
- Depois do deploy, **nunca reaplique** essas migrações (reaplicar a 14 recria contatos excluídos). O Lovable não
  reaplica; o risco é o `supabase db push` do CLI, que veria os 16 arquivos originais como pendentes. Se um dia usar
  o CLI, rode antes:
  `supabase migration repair --status applied 20260927120000 20260927120100 20260927120200 20260927120300 20260927120400 20261217120000 20261217120100 20261217120200 20261217120300 20261222120000 20261222120100 20261222120200 20261224120000 20261224120100 20261224120200 20261229120000 --linked`
- Se o Lovable recusar ou mudar o SQL, pare e use o Plano B (passo 8).

### 3.3 Conferência (etapa 3 do prompt)

O agente roda `docs/sql/pos-deploy.sql`, que só lê. **Todas as linhas devem ter `ok = true`** (as que falharem
aparecem primeiro). Ele confere: uma conta principal por perfil, os 15 parâmetros fiscais, tabelas, gatilhos e
funções novas, os jobs do cron e se algum pagamento ficou preso.

### 3.4 Secrets (etapa 4 do prompt)

1. **`N8N_WEBHOOK_SECRET` (novo).** O Lovable abre um formulário seguro. Gere o valor num gerenciador de senhas (64
   caracteres aleatórios) e guarde-o lá: o n8n vai precisar dele para validar o cabeçalho `x-financy-secret` (passo
   9, "n8n"). Nunca cole o valor no chat.
2. **`CRON_SECRET_TOKEN` igual ao segredo do Vault.** O agente mostra o "digest" (SHA-256) dos segredos do Vault, sem o
   valor. Compare com o digest do `CRON_SECRET_TOKEN` em **Supabase → Edge Functions → Secrets**. Se existir a
   linha `cron_secret`, é ela que vale; senão, `cron_secret_token`. Se for diferente (ou o secret não existir), no
   SQL Editor copie o valor: `select decrypted_secret from vault.decrypted_secrets where name = '<nome da linha que vale>';`
   e salve-o como `CRON_SECRET_TOKEN` na mesma tela de secrets. Se algo de fora (um nó do n8n, um agendador) usava o
   valor antigo, atualize lá também.
3. **Os demais devem existir.** O agente lista os nomes (nunca os valores):

| Secret | Functions que leem | Se faltar (falha fechada) |
|---|---|---|
| `CAKTO_WEBHOOK_SECRET` | `cakto-webhook` | Responde erro e nenhum pagamento é processado. Deve ser o mesmo configurado na Cakto. |
| `CRON_SECRET_TOKEN` | `process-recurring-transactions`, `daily-transaction-reminder`, `process-scheduled-webhooks`, `schedule-user-webhooks`, `novo-usuario-webhook` | Chamadas com esse segredo recebem 401: lembrete e avisos param. |
| `N8N_WEBHOOK_SECRET` (novo) | `daily-transaction-reminder`, `process-scheduled-webhooks`, `schedule-user-webhooks`, `novo-usuario-webhook` | Nada é enviado ao n8n (lembrete, avisos, boas-vindas). |
| `LOVABLE_API_KEY` | `ai-agent`, `ai-financial-insights`, `interpretar-lancamento`, `support-agent` | A IA não responde. Já deve existir (projeto do Lovable). |
| `OPENAI_API_KEY` | `ai-financial-agent`, `ai-support-agent`, `ai-tax-agent` | Elas respondem erro 500. Nada no app as chama (remoção pendente, D-03): se não existe, não precisa criar. Não apague o que existir: confira antes se o n8n as usa. |
| `DEVELOPER_VALID_KEYS` | `validate-developer-key` | Nenhuma chave de desenvolvedor é aceita. Troque agora se o passo 1, item 3, pediu. |
| `N8N_WEBHOOK_BASE_URL` (opcional) | as mesmas do n8n | Usa o endereço atual do n8n, que está no código. |
| `ALLOWED_ORIGINS` (opcional) | functions chamadas pelo navegador | Valem os domínios `financy.site`, o preview do Lovable e localhost. |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` são criados pelo próprio Supabase: não mexa.

### 3.5 Edge functions e tipos (etapa 5 do prompt)

O agente publica as 15 edge functions e confere o `verify_jwt` de cada uma contra `supabase/config.toml`. O
`cakto-webhook` **precisa** ficar com `verify_jwt = false`: com `true`, a Cakto recebe 401 e nenhum pagamento entra.

- **Mudaram desde a versão publicada:** `ai-agent`, `ai-financial-agent`, `ai-financial-insights`, `cakto-webhook`,
  `daily-transaction-reminder`, `interpretar-lancamento` (nova) e `support-agent`. O código compartilhado
  (`_shared`) também mudou, e quase todas o usam: por isso todas são publicadas.
- **Nenhuma function é removida.** A remoção das que não têm uso (`ai-financial-agent`, `ai-support-agent`,
  `ai-tax-agent`, `validate-developer-key`, `get-main-dashboard`) é a decisão pendente D-03.
- O agente também confere que `src/integrations/supabase/types.ts` foi regenerado e que o build passa.

### 3.6 Administrador (no SQL Editor)

Fica fora do chat para o seu e-mail não ir para um arquivo do repositório. Troque `<seu e-mail>` pelo e-mail da conta
no Financy (mantenha as aspas):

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

### 3.7 Teste no preview (etapa 6 do prompt)

O agente testa o que consegue e diz o que não testou. Você marca o resto no preview:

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
- [ ] O assistente responde "qual meu saldo?" com o mesmo valor do Início.
- [ ] "Resumo do mês" (fim do Início) num plano com IA avançada (Pessoal Plus ou Empresa Pro) gera o texto; num plano
  sem (Pessoal ou Empresa) mostra os planos que têm e "Ver planos".
- [ ] No Safari do iPhone, em DRE → "Pacote do contador" (Empresa Pro), os **dois** arquivos baixam (o Safari pode
  pedir permissão para o segundo).
- [ ] Com o admin: `/admin/suporte`, `/admin/parametros-fiscais` e `/auditoria/webhooks-cakto` abrem.

## 4. Cakto

A URL do webhook **não muda**:
`https://hbyozfmpsgbxofcetdez.supabase.co/functions/v1/cakto-webhook`

Enquanto os links não entrarem no catálogo, os cartões de plano mostram **"Em breve"** e ninguém consegue assinar.
Se ainda não tiver os links, publique assim (passo 5) e faça este passo depois.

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

2. Envie no chat do Lovable o texto "Depois: links da Cakto" de `docs/PROMPT-LOVABLE.md`, com os 12 links no formato
   `https://pay.cakto.com.br/<código>` (sem `?...` e sem barra no final). Ela põe os links em
   `supabase/functions/_shared/planos.ts`, troca o teste que hoje exige os links vazios e publica de novo o
   `cakto-webhook`.
3. Publique o site de novo (passo 5) para os cartões de plano mostrarem os botões de assinar.

## 5. Publicar

Com os passos 3.1 a 3.7 sem erro e o relatório final do agente sem ❌ nem ⏸️ (⚠️ só no que você testou por fora),
clique em **Publicar** (ou "Atualizar") no Lovable. Só então o site publicado passa a usar o código novo.

No dia seguinte:

- [ ] Cron de recorrências: crie uma despesa mensal recorrente com data do mês passado. No dia seguinte (o job roda
  00:01 de Brasília) a nova ocorrência existe e a consulta abaixo mostra `succeeded`:
  `select j.jobname, d.status, d.start_time from cron.job_run_details d join cron.job j using (jobid) order by d.start_time desc limit 10;`
- [ ] `select status_code, left(content::text, 160), created from net._http_response order by created desc limit 10;`
  mostra 200 (401 = segredo do cron errado: refaça o passo 3.4, item 2).
- [ ] Rode `docs/sql/pos-deploy.sql` de novo: tudo `ok = true`.

## 6. Depois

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

## 7. Reversão

Só reverta o necessário. Em geral basta voltar o front e as functions; **o banco novo pode ficar**.

1. **Antes de publicar:** se algo falhou no preview, simplesmente não publique. O site publicado continua o antigo.
2. **Front e functions:** no GitHub, reverta o commit de merge (`git revert -m 1 <código do merge>` na `main`, ou o
   botão "Revert" do PR). Quando o Lovable receber a reversão, peça no chat: "Publique de novo todas as edge
   functions de supabase/functions, sem alterar código." e clique em **Publicar**. A `interpretar-lancamento` não
   existia antes: para tirá-la do ar, peça ao Lovable para removê-la ou rode
   `supabase functions delete interpretar-lancamento --project-ref hbyozfmpsgbxofcetdez`.
3. **Atenção, se o banco ficar novo com o app antigo:** os impostos que viraram despesas aparecem nos dois lugares, e
   as telas antigas não atualizam a despesa convertida.
4. **Banco (último recurso):** cada migração tem no topo um bloco `-- REVERSÃO:`. Rode-os em **ordem inversa** (15
   até 1), lendo cada um antes. Eles **apagam** o que foi criado depois do deploy (contas, transferências, contatos,
   orçamentos, perfis fiscais etc.). A outra opção é restaurar o backup, que perde tudo o que entrou depois dele.

## 8. Plano B: sem o agente do Lovable

Use se o Lovable recusar uma migração, mudar o SQL ou não conseguir publicar as functions. Pare o chat do Lovable
nesse ponto e continue daqui, no mesmo passo.

**Migrações pelo SQL Editor.** Para cada arquivo que falta, na ordem do passo 3.2: abra-o na `main` do GitHub (botão
"Copy raw file"), cole no SQL Editor e rode. Deve aparecer "Success". Se der erro, não rode o próximo. Ao terminar,
registre as 16 com o `supabase migration repair` do passo 3.2 (precisa do Supabase CLI:
`supabase login && supabase link --project-ref hbyozfmpsgbxofcetdez`). Uma migração que o Lovable já aplicou não
precisa ser repetida (reaplicar é seguro, menos a 14 depois de alguém excluir contatos).

**Functions pelo CLI**, na `main` atualizada (`git checkout main && git pull`):

```bash
for f in ai-agent ai-financial-agent ai-financial-insights ai-support-agent ai-tax-agent cakto-webhook \
  daily-transaction-reminder get-main-dashboard interpretar-lancamento novo-usuario-webhook \
  process-recurring-transactions process-scheduled-webhooks schedule-user-webhooks support-agent \
  validate-developer-key; do
  supabase functions deploy "$f" --project-ref hbyozfmpsgbxofcetdez --use-api
done
```

**Secrets pelo painel:** Edge Functions → Secrets, com os nomes da tabela do passo 3.4.

## 9. Notas das fases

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
