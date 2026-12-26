# Financy — Domínio, fluxos, regras e contratos

> Descreve o produto **como está no código** depois da reestruturação (fases 1 a 4). O deploy único ainda está
> pendente: o que está em produção é anterior. A descrição da linha de base (código em `95cc1c0`) está no
> histórico do git deste arquivo, e os problemas dela em [`AUDITORIA.md`](./AUDITORIA.md). Divergências conhecidas estão marcadas
> com ⚠. Decisões (D-xx) em [`ARQUITETURA-ALVO.md`](./ARQUITETURA-ALVO.md). O desenho aprovado está em
> [`superpowers/specs/2026-12-17-reestruturacao-produto-design.md`](./superpowers/specs/2026-12-17-reestruturacao-produto-design.md).

## 1. Visão geral

SaaS brasileiro de gestão financeira com dois modos, um por perfil: **pessoal** e **empresarial** (foco MEI e Simples
Nacional). Front em React 18 + TypeScript + Vite + Tailwind/shadcn + React Query (sincronizado pelo Lovable com a
`main`), Supabase (Postgres com RLS, Auth, Edge Functions em Deno), cobrança pela **Cakto**, WhatsApp pelo **n8n**
(fora do repositório) e IA no app pelo **Lovable AI Gateway** (Gemini). Três functions antigas, sem chamador, usam
OpenAI.

Regra fixa: **não há plano gratuito nem teste grátis**. Sem assinatura ativa o usuário só acessa Assinatura,
Configurações, Central de Ajuda e Suporte, e o banco recusa a escrita.

## 2. Atores

| Ator | Como interage |
|---|---|
| Usuário pessoal | Contas e cartões, lançamentos, orçamento, objetivos e relatórios. |
| Usuário empresarial | Contas, lançamentos, fluxo de caixa, DRE, impostos, clientes e fornecedores, folha e retirada do sócio. Também tem perfil pessoal. |
| Administrador | Papel `admin` em `user_roles`: atendimento (`/admin/suporte`), parâmetros fiscais (`/admin/parametros-fiscais`) e auditoria da Cakto (`/auditoria/webhooks-cakto`). |
| Cakto | Envia eventos de pagamento ao `cakto-webhook`. |
| n8n | Recebe boas-vindas, lembrete diário e avisos de renovação; opera o WhatsApp lendo e gravando no banco. |
| pg_cron | Recorrências, lembrete diário e avisos agendados. |

## 3. Entidades

Os tipos gerados (`src/integrations/supabase/types.ts`) são anteriores às migrações `202612*`; o que é novo está tipado
em `src/shared/lib/tabelasNovas.ts` e `src/shared/lib/rpcNovas.ts`.

### 3.1 Identidade
- `auth.users` → **`profiles`** (`nome_completo`, `email`, `telefone`, `settings`). Telefone normalizado para E.164 e
  único; a mudança é sincronizada com `validacao_n8n` (n8n).
- **`onboarding_data`** (1 por usuário) e **`user_roles`** (`admin`/`moderator`/`user`, função `has_role()`).

### 3.2 Perfis
- **`user_dashboards`**: `type` `personal` | `business`, um padrão por usuário. Todo dado financeiro pertence a um
  perfil.
- Limite por tipo, gravado pelo webhook em `user_subscriptions.features` (`max_perfis_pessoais`, `max_empresas`;
  `max_dashboards` continua como soma) e imposto pelo gatilho `validar_limite_de_dashboards`.

### 3.3 Contas, cartões e transferências
- **`contas_financeiras`**: tipo `corrente`, `poupanca`, `dinheiro`, `investimento` ou `cartao_credito`; saldo inicial;
  uma **principal** por perfil (criada por gatilho; não pode ser excluída nem arquivada). Cartão tem limite, dia de
  fechamento, dia de vencimento e conta de pagamento.
- **`transferencias`**: entre contas do mesmo perfil; tipos `transferencia`, `pagamento_fatura`, `aporte_objetivo`.
  Não é receita nem despesa.

### 3.4 Lançamentos
- **`receitas`** e **`despesas`**: descrição, categoria, valor, `status` (`paga`/`pendente`), `conta_id`, `data`
  (vencimento se pendente, dia do pagamento se paga), `data_pagamento`, `competencia` (dia 1 do mês), `contato_id`,
  `origem` (`app`, `whatsapp`, `assistente`, `importacao`, `recorrencia`, `open_finance`), parcelamento
  (`parcela_numero`, `parcela_total`, `grupo_parcelamento`), `vinculo_id` (retirada) e, nas despesas,
  `equipe_membro_id` (folha).
- O gatilho `preencher_lancamento` só completa o que falta (conta principal, competência, data de pagamento, origem;
  sem origem, gravação do backend é do WhatsApp). Um insert sem as colunas novas continua valendo.
- **Recorrência**: `tipo_recorrencia` (diária, semanal, quinzenal, mensal, bimestral, trimestral, semestral, anual) e
  `status_recorrencia`: próximas ocorrências "a pagar" (padrão no formulário) ou "já pago". No cartão é sempre paga.
  Geradas pelo cron, ao abrir o app e pelo botão "Processar agora".

### 3.5 Categorias
- Catálogo por tipo de perfil em `supabase/functions/_shared/categorias.ts`, com o grupo da DRE de cada uma.
- **`categorias_personalizadas`**: por perfil, com `grupo_dre`; exclusão lógica. Geridas em Configurações.
- Categoria fora do catálogo (ex.: texto livre do WhatsApp) aparece como "não classificado".

### 3.6 Orçamento, objetivos e aportes
- **`orcamentos`**: limite mensal por categoria do perfil; vale para todo mês.
- **`metas`** (objetivos): valor-alvo, prazo e `conta_id` opcional. `valor_atual` é a soma de **`metas_aportes`**
  (aporte positivo, resgate negativo); `progresso` e `status` são calculados por gatilho. Com conta no objetivo e conta
  de origem, o aporte gera uma transferência `aporte_objetivo`.

### 3.7 Contatos, folha e retirada (empresarial)
- **`contatos`**: clientes e fornecedores, únicos pelo nome sem acento e sem caixa. O gatilho liga o texto de
  `cliente`/`fornecedor` ao contato, criando se preciso.
- **`equipe_membros`** (a Folha): `tipo` `funcionario` ou `pro_labore`, valor, periodicidade e `dia_pagamento`. Salvar
  cria ou atualiza uma despesa recorrente "a pagar" (categoria Salários ou Pró-labore).
- **Retirada do sócio**: pró-labore ou distribuição de lucros; cria, ligadas por `vinculo_id`, uma despesa na empresa e
  uma receita no perfil pessoal. ⚠ Não se liga à Folha (D-21).

### 3.8 Perfil e parâmetros fiscais
- **`perfil_fiscal`** (por empresa): regime (`mei`, `simples`, `presumido`, `real`), anexo do Simples, atividade do
  MEI, UF e início da atividade.
- **`parametros_fiscais`**: chave, vigência, valor (JSON), fonte e marca de provisório. Todos leem; só o admin grava.
  Nenhum valor fiscal fica no código; todo resultado é estimativa.
- **`impostos`** (tabela antiga): os de valor fixo viraram despesas (categoria Impostos ou Impostos e taxas), inclusive
  os inseridos depois; percentuais ficam só nela. Nada é apagado.

### 3.9 Importação e Open Finance
`transacoes_externas` (revisão de extrato) e `conexoes_bancarias` (vazia). Ver [`OPEN-FINANCE.md`](./OPEN-FINANCE.md).

### 3.10 Assinatura e cobrança
- **`user_subscriptions`** (1 por usuário): `subscription_type`, `plan_id`, `plan_name`, `status` (`pending_payment`,
  `active`, `past_due`, `cancelled`, `refunded`, `expired`), `expires_at`, `billing_period` (`monthly`, `quarterly`,
  `yearly`), `features`, `cancelled_at`, `cakto_subscription_id`, `metadata`. Todo usuário novo nasce `pending_payment`.
- **Acesso** (`acessoAte`): com `status = 'active'` (ou `past_due`), vale até `expires_at` + 3 dias de carência; com `cancelled_at`
  (cancelamento agendado), só até `expires_at`. Sem `expires_at`, `active` não vence e `past_due` não dá acesso.
  `subscription_type = 'pending'` (nunca pagou) não dá acesso nem carência.
- **`payment_notifications`**: idempotência do pagamento e aviso "pagamento confirmado".
- `scheduled_webhooks` (avisos de renovação) e `cakto_webhook_logs` (auditoria). `subscribers` só é lida para o tier
  `developer`; `customer_subscriptions`, `usuarios_assinatura` e `free_trial_history` são legadas.

### 3.11 IA, suporte e auditoria
`ai_chat_sessions`/`ai_chat_messages`, `ai_conversations`, `ai_recognized_transactions` (n8n), `query_cache`,
`rate_limits`, `support_conversations`/`support_messages`, `support_escalations`, `error_catalog`,
`error_occurrences`, `security_audit_logs`, `section_tutorials`, `user_tour_progress`.

## 4. Fluxos

### 4.1 Cadastro → pagamento → uso
1. Cadastro por e-mail e senha → `profiles` → `user_subscriptions` `pending_payment`.
2. **Onboarding em 3 passos**, antes de qualquer tela: (1) tipo e nome do perfil, telefone e termos; (2) saldo da conta
   principal, cartão opcional e, na empresa, perfil fiscal; (3) primeiro objetivo, só no pessoal. Grava pela RPC
   `concluir_onboarding` (única escrita financeira antes do pagamento) e chama `novo-usuario-webhook`.
3. Sem assinatura ativa o app leva a `/assinatura`; o checkout da Cakto abre em nova aba. Plano sem link aparece como
   "Em breve".
4. `cakto-webhook` recebe o pagamento aprovado e, nesta ordem (`_shared/pagamentoCakto.ts`):
   - confere se já foi processado: linha em `payment_notifications` ou receita antiga com `cakto_transaction_id`;
   - **reivindica** o pagamento inserindo a linha em `payment_notifications` com `processed: true` (índice único);
   - atualiza `user_subscriptions` (soma a duração ao que resta da assinatura ativa); se falhar, apaga a
     reivindicação para o reenvio da Cakto funcionar;
   - atualiza `subscribers` e agenda os avisos de renovação;
   - marca `processed: false`, para o front mostrar a confirmação.
5. **O pagamento não vira receita do cliente (D-02):** é receita do Financy. As receitas "Pagamento de assinatura"
   gravadas antes ficam como estão; não há botão para excluí-las em lote (decisão pendente).
6. O front consulta `payment_notifications` (a cada 10 s enquanto bloqueado e ao voltar para a aba), recarrega a
   assinatura e marca a notificação como vista.

### 4.2 Lançamentos
- **Formulário** em Lançamentos (parcelas no cartão, recorrência, competência na empresa, cliente ou fornecedor).
- **Lançamento rápido** (barra do Início e "+ Lançar"): texto ou foto → `interpretar-lancamento` devolve um rascunho →
  o usuário confere e salva. Nada é gravado sem confirmação.
- **Assistente** e **WhatsApp**: gravam direto, com a origem marcada.
- **Importação** (OFX, CSV, planilha): revisão em `transacoes_externas` → `confirmar_importacao`.
- Ações atômicas por RPC: `criar_compra_parcelada`, `marcar_como_pago`, `pagar_fatura`.

### 4.3 Folha e retirada
`salvar_membro_folha` grava a pessoa e a despesa recorrente; desligar ou excluir encerra a recorrência.
`registrar_retirada` cria os dois lados; editar valor ou data em um atualiza o outro; `excluir_retirada` apaga o par.

### 4.4 Resumo do mês com IA
Cartão no fim do Início, nos dois modos. Só gera com clique, para o mês atual ou o anterior. `ai-financial-insights`
exige o recurso `ia_avancada` (403 `RECURSO_DO_PLANO`, antes de ler dados ou gastar o limite), monta os números pelas
regras de `_shared` e guarda cache de 6 h. Sem o recurso, o cartão mostra os planos que o incluem.

### 4.5 Assistente e suporte
- `ai-agent`: consulta e lança pelas regras de `_shared` (os mesmos números do Início e da DRE). Conta desconhecida:
  pergunta qual; gasto "no cartão" sem dizer qual vai para o único cartão ativo ou pergunta "Em qual cartão?"; categoria fora do catálogo vira `outros`; data futura fora do cartão nasce pendente; não exclui
  retirada do sócio.
- `support-agent` e Central de Ajuda descrevem o produto a partir de `_shared/produto.ts` e das perguntas por modo;
  escalam para atendimento humano.

### 4.6 Renovação, falha e cancelamento
O tipo do evento decide o caminho (`rotaDoEvento`); o `status` do payload só vale quando o tipo é desconhecido (um
`subscription_canceled` com status `paid` é cancelamento; `subscription_created` não ativa).
`purchase_approved`/`subscription_renewed` reativam e limpam `cancelled_at`; `subscription_renewal_refused` →
`past_due` (só a partir de `active`/`past_due`, senão `pending_payment`; mantém o acesso até o fim da carência; depois,
"pagamento em atraso"). `purchase_refused` não muda nada para quem ainda tem acesso, inclusive em carência ou com
cancelamento agendado (R-F4-13, a resposta traz o status mantido em `new_status`); sem acesso, → `pending_payment`.
`pix_gerado`, `boleto_gerado`, `picpay_gerado` e `openfinance_nubank_gerado` só gravam `pending_payment` quando não há
assinatura ou ela já está `pending_payment`/`inactive`.

Cancelamento e expiração:
- **Cancelamento simples (D-11):** com período pago em aberto, a linha continua `active` com `cancelled_at` e o acesso
  vai até `expires_at`, sem carência; depois a situação é "cancelada". Sem período em aberto, `cancelled` na hora.
- **Estorno e chargeback:** `refunded` e `expires_at` = agora (corta na hora).
- **Outra assinatura (D-18):** se o evento traz ids e nenhum é o da assinatura atual, nada muda (resposta
  `ignored`, `code: other_subscription`, aviso no log). Sem ids, vale a assinatura encontrada pelo e-mail.
  Cancelamento e recusa gravam o id do evento em `metadata.last_event_transaction_id`: `metadata.transaction_id`
  continua o do pagamento aprovado, e o estorno posterior desse pedido ainda é reconhecido.
- **Carência (D-12):** vencida sem cancelamento (inclusive renovação recusada), o acesso continua por 3 dias.
- **Avisos (`avisoDaAssinatura`, R-F4-16):** em carência com `active`, "Aguardando a confirmação da renovação. Seu
  acesso continua até …", sem planos (o vencimento é calculado pela function e a cobrança da Cakto pode só estar
  atrasada; uma nova compra abriria uma segunda assinatura). Com `past_due`, antes ou durante a carência, "Não
  recebemos a renovação. Seu acesso continua até … Atualize a forma de pagamento na Cakto, pelo link do e-mail da
  compra.", também sem planos (D-22). Os planos aparecem só no cancelamento agendado e para quem está sem acesso.
  Os avisos ficam no banner e em `/assinatura`.
- **Aviso de renovação (D-17):** a até 3 dias do vencimento, "Sua assinatura renova em N dias.", sem botão de pagamento.

### 4.7 Lembrete e avisos (n8n)
- 23:00 UTC: `daily-transaction-reminder` envia ao n8n quem não lançou nada no dia, só entre os que têm acesso ativo
  (inclusive carência e desenvolvedor) e telefone (D-13).
- `schedule-user-webhooks` agenda avisos 5 dias antes, 1 dia antes e no vencimento; às 10:00 UTC
  `process-scheduled-webhooks` envia os do dia.

## 5. Regras de negócio

| # | Regra | Onde |
|---|---|---|
| R1 | Sem assinatura ativa: só Assinatura, Configurações, Ajuda e Suporte; escrita recusada no banco e nas functions. | `src/app/rotas.ts`, policies restritivas, `_shared/acesso.ts` |
| R2 | Assinatura ativa = desenvolvedor, ou `status` `active`/`past_due` até `expires_at` + 3 dias (só até `expires_at` se cancelada). | `_shared/assinatura.ts`, `tem_assinatura_ativa` e limites de perfis |
| R3 | Resultado do período ("sobrou no mês") = receitas pagas − despesas pagas pela `data`; pendentes e transferências não entram. | `_shared/financeiro.ts` |
| R4 | Saldo da conta = inicial + pagos ± transferências, até hoje; saldo disponível não soma cartões nem arquivadas. | `_shared/financeiro.ts`, `resumoDeContas.ts` |
| R5 | Compra no cartão é despesa paga no dia; o caixa sente no pagamento da fatura. Compra no dia do fechamento ou depois vai para a fatura seguinte; parcelas, uma por fatura. | `_shared/cartao.ts` |
| R6 | DRE por competência, pagos e pendentes; no empresarial o "lucro do mês" é o da DRE. | `_shared/dre.ts` |
| R7 | Fluxo realizado pela data de pagamento; projeção de 30, 60 e 90 dias com pendentes, faturas e recorrências. | `_shared/fluxoCaixa.ts` |
| R8 | Impostos e salários entram uma vez, como despesas. | categorias do catálogo |
| R9 | Orçamento = despesas pagas e pendentes do mês por categoria; avisos em 80% e 100%. | `_shared/orcamento.ts` |
| R10 | Aporte com conta de destino é transferência, não gasto. | `registrar_aporte` |
| R11 | Teto do MEI e RBT12 contam só a receita bruta; valores vêm de `parametros_fiscais`. | `_shared/fiscal.ts` |
| R12 | Alertas por regra (sem IA), no Início e no sino. | `_shared/alertas.ts` |
| R13 | Limites diários da IA: assistente 50, lançamento rápido 60, resumo do mês 40, suporte 60. | cada function |
| R14 | Dinheiro em centavos no cálculo; datas `AAAA-MM-DD` sem fuso; "hoje" de `America/Sao_Paulo`. | `_shared/dinheiro.ts`, `datas.ts` |

## 6. Planos e oferta

Catálogo único em `supabase/functions/_shared/planos.ts`.

| Plano | Mensal | Trimestral | Anual | Perfis | Recursos |
|---|---|---|---|---|---|
| Pessoal | 24,90 | 59,90 | 179,90 | 1 pessoal | — |
| Pessoal Plus | 39,90 | 97,90 | 299,90 | 3 pessoais | IA avançada |
| Empresa | 59,90 | 149,90 | 499,90 | 1 empresa + 1 pessoal | — |
| Empresa Pro | 119,90 | 299,90 | 999,90 | 3 empresas + 1 pessoal | IA avançada, exportação para o contador |

- Todos incluem WhatsApp e assistente (uso justo). Durações de 30, 90 e 365 dias.
- ⚠ As 12 ofertas novas ainda não têm link de checkout no catálogo ("Em breve") até serem criadas na Cakto.
- Os 10 planos antigos continuam reconhecidos pelo webhook, fora da venda, com os limites do equivalente; o Plus
  Empresarial antigo mantém a IA avançada.

## 7. Contratos externos (não quebrar)

### 7.1 Cakto → `cakto-webhook`
- URL: `https://hbyozfmpsgbxofcetdez.supabase.co/functions/v1/cakto-webhook`, `POST`, `verify_jwt = false`.
- Autenticação: header `x-webhook-signature: sha256=<hmac>` do corpo cru **ou** `secret` no corpo, contra
  `CAKTO_WEBHOOK_SECRET`.
- Corpo `{ event, data }`; o parser (`_shared/cakto.ts`) aceita vários caminhos. O tipo do evento decide o caminho; o
  `status` só vale para tipo desconhecido. O plano é identificado pelo id da oferta, pelo `plan_id` dos metadados ou
  pelo nome do produto/oferta; sem identificar, responde 422.
- Resposta: 200 processado ou ignorado, 202 perfil ainda não existe, 4xx/5xx erro (a Cakto reenvia).

### 7.2 Functions → n8n
Base `https://central-financy-n8n.y8enlt.easypanel.host/webhook` (`N8N_WEBHOOK_BASE_URL` opcional), sempre com o header
`x-financy-secret` (`N8N_WEBHOOK_SECRET`; sem ele a chamada falha).

| Webhook | Origem | Payload |
|---|---|---|
| `/Novo-Usúario` | `novo-usuario-webhook` | `{ nome, email, telefone, data_cadastro, user_id }` |
| `/verificar-transacoes` | `daily-transaction-reminder` | `{ data, hora_verificacao, total_usuarios, usuarios: [{ nome, email, telefone, user_id }] }` |
| `/centro-de-dados-relacionais` | `process-scheduled-webhooks` | `{ nome, email, telefone, user_id, event_type: renovacao5\|renovacao1\|renovacao0, webhook_id }` |

### 7.3 n8n → banco (a confirmar com os workflows)
Contrato até prova em contrário: `validacao_n8n`, `ai_recognized_transactions`, `profiles.telefone`,
`receitas`/`despesas` (colunas e slugs atuais), `user_dashboards`, `user_subscriptions` e toda RPC ou function sem
chamador no front. ⚠ O paywall do WhatsApp depende do n8n (D-04).

### 7.4 pg_cron
| Job | Agenda (UTC) | Alvo |
|---|---|---|
| `process-recurring-transactions` | `1 3 * * *` | SQL direto (`processar_*_recorrentes`) |
| `daily-transaction-reminder` | `0 23 * * *` | function homônima |
| `process-scheduled-webhooks-daily` | `0 10 * * *` | `process-scheduled-webhooks` |

Os jobs que chamam functions enviam `x-cron-secret`, lido do Vault (`cron_secret` ou `cron_secret_token`), igual ao
secret `CRON_SECRET_TOKEN`.

### 7.5 Edge functions
| Function | `verify_jwt` | Chamador | Autenticação no código |
|---|---|---|---|
| `cakto-webhook` | false | Cakto | secret/HMAC |
| `ai-agent` | false | assistente | usuário + assinatura |
| `ai-financial-insights` | false | Resumo do mês | usuário + `ia_avancada` + posse do perfil |
| `interpretar-lancamento` | true | lançamento rápido | usuário + assinatura + posse do perfil |
| `support-agent` | true | chat de suporte | usuário |
| `novo-usuario-webhook` | false | onboarding | usuário (o próprio) ou chamador interno |
| `process-recurring-transactions` | false | chamador interno | cron ou service role |
| `daily-transaction-reminder`, `process-scheduled-webhooks` | true | cron | chamador interno |
| `schedule-user-webhooks` | true | `cakto-webhook` | chamador interno |
| `ai-financial-agent`, `ai-support-agent`, `ai-tax-agent`, `validate-developer-key`, `get-main-dashboard` | true | nenhum (D-03) | usuário |

Secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `CAKTO_WEBHOOK_SECRET`,
`CRON_SECRET_TOKEN`, `N8N_WEBHOOK_SECRET`, `LOVABLE_API_KEY`, `OPENAI_API_KEY`, `DEVELOPER_VALID_KEYS`; opcionais
`N8N_WEBHOOK_BASE_URL` e `ALLOWED_ORIGINS`.

### 7.6 RPCs chamadas pelo front
`concluir_onboarding`, `criar_compra_parcelada`, `marcar_como_pago`, `pagar_fatura`, `confirmar_importacao`,
`registrar_aporte`, `salvar_membro_folha`, `registrar_retirada`, `excluir_retirada`, `excluir_dashboard`,
`apagar_meus_dados`, `processar_transacoes_recorrentes_usuario`, `ensure_user_has_subscription`,
`get_user_profile_data`, `request_human_support`.

## 8. Telas

Menus em `src/app/rotas.ts`. Grupo "Conta" (os dois modos): Assinatura, Configurações, Central de Ajuda e Suporte.

| Rota | Tela | Modo | O que faz |
|---|---|---|---|
| `/login` | Entrar | — | Entrar, cadastrar, recuperar senha. |
| `/dashboard` | Início | os dois | Lançamento rápido, indicadores, alertas e Resumo do mês. Pessoal: orçamento, próximas contas, cartões, objetivos. Empresa: fluxo projetado, vencimentos, impostos, DRE do mês, cartões. |
| `/lancamentos` | Lançamentos | os dois | Lista única com filtros, a pagar e a receber, parcelas, recorrências, planilhas; retirada na empresa. |
| `/contas` | Contas e cartões | os dois | Saldos, faturas, transferir, pagar fatura, importar extrato. |
| `/orcamento` | Orçamento | pessoal | Limites por categoria. |
| `/metas` | Objetivos | pessoal | Objetivos com aportes e resgates. |
| `/relatorios` | Relatórios | pessoal | Gráficos e exportação; na empresa leva à DRE. |
| `/fluxo-caixa` | Fluxo de caixa | empresarial | Diário, mensal e projeção. |
| `/dre` | DRE | empresarial | DRE gerencial, ponto de equilíbrio, pacote do contador. |
| `/impostos` | Impostos | empresarial | Perfil fiscal, teto do MEI, calendário, DAS efetivo, Fator R, simulador CBS/IBS, distribuição de lucros. |
| `/cadastros` | Cadastros | empresarial | Clientes e fornecedores; folha. |
| `/agentes-ia` | Assistente de IA | os dois | Chat do `ai-agent`. |
| `/assinatura`, `/configuracoes`, `/ajuda`, `/suporte` | Conta | os dois | Planos; perfil, perfis, categorias e exclusão de dados; perguntas e guias; chat e atendimento. |
| `/admin/suporte`, `/admin/parametros-fiscais`, `/auditoria/webhooks-cakto` | Administração | admin | |

Endereços antigos redirecionam (menção histórica das telas que saíram): `/receitas` e `/despesas` → `/lancamentos`;
`/equipe` (Equipe) → `/cadastros?aba=folha`; `/fechamento` (Fechamento de Caixa) → `/fluxo-caixa`; `/categorias` →
`/configuracoes#categorias`.
