# Reestruturação de produto do Financy — design

> Status: **aguardando aprovação**. Base: `main` em `49e3dc2`. Decidido em três rodadas de perguntas
> (16–17/12/2026); o resumo das respostas está na §16. Complementa `docs/DOMINIO.md`, `docs/AUDITORIA.md` e
> `docs/ARQUITETURA-ALVO.md` — onde este documento diverge deles, vale este.

## 1. Intenção

Transformar o Financy num app de finanças **simples, validado pelo mercado e profissional**, com dois modos que
continuam separados por perfil (pessoal e empresarial) e trocáveis a qualquer momento:

- **Pessoal**: o essencial que os apps mais bem avaliados do Brasil (Mobills, Organizze) já provaram — contas e
  cartões com fatura e parcelas, orçamento por categoria, contas a pagar, objetivos — num app mais enxuto, com o
  lançamento por WhatsApp que eles não têm.
- **Empresarial** (foco MEI e Simples Nacional): o núcleo dos sistemas de gestão para pequenas empresas (Conta Azul,
  Nibo, Granatum) — contas a pagar e a receber, fluxo de caixa realizado e projetado, DRE gerencial — mais
  ferramentas fiscais que esse público realmente pede (teto do MEI, DAS, Fator R) e o que é útil da reforma
  tributária, sem virar ERP fiscal.

**Por quê:** hoje os dois modos são as mesmas telas com nomes trocados, não há DRE, o lucro tem cinco cálculos
diferentes e há métricas sem base (pró-labore = 11% do lucro, "nota de 100 pontos"). Ninguém usa o app hoje, o que dá
liberdade para refazer o produto sem migração de clientes.

## 2. Metas, não-metas e anti-metas

**Metas**
1. Uma regra financeira única, usada por todas as telas, pelo assistente e pelos relatórios (§5).
2. Modo pessoal com 7 itens de menu; modo empresarial com 8; conta e suporte num grupo à parte.
3. DRE gerencial por competência e fluxo de caixa por data de pagamento, no padrão do mercado.
4. Ferramentas fiscais para MEI/Simples e da reforma tributária baseadas em parâmetros atualizáveis, sempre como
   estimativa.
5. Lançamento no app tão rápido quanto no WhatsApp (texto ou foto interpretados pela IA).
6. Base pronta para contratar um agregador de Open Finance, já usada pela importação de extrato OFX/CSV.
7. Novos planos (4 planos × 3 períodos).
8. Backend verificado: migrações e testes SQL no banco local, `deno check`, testes Vitest, build, lint e CI verdes.

**Não-metas (fora desta entrega)**
- Mudar o n8n ou os fluxos do WhatsApp (ficam como estão; trocar o n8n por Node ou outra ferramenta é projeto futuro).
- Contratar agregador de Open Finance ou sincronizar bancos.
- Emitir nota fiscal, boleto ou cobrança Pix; apuração fiscal oficial.
- Acesso de outras pessoas ao mesmo perfil (sócio, contador, cônjuge).
- Subcategorias, centro de custo, projetos, estoque.
- App nativo; notificações push.

**Anti-metas (seria fracasso mesmo funcionando)**
- Perder a identidade visual (cores, fontes, logos, modo claro/escuro).
- Quebrar o lançamento pelo WhatsApp.
- Mostrar número fiscal como se fosse oficial, ou número fixo no código que envelhece sem aviso.
- Telas com mais campos e mais menus que hoje: cada recurso novo substitui algo ou fica atrás de "mais opções".
- Prometer na oferta o que o app não faz ("ilimitado" onde há limite, recurso que não existe).

## 3. Restrições

- Regras do `CLAUDE.md`: não alterar `.env`, `project_id`, `client.ts`/`types.ts` gerados, `lovable-tagger`, bloco
  `server` do Vite, lockfiles; front sem variável de ambiente nova; migração antiga nunca é editada (só novas,
  idempotentes, sem perda de dados, com reversão comentada); commits atômicos em português.
- **Contratos preservados**: URL e payload do `cakto-webhook`; jobs do cron; tudo que o n8n pode usar —
  `receitas`/`despesas` (colunas atuais e slugs de categoria atuais), `user_dashboards`, `validacao_n8n`,
  `ai_recognized_transactions`, `profiles.telefone`, `user_subscriptions`, functions e RPCs sem chamador no front.
  Colunas novas nessas tabelas são **opcionais** (nulas ou com padrão) e preenchidas por gatilho quando o n8n não
  as envia.
- Nenhum dado é apagado. Tabelas que deixam de ser usadas pelo front (ex.: `impostos`) ficam como estão.
- RPCs novas ficam fora de `types.ts` até a regeneração: tipadas em `src/shared/lib/rpcNovas.ts`.
- Esta sessão publica numa branch só (`claude/modest-maxwell-dra02s`): **um PR, organizado por fase**.
- O banco de produção não é gerenciado pelo Lovable: migrações são aplicadas pelo SQL Editor/CLI do Supabase (ou
  pelo agente do Lovable, se o dono preferir), **antes** do merge na `main`.

## 4. Abordagens consideradas

| | Abordagem | Prós | Contras | Decisão |
|---|---|---|---|---|
| A | **Evoluir as tabelas atuais** (`receitas`, `despesas`, `metas`, `equipe_membros`, `user_dashboards`) com colunas opcionais e criar tabelas novas para o que não existe (contas, transferências, orçamento, contatos, perfil fiscal, parâmetros, importação) | n8n continua gravando sem mudança; reaproveita RLS, paywall, recorrência e testes existentes; migrações pequenas e reversíveis | Duas tabelas de lançamento (receita e despesa) continuam separadas | **Escolhida** |
| B | Tabela única `lancamentos` + views com gatilhos `INSTEAD OF` para manter `receitas`/`despesas` | Modelo mais limpo | Risco alto de quebrar o n8n (insert em view, ids, RLS); reescreve recorrência, paywall e testes | Descartada |
| C | Projeto Supabase novo, do zero | Sem legado | Perde contratos (Cakto, n8n, cron), exige reconfigurar tudo; não há ganho que pague o risco | Descartada |

**Front:** reconstruir as telas **dentro do design system atual** (tokens, fontes, logos, componentes shadcn) com
dados por domínio em React Query, aposentando o `AppContext` à medida que cada domínio é refeito. Um redesenho visual
completo foi descartado (anti-meta de identidade).

**Regras puras** continuam em `supabase/functions/_shared/*.ts`, testadas no Vitest e reexportadas em
`src/shared/lib` — as novas: `financeiro.ts` (regra única), `cartao.ts`, `dre.ts`, `fluxoCaixa.ts`, `fiscal.ts`
(MEI, Simples, Fator R, reforma), `orcamento.ts`, `categorias.ts` (catálogo com grupo da DRE), `ofx.ts`.

## 5. Modelo financeiro (regra única — D-01 aprovado)

### 5.1 Conceitos
- **Perfil** (`user_dashboards`): pessoal ou empresarial. Todo dado pertence a um perfil. A divisão e a troca de
  perfis continuam como hoje.
- **Conta** (`contas_financeiras`): onde o dinheiro está — corrente, poupança, dinheiro, investimento ou **cartão de
  crédito**. Todo perfil tem uma **conta principal** (criada automaticamente).
- **Lançamento**: receita ou despesa, com `status` `paga`/`pendente`, `valor` positivo e uma conta.
- **Transferência** (`transferencias`): movimento entre contas do mesmo perfil (inclui pagamento de fatura e aporte a
  objetivo). **Não** é receita nem despesa.
- **Datas do lançamento**
  - `data`: vencimento (se pendente) ou dia em que foi pago (se paga) — semântica atual, usada pelo n8n.
  - `data_pagamento`: dia real da baixa (preenchida ao marcar como paga; igual a `data` se já nasce paga).
  - `competencia`: mês a que o valor pertence (padrão = mês de `data`). Só aparece no formulário empresarial, em
    "mais opções".

### 5.2 Fórmulas
| Indicador | Regra |
|---|---|
| Resultado do período ("sobrou no mês" no pessoal) | Σ receitas pagas − Σ despesas pagas com `data` no período. Pendentes nunca entram. Transferências nunca entram. |
| Saldo de uma conta | `saldo_inicial` + receitas pagas − despesas pagas + transferências recebidas − enviadas, até hoje. |
| Saldo disponível | Soma dos saldos das contas que **não** são cartão. |
| Fatura do cartão | Despesas no cartão da fatura de referência − pagamentos de fatura (transferências para o cartão). |
| A receber / a pagar | Lançamentos pendentes, separados em vencidos, próximos 7/30 dias e depois. |
| Fluxo de caixa realizado | Entradas e saídas de caixa por `coalesce(data_pagamento, data)`; compras no cartão entram no caixa pelo pagamento da fatura, não pela compra. |
| Fluxo de caixa projetado | Saldo disponível + a receber − a pagar − faturas a vencer + ocorrências futuras de recorrências, por dia/semana/mês. |
| DRE | Lançamentos **pagos e pendentes** por `competencia`, agrupados pelo grupo DRE da categoria (§8.4). |

Impostos e salários entram no resultado **uma vez**, como despesas (categoria Impostos, Salários, Pró-labore) —
nada mais é somado "por fora".

### 5.3 Cartão de crédito
- Campos: limite, dia de fechamento, dia de vencimento, conta usada para pagar a fatura.
- A compra no cartão é uma despesa **paga** na conta do cartão (o consumo aconteceu); o saldo do cartão fica negativo
  e representa a fatura aberta.
- **Fatura de referência** (função pura `cartao.ts`): compra antes do dia de fechamento cai na fatura do mês; no dia
  do fechamento ou depois, na do mês seguinte; o vencimento é o dia de vencimento do mês da fatura (ou do mês seguinte,
  se vencimento < fechamento).
- **Parcelado**: uma compra de N parcelas gera N despesas (`parcela_numero`, `parcela_total`,
  `grupo_parcelamento`), uma em cada fatura, com `competencia` no mês da respectiva fatura e `data` = data da compra
  + (n − 1) meses (dia ajustado ao fim do mês quando preciso); o resto da divisão em centavos vai na primeira parcela.
  Assim cada parcela pesa no mês da sua fatura, no resultado e no orçamento.
- **Pagar fatura** = transferência da conta de pagamento para o cartão (valor sugerido = fatura fechada).

### 5.4 Recorrência
- Mesmo motor atual (`proxima_data`, `processar_*`), com as periodicidades que o banco já suporta expostas no
  formulário (D-20): semanal, quinzenal, mensal, bimestral, trimestral, semestral, anual.
- Cada recorrência escolhe como gerar as próximas ocorrências: **"a pagar"** (pendente — padrão, vira conta a pagar)
  ou **"já pago"** (débito automático, cartão) (D-14).
- A folha usa recorrências (§8.6).

## 6. Perfis e planos

### 6.1 Limites por tipo de perfil
O limite deixa de ser um total e passa a ser por tipo, gravado em `user_subscriptions.features`
(`max_perfis_pessoais`, `max_empresas`; `max_dashboards` continua gravado como soma, por compatibilidade). O gatilho
`validar_limite_de_dashboards` conta por tipo quando as chaves novas existem e usa a regra antiga caso contrário.

### 6.2 Catálogo (aprovado)
| Plano | Mensal | Trimestral | Anual | Perfis | Inclui |
|---|---|---|---|---|---|
| **Pessoal** | 24,90 | 59,90 | 179,90 | 1 pessoal | Tudo do modo pessoal + WhatsApp + assistente |
| **Pessoal Plus** | 39,90 | 97,90 | 299,90 | 3 pessoais | + IA avançada (resumo do mês e insights) |
| **Empresa** | 59,90 | 149,90 | 499,90 | 1 empresa + 1 pessoal | Tudo do modo empresarial e do pessoal + WhatsApp + assistente |
| **Empresa Pro** | 119,90 | 299,90 | 999,90 | 3 empresas + 1 pessoal | + IA avançada + exportação para o contador |

- Durações: 30, 90 e 365 dias; `billing_period` `monthly`/`quarterly`/`yearly`.
- Recursos com bloqueio por plano: só `ia_avancada` e `exportacao_contador`, além dos limites de perfis. Todo o resto
  vale para qualquer plano do tipo. Exportar PDF/planilha de cada tela vale para todos; `exportacao_contador` é o
  **pacote do mês** num arquivo só (planilha com abas Lançamentos, DRE, Fluxo de caixa, A pagar/A receber e Contatos,
  mais o PDF da DRE) pronto para enviar ao contador.
- Textos da oferta sem "ilimitado" onde há limite: a IA do app tem uso justo (hoje 50 mensagens/dia); o WhatsApp é
  descrito como "lance por texto, áudio ou foto".
- Conexão bancária (Open Finance) será um **adicional** de ~R$ 14,90/mês quando o agregador for contratado; não
  aparece na oferta antes disso.
- **Planos antigos** (`personal_plus_*`, `personal_pro_*`, `business_*`) continuam reconhecidos pelo webhook e
  recebem os limites do plano novo equivalente; ficam escondidos da tela de venda. Ninguém precisa de preço mantido
  (não há assinantes ativos).

### 6.3 Cakto
O dono cria as 12 ofertas na Cakto e envia os links. O catálogo guarda o link de cada plano; plano sem link aparece
com o botão de assinar desativado ("em breve"). O webhook identifica o plano pelo `plan_id` dos metadados, pelo id da
oferta no link ou pelo nome do produto/oferta (contrato atual).

## 7. Modo pessoal

Menu: `Início · Lançamentos · Contas e cartões · Orçamento · Objetivos · Relatórios · Assistente`
Grupo "Conta": `Assinatura · Configurações · Central de Ajuda · Suporte`.

**Início**
```
Olá, Ana                                             [Pessoal ▾]
┌ Lançar: "almoço 35 no pix"                       📷  Enviar ┐
Saldo em contas  R$ 3.240 · Faturas abertas R$ 1.120 · Sobrou no mês R$ 860
Orçamento de dezembro  ███████░░ 72%   ⚠ Mercado 95%
Próximas contas (7 dias)  Aluguel 05/01 R$ 1.500 · Internet 08/01 R$ 99
Cartões   Nubank — fecha 28/12 — R$ 780
Objetivos Reserva de emergência ███░░ 35%
Alertas   2 contas vencidas · Fatura fecha em 3 dias
```

**Lançamentos**: entradas e gastos na mesma lista, com filtro (tipo, status, conta, categoria, período, busca).
Pendente com vencimento é conta a pagar/receber; ação "marcar como pago" pede data e conta. Formulário curto (valor,
descrição, categoria, data, conta, status); "mais opções": parcelas (só cartão), recorrência, observação. A
categoria pode ser criada dentro do formulário.

**Contas e cartões**: lista de contas com saldo; cartões com fatura atual, fechada, vencimento e limite usado;
transferir; pagar fatura; importar extrato (§9.2).

**Orçamento**: limite mensal por categoria de gasto, que se repete todo mês; barra de progresso; aviso em 80% e 100%
no app; "copiar do mês anterior" e sugestão pela média dos últimos 3 meses.

**Objetivos**: valor-alvo, prazo e conta de destino opcional. O progresso vem dos **aportes** (`metas_aportes`); um
aporte com conta de destino é uma transferência (não conta como gasto). Status calculado: em andamento, concluído
(≥ alvo) ou atrasado (prazo passou). Sugestão de quanto guardar por mês até o prazo.

**Relatórios**: gastos por categoria, evolução de entradas × gastos (6/12 meses), orçado × realizado; exportar PDF e
planilha.

**Saem do modo pessoal**: tela "Contas e Compromissos" (os registros viram contas a pagar — §10.4), tela de
Categorias (vai para Configurações), painel básico × avançado, "Inteligência Financeira Básica", Impostos.

## 8. Modo empresarial

Menu: `Início · Lançamentos · Contas e cartões · Fluxo de caixa · DRE · Impostos · Cadastros · Assistente`
Grupo "Conta": `Assinatura · Configurações · Central de Ajuda · Suporte`.

### 8.1 Início
```
┌ Lançar: "recebi 1.200 do cliente Maria no pix"   📷  Enviar ┐
Saldo em caixa R$ 18.400 · A receber 30d R$ 9.100 · A pagar 30d R$ 6.300 · Lucro de dez (DRE) R$ 4.250 (21%)
Fluxo projetado 90 dias  [gráfico de linha com saldo previsto; alerta se ficar negativo]
Vencimentos  3 atrasados (R$ 1.900) · próximos 7 dias: pagar R$ 2.100 · receber R$ 3.400
Impostos     DAS de dezembro ~R$ 312 vence 20/01 · Teto do MEI 64%
DRE do mês   Receita 20.000 · Margem de contribuição 46% · Resultado 21%
```
No empresarial o "lucro do mês" exibido é sempre o da DRE (competência, inclui pendentes), para bater com a tela DRE;
o caixa aparece separado (saldo, a receber, a pagar). No pessoal, "sobrou no mês" é o resultado pago da §5.2.

### 8.2 Lançamentos
Como no pessoal, com: cliente (receitas) ou fornecedor (despesas) escolhido do cadastro (ou criado na hora), mês de
competência em "mais opções", e a visão "a receber / a pagar" com atrasados em destaque.

### 8.3 Fluxo de caixa (substitui Fechamento de Caixa)
- **Diário** e **Mensal**: saldo inicial, entradas, saídas, saldo final; realizado × previsto; filtro por conta.
- **Projeção** de 30, 60 e 90 dias com o saldo previsto dia a dia e o primeiro dia de saldo negativo, se houver.
- Exportar PDF e planilha.

### 8.4 DRE gerencial (por competência)
```
(+) Receita bruta
(−) Impostos sobre vendas (DAS, ISS, ICMS → CBS/IBS)
(=) Receita líquida
(−) Custos variáveis (mercadoria/insumo, comissões, taxas de cartão e plataformas, frete)
(=) Margem de contribuição (R$ e %)
(−) Despesas fixas: pessoal · pró-labore · ocupação · administrativas · marketing
(=) Resultado operacional
(±) Resultado financeiro (rendimentos, juros, multas, tarifas bancárias)
(−) IRPJ/CSLL (só Presumido e Real)
(=) Lucro líquido (R$ e %)
Abaixo da linha (não entra no lucro): distribuição de lucros · investimentos · empréstimos · aportes de sócios
```
- Colunas: mês selecionado e comparação lado a lado de 3, 6 ou 12 meses; % sobre a receita bruta (análise vertical);
  variação contra o mês anterior.
- **Ponto de equilíbrio** = despesas fixas ÷ margem de contribuição %.
- Cada categoria pertence a **um grupo fixo** da DRE (catálogo em `_shared/categorias.ts`); a categoria personalizada
  escolhe o grupo ao ser criada (padrão: administrativas). Lançamentos com categoria desconhecida (ex.: texto livre
  vindo do WhatsApp) caem em "não classificado" com atalho para reclassificar.
- Clique numa linha abre os lançamentos que a compõem.

Catálogo empresarial (slugs atuais mantidos; novos marcados com +):

| Grupo DRE | Receitas | Despesas |
|---|---|---|
| Receita bruta | `vendas`, `servicos`, `outros` | — |
| Impostos sobre vendas | — | `impostos` |
| Custos variáveis | — | `fornecedores`, +`mercadorias-insumos`, +`comissoes`, +`taxas-cartao-plataformas`, +`frete` |
| Pessoal | — | `salarios`, +`encargos-beneficios` |
| Pró-labore | — | +`pro-labore` |
| Ocupação | — | `aluguel`, +`energia-agua-internet` |
| Administrativas | — | `tecnologia`, `outros`, +`contabilidade`, +`taxas-licencas` |
| Marketing | — | `marketing` |
| Resultado financeiro | `juros-rendimentos` | +`tarifas-bancarias`, +`juros-multas` |
| IRPJ/CSLL | — | +`irpj-csll` |
| Abaixo da linha | +`emprestimos-recebidos`, +`aportes-socios` | +`distribuicao-lucros`, +`investimentos`, +`emprestimos-pagos` |

Catálogo pessoal: entradas `salario`, `renda-extra`, `vendas-pessoais`, `outros`, +`pro-labore-lucros`,
+`rendimentos`, +`reembolsos`; gastos `alimentacao`, `moradia`, `transporte`, `educacao`, `saude`, `lazer`, `outros`,
+`contas-da-casa`, +`assinaturas`, +`compras`, +`cuidados-pessoais`, +`impostos-taxas`, +`dividas`, +`viagens`.

### 8.5 Impostos
**Perfil fiscal** (por empresa): regime (`mei`, `simples`, `presumido`, `real`), anexo do Simples (I–V), atividade
do MEI (comércio/indústria, serviços, ambos), UF, início da atividade. Pedido no onboarding da empresa e editável.

Ferramentas (todas com o selo "estimativa — confirme com seu contador" e a data/fonte do parâmetro usado):
1. **Teto do MEI**: faturamento acumulado no ano × teto vigente (proporcional ao mês de abertura no 1º ano), com
   alerta em 80%, 100% e 120% (acima de 20% o desenquadramento é retroativo). Faturamento = receitas do grupo
   "Receita bruta" (nunca empréstimos, aportes ou rendimentos), pagas, por `data` no ano-calendário.
2. **Calendário fiscal** gerado pelo regime: DAS (dia 20), DASN-SIMEI (31/05), DEFIS (31/03) e o que mais o
   parâmetro trouxer; cada obrigação vira conta a pagar com um toque ("lançar"), na categoria Impostos.
3. **Alíquota efetiva do DAS** (Simples): RBT12 (receita bruta dos 12 meses anteriores, por competência) e anexo →
   alíquota efetiva e provisão do mês ("guarde R$ X para o DAS").
4. **Monitor do Fator R** (Simples, serviços): (salários + encargos + pró-labore dos últimos 12 meses) ÷ RBT12; meta
   de 28% para o Anexo III; mostra quanto de pró-labore falta para atingir.
5. **Simulador da reforma 2027**: CBS e IBS sobre as vendas menos o crédito estimado das compras de fornecedores, para
   Presumido e Real; para Simples, explicação curta de "regime normal × híbrido" e do efeito no crédito do cliente B2B;
   linha do tempo 2026 → 2033.
6. **Alerta de distribuição de lucros**: soma do que a empresa lançou como distribuição de lucros a uma pessoa no mês;
   aviso acima de R$ 50 mil (retenção de 10% da Lei 15.270/2025), com a ressalva das regras do Simples.

**Parâmetros fiscais** (`parametros_fiscais`): chave, vigência, valor (JSON) e fonte, mantidos pelo admin. Sementes
com as fontes oficiais na data da implementação: teto do MEI, valores do DAS-MEI, tabelas dos Anexos I–V da
LC 123/2006, alíquotas de teste/referência da CBS e do IBS por ano, limite e alíquota da retenção sobre dividendos.
Onde as fontes divergem (ex.: CBS 2027), o valor fica marcado como provisório. O admin edita os parâmetros numa tela
simples (`/admin/parametros-fiscais`: lista, vigência, valor em JSON e fonte).

No simulador da reforma, conta como compra com crédito estimado a despesa paga a fornecedor nos grupos custos
variáveis, ocupação, administrativas e marketing; pessoal, pró-labore, impostos, resultado financeiro e abaixo da
linha não geram crédito.

### 8.6 Cadastros
- **Clientes e fornecedores** (`contatos`): nome, tipo (cliente, fornecedor, ambos), documento e contato opcionais.
  Visão "quem me deve" (a receber por cliente, atrasados) e "a quem devo". Nomes já gravados em `cliente`/`fornecedor`
  viram contatos na migração; texto livre que chega do WhatsApp é associado pelo nome (sem diferenciar maiúsculas e
  acentos) e cria o contato se não existir.
- **Folha** (substitui Equipe): pessoa, tipo (funcionário ou pró-labore), valor, periodicidade e dia de pagamento.
  Salvar cria/atualiza uma **recorrência de despesa a pagar** vinculada (categoria Salários ou Pró-labore). Desligar
  encerra a recorrência. Encargos (INSS/FGTS) podem ser lançados como recorrências próprias.

### 8.7 Retirada do sócio
Botão "Retirada" na empresa: escolhe pró-labore ou distribuição de lucros, valor, data e o perfil pessoal de destino.
Cria, ligados por `vinculo_id`, uma despesa na empresa (`pro-labore` → DRE; `distribuicao-lucros` → abaixo da linha) e
uma receita no perfil pessoal (`pro-labore-lucros`). Excluir um apaga o par.

## 9. Recursos comuns

### 9.1 Lançamento rápido
Barra no Início e botão flutuante em todas as telas. Texto livre ou foto de comprovante → nova function
`interpretar-lancamento` (Lovable AI Gateway, `LOVABLE_API_KEY` já existente; exige assinatura ativa e limite de uso
pelo `_shared/acesso.ts`) devolve um rascunho (tipo, valor, descrição, categoria, data, conta, parcelas, cliente/
fornecedor). O usuário confere e confirma; nada é gravado sem confirmação. Sem IA disponível, abre o formulário com o
texto na descrição.

### 9.2 Importação de extrato e base de Open Finance
- `conexoes_bancarias` (provedor, id externo do item, instituição, status, último sync, validade do consentimento) —
  vazia até o agregador ser contratado.
- `transacoes_externas`: área de revisão comum a todas as origens (`ofx`, `csv`, futuramente `pluggy`/`belvo`…), com
  `id_externo` único por conta e provedor (detecção de duplicados), sugestão de categoria (mesma descrição → mesma
  categoria já usada; senão IA) e status pendente de revisão / importada / ignorada.
- Contas guardam `provedor` e `id_externo` para o vínculo futuro.
- Importação OFX (parser puro `ofx.ts`) e CSV (reaproveita a importação de planilha).
- Documento `docs/OPEN-FINANCE.md`: comparativo de agregadores (Pluggy ~R$ 2.500/mês com até 500 conexões; Belvo
  R$ 1.500–6.000/mês; TecnoSpeed R$ 1.500 + R$ 540/mês; Klavi sob consulta), conta de equilíbrio (~170 assinantes
  com o adicional de R$ 14,90), requisitos (LGPD, consentimento, webhook de sync, secrets) e o passo a passo de
  integração.

### 9.3 Alertas
Calculados por regra (sem IA): orçamento em 80%/100%, contas vencendo em 3 dias e vencidas, fatura fechando, saldo
projetado negativo em 30 dias, teto do MEI, Fator R abaixo de 28%. Mostrados no Início e num sino no topo.

### 9.4 IA
- Assistente (chat) em todos os planos, atualizado para a regra única e para contas e cartões.
- "Resumo do mês" (IA avançada): botão que gera a análise do período com base nos números da regra única.
- Saem: "Inteligência Financeira Básica", "Alertas Inteligentes" com nota de 100 pontos, "pró-labore recomendado".

## 10. Dados (migrações novas)

### 10.1 Tabelas novas
Todas com `user_id`, `dashboard_id`, `created_at`/`updated_at`, RLS do dono com posse do perfil e as policies
restritivas de escrita do paywall (como as tabelas atuais).

| Tabela | Colunas principais |
|---|---|
| `contas_financeiras` | `nome`, `tipo` (corrente, poupanca, dinheiro, investimento, cartao_credito), `saldo_inicial`, `data_saldo_inicial`, `principal` (1 por perfil), `arquivada`, `cor`, `icone`, `limite`, `dia_fechamento`, `dia_vencimento`, `conta_pagamento_id`, `provedor`, `id_externo`, `conexao_id` |
| `transferencias` | `conta_origem_id`, `conta_destino_id`, `valor`, `data`, `descricao`, `tipo` (transferencia, pagamento_fatura, aporte_objetivo), `meta_id` |
| `orcamentos` | `categoria`, `categoria_personalizada`, `valor_mensal`, `ativo` (único por perfil + categoria) |
| `metas_aportes` | `meta_id`, `valor`, `data`, `transferencia_id` |
| `contatos` | `nome`, `nome_normalizado`, `tipo`, `documento`, `email`, `telefone` |
| `perfil_fiscal` | `dashboard_id` (PK), `regime`, `anexo_simples`, `atividade_mei`, `uf`, `inicio_atividade` |
| `parametros_fiscais` | `chave`, `vigencia_inicio`, `vigencia_fim`, `valor` (jsonb), `fonte`, `provisorio` — leitura para autenticados, escrita só admin |
| `conexoes_bancarias` | `provedor`, `item_id_externo`, `instituicao`, `status`, `ultimo_sync`, `consentimento_expira_em` |
| `transacoes_externas` | `conta_id`, `provedor`, `id_externo`, `data`, `descricao`, `valor` (com sinal), `status`, `categoria_sugerida`, `lancamento_tipo`, `lancamento_id`, `payload` |

### 10.2 Colunas novas (todas opcionais)
- `receitas` e `despesas`: `conta_id`, `data_pagamento`, `competencia`, `contato_id`, `origem` (app, whatsapp,
  assistente, importacao, recorrencia, open_finance), `parcela_numero`, `parcela_total`, `grupo_parcelamento`,
  `vinculo_id`, `equipe_membro_id` (só despesas), `id_externo`, `status_recorrencia` (pendente/paga para as próximas
  ocorrências).
- `metas`: `conta_id`. `valor_atual` passa a ser mantido por gatilho a partir dos aportes (compatível com quem lê).
- `equipe_membros`: `tipo` (funcionario, pro_labore), `dia_pagamento`.
- `categorias_personalizadas`: `grupo_dre`; escopo por perfil (D-06).

### 10.3 Gatilhos e RPCs
- Ao criar perfil: cria a conta principal (e backfill para os perfis existentes).
- Ao gravar receita/despesa: `conta_id` nulo → conta principal do perfil; `competencia` nula → mês de `data`;
  `data_pagamento` nula e status paga → `data`; `origem` nula e gravação pelo `service_role` → `whatsapp`;
  `cliente`/`fornecedor` em texto sem `contato_id` → acha ou cria o contato.
- RPCs atômicas: `criar_compra_parcelada`, `pagar_fatura`, `marcar_como_pago`, `registrar_retirada`,
  `salvar_membro_folha`, `confirmar_importacao` — todas com guarda de dono e assinatura ativa.
- `processar_*_recorrentes` respeitam `status_recorrencia`; o cron de recorrências chama SQL direto (já previsto).

### 10.4 Migração de dados (sem apagar nada)
- Cada perfil ganha a conta principal com `saldo_inicial` vindo do onboarding (`saldo_conta + saldo_carteira`) no
  perfil padrão.
- `impostos` → despesas na categoria `impostos` (ou `impostos-taxas` no pessoal): pago → `paga`, senão `pendente`,
  `data` = vencimento, recorrência mapeada; marcação `legado_imposto_id` torna a migração idempotente. Registros
  percentuais não são convertidos (ficam na tabela antiga). A tabela `impostos` não é apagada.
- `cliente`/`fornecedor` distintos → `contatos`.
- `equipe_membros` ativos → tipo funcionário, dia de pagamento 5, com recorrência criada.

## 11. WhatsApp e n8n

Nada muda no n8n. Garantias: colunas e slugs atuais aceitos; colunas novas preenchidas por gatilho; payloads enviados
ao n8n idênticos. Lançamento do WhatsApp aparece com a marca "via WhatsApp" e cai na conta principal; categoria fora
do catálogo fica "não classificado" com atalho para reclassificar. As functions que chamam o n8n exigem o secret
`N8N_WEBHOOK_SECRET` (falham fechadas sem ele): no deploy ele é criado com um valor aleatório, e o n8n pode ignorar o
header `x-financy-secret` até ser atualizado.

## 12. Identidade visual e acessibilidade

- Mantidos: verde da marca (`--primary` 142°), DM Sans no texto e Space Grotesk nos títulos, logos atuais, modo claro
  e escuro, componentes shadcn e o layout com barra lateral (desktop) e menu lateral (celular).
- Padrão de número: valores em BRL com cor só para o sinal (verde entrada, vermelho saída) e sempre com texto/ícone
  junto (não depender só da cor).
- WCAG 2.1 AA: contraste 4,5:1, foco visível, todos os campos com rótulo, navegação por teclado, áreas de toque de
  44 px no celular, `aria-live` nos avisos, respeito a "reduzir movimento".
- Pensado primeiro para o celular: no celular, o menu tem barra inferior com Início, Lançamentos, botão "+ Lançar",
  Orçamento (pessoal) ou Fluxo de caixa (empresarial) e "Mais" (resto do menu). As rotas antigas (`/receitas`,
  `/despesas`, `/impostos`, `/fechamento`, `/equipe`, `/categorias`) redirecionam para as novas.

## 13. O que sai

Telas: Fechamento de Caixa (→ Fluxo de caixa), Relatórios no empresarial (→ DRE e Fluxo), Impostos e Taxas /
Contas e Compromissos (→ Lançamentos e nova tela Impostos), Categorias (→ Configurações), Equipe (→ Cadastros/Folha),
painel básico × avançado (→ um Início por modo). Componentes: `DashboardAvancado`, `InteligenciaFinanceiraBasica`,
"Alertas Inteligentes", métricas de pró-labore 11% e nota de 100 pontos. O tour guiado é reescrito para os menus novos.
Functions, tabelas e RPCs antigas **ficam** (contrato com o n8n e D-03 não aprovado).

## 14. Entrega, verificação e deploy

**Fases** (commits atômicos; app funcionando a cada commit; um PR em rascunho):
1. **Fundação**: regra única e regras puras com testes; migrações das tabelas/colunas/gatilhos/RPCs com testes SQL;
   correção do segredo do cron (aceita `cron_secret` ou `cron_secret_token`); catálogo de planos novo e webhook
   (trimestral, limites por tipo, planos antigos); contas e cartões, transferências, lançamentos unificados, marcar
   como pago, lançamento rápido, importação OFX/CSV e base de Open Finance; Início comum.
2. **Modo pessoal**: menu, Início, Orçamento, Objetivos com aportes, Relatórios, Configurações (categorias),
   migração de "Contas e Compromissos".
3. **Modo empresarial**: Início, Fluxo de caixa, DRE, Impostos (perfil fiscal, parâmetros e as 6 ferramentas),
   Cadastros (contatos e folha), Retirada do sócio, onboarding com perfil fiscal.
4. **Fechamento**: assistente e insights na regra única, suporte com os planos novos, tour, textos da oferta,
   `docs/OPEN-FINANCE.md`, atualização de `DOMINIO`/`ARQUITETURA-ALVO`/`CLAUDE.md`, guia de deploy e prompt do Lovable.

**Verificação (cada fase)**: `npm run typecheck`, `npm run lint` (0 erros), `npm test` (regras novas cobertas: fatura e
parcelas, regra única, fluxo, DRE, MEI/DAS/Fator R/reforma, orçamento, limites de plano, OFX), `npm run build`,
`scripts/db/apply-migrations.sh` + `scripts/db/testes/rodar.sh` (RLS, paywall e gatilhos das tabelas novas;
compatibilidade de um insert "estilo n8n" sem as colunas novas), `scripts/deno/checar-functions.sh`. Telas conferidas
por screenshots (Playwright, com as chamadas ao Supabase simuladas) em claro/escuro e celular/desktop.

**Deploy único no fim** (passo a passo + prompt do Lovable entregues na fase 4):
1. Secrets: `N8N_WEBHOOK_SECRET` (novo, aleatório), conferir `CRON_SECRET_TOKEN` = valor do Vault
   `cron_secret_token`.
2. Aplicar, em ordem, as 5 migrações pendentes de 27/09 e as novas.
3. Papel admin da conta dona.
4. Deploy de todas as functions.
5. Links da Cakto no catálogo (12 ofertas).
6. Merge do PR na `main` (o Lovable publica o front) e checklist no preview.

## 15. Decisões que tomei (para você conferir ao aprovar)

1. Compra no cartão conta como gasto no dia da compra; o caixa só sente no pagamento da fatura (§5.3).
2. Parcelas distribuídas uma por fatura, com competência no mês da fatura.
3. Recorrências geram "a pagar" por padrão, com opção "já pago" (D-14); periodicidades extras no formulário (D-20).
4. Categorias personalizadas por perfil (D-06), com grupo da DRE.
5. **Parar de gravar a receita "Pagamento de assinatura" no perfil do cliente** (D-02): é receita do Financy, não do
   cliente.
6. Cancelamento simples mantém o acesso até o fim do período pago; reembolso e chargeback cortam na hora (D-11).
7. Carência de 3 dias após o vencimento, com aviso, antes de bloquear (D-12).
8. Lembrete diário só para assinantes ativos com telefone (D-13) — mesmo payload para o n8n.
9. Cancelamento só afeta a assinatura com o mesmo `cakto_subscription_id` (D-18).
10. Aviso "sua assinatura renova em N dias" sem botão de pagamento para quem está ativo (D-17).
11. Onboarding enxuto em 3 passos: tipo e nome do perfil + telefone do WhatsApp; saldo da conta principal (e cartão,
    opcional) — na empresa, o perfil fiscal; primeiro objetivo (pessoal) ou nada (empresa).
12. No celular, barra inferior de navegação (§12).
13. Valores fiscais semeados com fonte e data; os divergentes marcados como provisórios.
14. `impostos` percentuais antigos não convertidos (não há usuários ativos).
15. Parcela n do cartão com `data` = compra + (n − 1) meses e competência no mês da fatura (§5.3).
16. No empresarial, o "lucro do mês" do Início é o da DRE; no pessoal, "sobrou no mês" é o resultado pago (§8.1).
17. "Exportação para o contador" = pacote mensal num arquivo; exportar cada tela vale para todos os planos (§6.2).
18. Teto do MEI e RBT12 contam só o grupo "Receita bruta" (§8.5); tela simples de parâmetros fiscais no admin.

## 16. Resumo das respostas (rodadas 1–3)

| Tema | Resposta |
|---|---|
| Deploy anterior | Nada aplicado em produção; Vault tem só `cron_secret_token`; sem admin → entra no deploy único do fim |
| Público empresarial | MEI e Simples; Presumido/Real com estimativas |
| Regra financeira única (D-01) | Aprovada |
| WhatsApp/n8n | Ficam como estão; trocar o n8n é projeto futuro |
| Planos e preços | Livres para mudar → 4 planos × mensal/trimestral/anual (§6.2); usuários atuais desconsiderados |
| Contas e cartões, orçamento, objetivos com aportes, lançamento rápido | Aprovados |
| Open Finance | Analisar; nesta entrega só a base para contratar o agregador (+ importação OFX/CSV) |
| Reforma e ferramentas fiscais | Regime + teto MEI, calendário, simulador CBS/IBS, alerta de dividendos + DAS efetivo e Fator R; sem nota fiscal |
| Acesso de outras pessoas | Fase futura |
| Menus | Pessoal e empresarial como nas §7 e §8 |
| DRE | Estrutura da §8.4, por competência |
| Clientes/fornecedores, retirada do sócio, folha, fim das métricas inventadas | Aprovados |
| Entrega | Fases num PR só, deploy único no fim, prompt do Lovable |
| Observação | Não perder a identidade visual; preservar o bom funcionamento |

## 17. Fora do escopo e futuro
Integração com agregador de Open Finance (com a base pronta); substituir o n8n; recursos novos no WhatsApp (escolher
cartão, consultar orçamento, alertas); acesso compartilhado (casal, sócio, contador); nota fiscal e cobrança; relatório
para a declaração do IR; app nativo e push.

## 18. Riscos
| Risco | Mitigação |
|---|---|
| n8n gravar algo que o gatilho novo recusa | Gatilhos só preenchem, nunca recusam; teste SQL com insert "estilo n8n" |
| Functions já publicadas pelo Lovable dependerem de RPCs que não existem em produção | O deploy único aplica as migrações antes; nada é publicado na `main` antes disso |
| Valores fiscais mudarem ou divergirem | Tabela de parâmetros com fonte, vigência e "provisório"; selo de estimativa |
| Escopo grande | Fases com verificação completa; cada recurso substitui algo existente |
| Links da Cakto não chegarem | Botão de assinar desativado por plano, sem quebrar a tela |
