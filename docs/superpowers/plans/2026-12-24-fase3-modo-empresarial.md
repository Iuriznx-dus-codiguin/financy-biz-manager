# Fase 3 — Modo empresarial: plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans
> para implementar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhamento.

**Objetivo:** deixar o modo empresarial com os 8 itens do spec: Início, Lançamentos, Contas e cartões, Fluxo de caixa,
DRE, Impostos, Cadastros e Assistente. Os itens novos são:
- **Fluxo de caixa** (diário, mensal e projeção de 30/60/90 dias) no lugar do Fechamento de Caixa;
- **DRE gerencial** por competência, com comparação de meses e o pacote do contador;
- **Impostos:** perfil fiscal e as 6 ferramentas sobre parâmetros atualizáveis;
- **Cadastros:** clientes e fornecedores, e a folha no lugar de Equipe;
- **Retirada do sócio:** a despesa na empresa e a entrada no perfil pessoal, ligadas;
- **Início empresarial** e o perfil fiscal no onboarding da empresa.

O app continua funcionando ao fim de cada commit, e o WhatsApp/n8n não muda.

**Arquitetura:**
- **Banco:** a fase 1 já deu contas, lançamentos unificados, competência e a regra única; a fase 2, categorias por
  perfil e a conversão de `impostos` (que já aceita o tipo do perfil). Esta fase acrescenta:
  - tabelas `perfil_fiscal`, `parametros_fiscais` e `contatos`;
  - colunas `categorias_personalizadas.grupo_dre`, `receitas/despesas.contato_id` e `vinculo_id`,
    `despesas.equipe_membro_id`, `equipe_membros.tipo` e `dia_pagamento`;
  - RPCs `salvar_membro_folha`, `registrar_retirada` e `excluir_retirada`.

  Tudo em 3 migrações novas.
- **Regras puras:** DRE, fluxo de caixa, fiscal e normalização de nomes ficam em `supabase/functions/_shared/*.ts`
  (o assistente da fase 4 reusa).
- **Telas:** leem o mesmo cache do React Query que Início e Contas já usam (lançamentos de todo o período). Nenhuma
  leitura nova de lançamentos é criada; contatos, folha, perfil e parâmetros têm consultas próprias.

**Stack:** React 18, TypeScript, Vite, Tailwind/shadcn, React Query, recharts, jsPDF e exceljs (carregados só ao
exportar); Supabase (Postgres/RLS); Vitest 3.2.4 via `npx`; Postgres 16 local com shim (`scripts/db`); Playwright
pré-instalado para as capturas.

**Spec:** `docs/superpowers/specs/2026-12-17-reestruturacao-produto-design.md` (§5.2, §6.2, §8, §9.3, §10, §11, §12,
§13 e §15). Base: planos das fases 1 e 2 (`docs/superpowers/plans/2026-12-17-fase1-fundacao.md` e
`2026-12-22-fase2-modo-pessoal.md`) já implementados neste branch.

**Fora desta fase (fase 4):**
- assistente e insights na regra única, suporte com os planos novos;
- reescrita do tour e dos textos da Central de Ajuda (os tours de Equipe, Fechamento e Impostos antigos ficam
  definidos, mas sem tela);
- contraste do `--primary`, `docs/OPEN-FINANCE.md`, atualização de `DOMINIO`/`ARQUITETURA-ALVO`/`CLAUDE.md`;
- guia de deploy e prompt do Lovable;
- decisão pendente: renomear categoria propaga para os lançamentos?

## Restrições globais

- **Arquivos intocáveis:** `.env`, o `project_id` de `supabase/config.toml`,
  `src/integrations/supabase/client.ts` e `types.ts`, o `lovable-tagger` e o bloco `server` de `vite.config.ts`, os
  lockfiles. O front não depende de variável de ambiente nova. `npm install` só com `--no-save`. Nenhuma dependência
  nova.
- **Migrações:**
  - Migração publicada nunca é editada: crie uma nova, idempotente, sem apagar dado, com `-- REVERSÃO:` comentada no
    cabeçalho.
  - As migrações `20261217*`, `20261222*` e `20261224*` deste branch nunca foram publicadas e podem ser corrigidas no
    próprio arquivo durante as rodadas de correção (R14). Função de uma fase anterior que esta fase muda é redefinida
    com `CREATE OR REPLACE` na migração nova, e a reversão aponta a definição anterior.
  - Nenhuma tabela ou coluna atual é renomeada ou apagada.
- **n8n:**
  - tabelas, colunas e slugs atuais continuam aceitos;
  - um insert sem as colunas novas funciona e recebe os valores por gatilho;
  - gatilhos só preenchem, nunca recusam um insert do n8n;
  - nenhum payload enviado ao n8n muda.
- **Identidade visual:** verde da marca (`--primary` 142°), DM Sans no texto e Space Grotesk nos títulos, logos atuais,
  claro/escuro, componentes shadcn de `src/components/ui`, barra lateral no desktop, menu lateral e barra inferior no
  celular.
- **Números:**
  - BRL, com cor só para o sinal (verde entrada, vermelho saída) e sempre com texto ou ícone junto;
  - percentuais com 1 casa (`21,3%`);
  - valor sem base (receita zero, divisão por zero) aparece como `—`, nunca `NaN`, `Infinity` ou `0%` inventado.
- **WCAG 2.1 AA:**
  - contraste 4,5:1, foco visível, todo campo com rótulo, navegação por teclado, toque de 44 px no celular;
  - `aria-live` nos avisos e respeito a `prefers-reduced-motion`;
  - gráficos com alternativa em texto ou tabela.
- **Dinheiro e datas:**
  - dinheiro em centavos inteiros no cálculo (`_shared/dinheiro.ts`);
  - datas `AAAA-MM-DD` sem fuso; "hoje" é o de `America/Sao_Paulo` (`_shared/datas.ts`);
  - mês de referência e competência são sempre o dia 1 (`AAAA-MM-01`).
- **Fiscal:** todo número fiscal aparece com o selo "Estimativa — confirme com seu contador" e a fonte e a vigência do
  parâmetro usado. Nenhum valor fiscal fica fixo no código: tudo vem de `parametros_fiscais`.
- **Tabelas e RPCs fora de `types.ts`:** acessadas só pelos helpers `src/shared/lib/tabelasNovas.ts` e
  `src/shared/lib/rpcNovas.ts`. Tabela ou RPC ausente (migração ainda não aplicada) não quebra a tela
  (`ehTabelaAusente`/`ehFuncaoAusente` de `src/shared/lib/erros.ts`).
- **Erros para o usuário:**
  - passam por `mensagemDeErro`/`erroDaFunction` (`src/shared/lib/erros.ts`);
  - erro de mutação dos hooks já vem traduzido: mostre `error.message`, sem passar de novo por `mensagemDeErro` (R18).
- **Assinatura:**
  - as seções novas (`fluxo-caixa`, `dre`, `cadastros`) e `impostos` ficam bloqueadas sem assinatura ativa;
  - `ALLOWED_SECTIONS_WHEN_BLOCKED` não muda;
  - RPC nova confere `minha_assinatura_ativa()` com a mensagem e o código de `registrar_aporte`.
- **Perfis:** telas exclusivas do empresarial entram em `BUSINESS_ONLY_SECTIONS` (o perfil pessoal volta ao Início).
  Nenhum dado de um perfil aparece em outro.
- **Textos:** em português do Brasil.
- **Commits:** atômicos, em português (Conventional Commits), adicionados por caminho, terminando com:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` e
  `Claude-Session: https://claude.ai/code/session_01TmiYnyCk71EGfhzAoJj6dJ`.

**Regras de cálculo desta fase:**
- **DRE:**
  - lançamentos **pagos e pendentes**, pela competência (`competencia`, ou o mês de `data` quando nula), agrupados
    pelo grupo DRE da categoria (`grupoDreDe`);
  - transferências nunca entram;
  - categoria desconhecida cai em "não classificado", que entra no lucro numa linha própria.
- **Lucro do mês no Início empresarial:** o lucro líquido da DRE do mês corrente (spec §8.1). O caixa aparece à parte.
- **Fluxo realizado:**
  - lançamentos **pagos** por `coalesce(data_pagamento, data)`, só nas contas que não são cartão e não estão
    arquivadas (o mesmo conjunto de `saldoDisponivel`);
  - lançamento sem conta é da principal;
  - transferência entre duas contas do conjunto não é entrada nem saída;
  - pagamento de fatura (transferência para cartão) é saída;
  - previsto = pendentes pela `data`.
- **Projeção:**
  - parte do saldo disponível de hoje;
  - soma as receitas pendentes e subtrai as despesas pendentes (vencidos entram em hoje);
  - subtrai as faturas a vencer;
  - soma as ocorrências futuras das recorrências.
- **Teto do MEI:** receitas do grupo "Receita bruta", **pagas**, por `data`, no ano-calendário.
- **RBT12 e Fator R:** as 12 competências anteriores ao mês de referência (o mês não entra), pagos e pendentes.
- **Simulador da reforma:**
  - vendas = receita bruta das 12 competências até o mês escolhido, inclusive;
  - compras com crédito = despesas **pagas** dos grupos custos variáveis, ocupação, administrativas e marketing, na
    mesma janela.
- **Distribuição de lucros:** despesas `distribuicao-lucros` com `data` no mês, pagas e pendentes, somadas por pessoa
  (cliente/fornecedor normalizado).

**Comandos de verificação** (usados nos passos):
- **Vitest de um arquivo:** `npx --yes vitest@3.2.4 run <arquivo>` (o fuso já vem do `vitest.config.mjs`).
- **Banco:**
  - suba o Postgres se preciso
    (`su pgrunner -c "/usr/lib/postgresql/16/bin/pg_ctl -D ~/data -o '-p 54399 -k /tmp' -l ~/pg.log start"`);
  - depois rode
    `dropdb -h /tmp -p 54399 -U postgres --if-exists financy_local && PGHOST=/tmp PGPORT=54399 scripts/db/apply-migrations.sh financy_local && PGHOST=/tmp PGPORT=54399 scripts/db/testes/rodar.sh financy_local`;
  - esperado: só as 3 falhas antigas conhecidas na aplicação (20250827211918, 20250918173518, 20250920201928) e
    "todos os testes SQL passaram";
  - migração nova ou editada: reaplique o arquivo pelo nome no banco já migrado
    (`psql -h /tmp -p 54399 -U postgres -d financy_local -v ON_ERROR_STOP=1 -q -f <arquivo>`) e rode os testes de
    novo. Isso prova a idempotência.
- **Functions:** `scripts/deno/checar-functions.sh` → sem erros.
- **Front:** `npm run typecheck && npm run lint && npm test && npm run build` → 0 erros de lint (os avisos que já
  existem podem ficar). O chunk principal não cresce mais de 10% sobre 786,51 kB: telas novas entram por
  `carregarPagina` em `src/App.tsx`.
- **Capturas:**
  - rode `npm run build` e depois
    `CAPTURAS_PERFIL=business CAPTURAS_DIR=<pasta> node scripts/ui/capturas.mjs <rotas>`;
  - os dados simulados das tabelas e RPCs novas entram em `scripts/ui/fixtures.mjs`, e a lista "não simuladas"
    impressa no fim precisa sair vazia para as rotas capturadas;
  - olhe as imagens, apague `dist/` e confira que não ficou processo `vite` vivo
    (`ps -eo pid,args | grep vite.js`).

## Foco de revisão

1. **Texto livre do WhatsApp como cliente/fornecedor:**
   - num perfil empresarial, "Maria Silva", "MARIA SILVA " e "maria silva" viram o mesmo contato;
   - receita e despesa com o mesmo nome deixam o contato como "ambos";
   - nome só com espaços não cria contato, e nome com 200 caracteres é cortado em 120;
   - o insert nunca é recusado, nem quando o contato não pode ser criado;
   - perfil pessoal não cria contato.

   Testado na Tarefa 5 (insert "estilo n8n" pelo `service_role`).
2. **Mês sem receita ou com margem negativa:**
   - percentuais, ponto de equilíbrio e variação contra um mês zerado aparecem como `—`;
   - nada mostra `NaN`, `Infinity` ou `-0`.

   Testado nas Tarefas 1 e 9.
3. **Parâmetro fiscal ausente, fora de vigência ou com JSON malformado** (o admin salvou errado):
   - só a ferramenta que depende dele mostra "Parâmetro indisponível — avise o suporte";
   - as outras continuam;
   - a vigência certa é escolhida na virada do ano (DAS-MEI de 2026 em 31/12, de 2027 em 01/01).

   Testado nas Tarefas 3 e 11.
4. **Competência diferente da data e lançamentos pendentes:**
   - a venda de 28/11 com competência dezembro pesa na DRE e no RBT12 de dezembro, e no fluxo e no teto do MEI pela
     data/pagamento;
   - a pendente entra na DRE e no previsto, mas não no realizado nem no teto do MEI.

   Testado nas Tarefas 1, 2 e 3 com os mesmos exemplos.
5. **Folha editada várias vezes:**
   - salvar de novo, mudar o valor, mudar o dia de pagamento, desligar e religar nunca deixam duas recorrências ativas
     do mesmo membro nem duas contas a pagar no mesmo mês;
   - excluir o membro encerra a recorrência.

   Testado na Tarefa 6.

## Decisões deste plano (interpretações do spec, para conferir)

1. **"Não classificado" entra no lucro** numa linha própria, "(±) Não classificado", antes do lucro líquido. Assim a
   DRE fecha com o total de receitas menos despesas fora do "abaixo da linha", e o atalho para reclassificar é a
   própria linha.
2. **Sinais na DRE:**
   - grupos de custo e despesa somam despesas − receitas;
   - receita bruta soma receitas − despesas;
   - resultado financeiro soma receitas − despesas (rendimentos entram positivos, tarifas negativas).
3. **Categoria personalizada "ambos":**
   - na despesa, vale o `grupo_dre`;
   - na receita, vale o `grupo_dre` só se for `receita_bruta`, `financeiro` ou `abaixo_da_linha`; senão,
     `receita_bruta`.
   - Sem grupo, o padrão é `receita_bruta` (receita) ou `administrativas` (despesa).
4. **Contatos só no empresarial:**
   - o gatilho não cria contato em perfil pessoal;
   - a despesa da folha não leva `fornecedor`, para o funcionário não virar "fornecedor" no cadastro;
   - renomear um contato não reescreve o texto dos lançamentos (mesma linha da decisão pendente sobre categorias).
5. **Pacote do contador:** um clique baixa 2 arquivos (`contador-AAAA-MM.xlsx` com as 5 abas e `dre-AAAA-MM.pdf`). O
   "num arquivo só" do spec vira a planilha única, porque compactar exigiria dependência nova.
6. **Retirada do sócio:**
   - sem perfil pessoal de destino, grava só a despesa da empresa;
   - editar valor, data ou competência de um lado propaga para o outro (gatilho);
   - excluir pela tela apaga o par (`excluir_retirada`). Não há gatilho de exclusão, para que excluir o perfil da
     empresa não apague entradas do perfil pessoal.
7. **Folha** (spec §8.6):
   - salvar reprograma as contas a pagar **pendentes futuras** do membro para o novo valor e o novo dia;
   - a última delas vira o modelo da recorrência "a pagar";
   - desligar só encerra a recorrência (as pendentes ficam para o usuário decidir);
   - excluir o membro encerra a recorrência;
   - as despesas vão para a conta principal (escolhe-se a conta ao marcar como pago).
8. **Parâmetros fiscais:**
   - uma linha por vigência; a reforma tem uma linha por ano;
   - sementes com as fontes abaixo (Tarefa 4): CBS de 2027 = 10,4% (Resolução do Senado nº 61/2026), não
     provisória;
   - 2028 em diante e o DAS-MEI de 2027 (decreto do salário mínimo ainda não publicado) ficam provisórios;
   - o IBS de referência é estimado em 16% (trava de 26,5% menos a CBS de 10,5%), provisório.
9. **Calendário fiscal:**
   - só MEI e Simples têm obrigações semeadas; Presumido e Real mostram a orientação de cadastrar os vencimentos do
     contador como contas a pagar;
   - o vencimento é o dia fixo, sem ajuste de feriado (o selo de estimativa cobre isso);
   - declarações (DASN-SIMEI, DEFIS) aparecem como lembrete e não têm botão "Lançar".
10. **DAS do Simples** com RBT12 = 0 (empresa nova) usa a alíquota nominal da 1ª faixa. RBT12 acima da última faixa
    mostra "acima do limite do Simples".
11. **Telas exclusivas do empresarial** (`fluxo-caixa`, `dre`, `cadastros`) voltam ao Início no perfil pessoal.
    `/impostos` continua indo para Lançamentos no pessoal (fase 2). `/metas` continua acessível no empresarial,
    fora do menu (nenhum dado some).
12. **Rotas antigas:** `/fechamento` → `/fluxo-caixa`; `/equipe` → `/cadastros?aba=folha`; `/relatorios` no
    empresarial → `/dre`.

---

### Task 1: Regras da DRE gerencial

**Arquivos:**
- Criar: `supabase/functions/_shared/dre.ts`, `supabase/functions/_shared/dre.test.ts`, `src/shared/lib/dre.ts`
  (reexport)
- Modificar: `supabase/functions/_shared/categorias.ts`, `supabase/functions/_shared/categorias.test.ts`

**Interfaces:**
- Consome: `GrupoDre`, `grupoDreDe`, `ROTULO_GRUPO_DRE` (`_shared/categorias.ts`); `LancamentoCategorizado`
  (`_shared/orcamento.ts`); helpers de centavos (`_shared/dinheiro.ts`); `inicioDoMes`, `somarMeses`
  (`_shared/datas.ts`).
- Produz:
  ```ts
  // categorias.ts
  export interface CategoriaPersonalizada { nome: string; tipo: TipoLancamento | 'ambos'; grupo_dre?: GrupoDre | null }
  export function gruposPermitidos(tipo: TipoLancamento | 'ambos'): GrupoDre[];
  export function grupoPadrao(tipo: TipoLancamento | 'ambos'): GrupoDre;
  // dre.ts
  export interface LancamentoDre extends LancamentoCategorizado { id?: number; contraparte?: string | null }
  export type LinhaDre =
    | 'receita_bruta' | 'impostos_vendas' | 'receita_liquida' | 'custos_variaveis' | 'margem_contribuicao'
    | 'pessoal' | 'pro_labore' | 'ocupacao' | 'administrativas' | 'marketing' | 'despesas_fixas'
    | 'resultado_operacional' | 'financeiro' | 'irpj_csll' | 'nao_classificado' | 'lucro_liquido';
  export interface DreMes {
    competencia: string;                       // AAAA-MM-01
    valores: Record<LinhaDre, number>;         // reais
    abaixoDaLinha: { entradas: number; saidas: number };
    quantidade: number;                        // lançamentos considerados
  }
  export const ORDEM_DRE: readonly LinhaDre[]; // a ordem da tabela da §8.4
  export function competenciaDe(l: { data: string; competencia?: string | null }): string;
  export function montarDre(ls: LancamentoDre[], competencia: string, personalizadas?: CategoriaPersonalizada[]): DreMes;
  export function dreDosMeses(ls: LancamentoDre[], ultimaCompetencia: string, meses: number,
    personalizadas?: CategoriaPersonalizada[]): DreMes[];  // do mais antigo ao mais recente
  export function percentualDaReceita(valor: number, receitaBruta: number): number | null; // fração; null se receita ≤ 0
  export function variacao(atual: number, anterior: number): number | null; // (atual − anterior) / |anterior|; null se anterior = 0
  export function pontoDeEquilibrio(d: DreMes): number | null;
  export function lancamentosDaLinha<T extends LancamentoDre>(ls: T[], competencia: string, grupo: GrupoDre,
    personalizadas?: CategoriaPersonalizada[]): T[];
  ```

**Regras:**
- **`gruposPermitidos`:**
  - `receita` → `receita_bruta`, `financeiro`, `abaixo_da_linha`;
  - `despesa` e `ambos` → `impostos_vendas`, `custos_variaveis`, `pessoal`, `pro_labore`, `ocupacao`,
    `administrativas`, `marketing`, `financeiro`, `irpj_csll`, `abaixo_da_linha`.
- **`grupoPadrao`:** `receita` → `receita_bruta`; senão, `administrativas`.
- **`grupoDreDe`** passa a achar a personalizada de tipo `ambos` para os dois tipos (decisão 3). A assinatura não muda
  e os testes atuais continuam passando. `ehNaoClassificada` herda a mudança: personalizada "ambos" listada conta
  como classificada.
- **`montarDre`:**
  - considera receitas e despesas pagas e pendentes com `competenciaDe(l) === competencia`;
  - `competenciaDe` = `inicioDoMes(competencia)` quando houver; senão, `inicioDoMes(data)`;
  - cada linha de grupo soma pela decisão 2;
  - `abaixo_da_linha` não entra em `valores`: receitas vão para `abaixoDaLinha.entradas` e despesas para `saidas`;
  - linhas calculadas:
    - `receita_liquida` = receita bruta − impostos;
    - `margem_contribuicao` = líquida − custos variáveis;
    - `despesas_fixas` = pessoal + pró-labore + ocupação + administrativas + marketing;
    - `resultado_operacional` = margem − fixas;
    - `lucro_liquido` = operacional + financeiro − IRPJ/CSLL + não classificado.
- **`dreDosMeses`:** competências de `ultimaCompetencia − (meses − 1)` até `ultimaCompetencia`.
- **`pontoDeEquilibrio`:**
  - `despesas_fixas ÷ (margem ÷ receita bruta)`, arredondado em centavos;
  - `null` quando a receita bruta ≤ 0 ou a margem ≤ 0.
- **`percentualDaReceita` e `variacao`:** nunca devolvem `NaN`, `Infinity` ou `-0`.
- **`lancamentosDaLinha`:** os lançamentos da competência cujo `grupoDreDe` é o grupo pedido (vale para
  `abaixo_da_linha` e `nao_classificado`).

- [ ] **Passo 1: escrever os testes que falham.** Fixture de dezembro (`'2026-12-01'`):
  - **receitas:**
    - `vendas` 10.000 paga (05/12);
    - `servicos` 5.000 **pendente** com `data` 10/01/2027 e competência dezembro;
    - `juros-rendimentos` 100 paga (15/12);
    - `emprestimos-recebidos` 2.000 paga (02/12);
    - `vendas` 700 paga em 28/11 com competência novembro.
  - **despesas:**
    - `impostos` 900 pendente com `data` 20/01/2027 e competência dezembro;
    - `fornecedores` 3.000 e `comissoes` 500;
    - `salarios` 2.000 e `pro-labore` 1.500;
    - `aluguel` 1.000, `tecnologia` 300 e `marketing` 400;
    - `outros` + personalizada "Brindes" (`grupo_dre: 'marketing'`) 120;
    - `tarifas-bancarias` 50, `distribuicao-lucros` 1.000 e `alimentacao` 80 (slug do pessoal: não classificado);
    - `fornecedores` 250 em 30/11 sem competência.

  Testes:
  - `dre de dezembro`:
    - receita bruta 15.000, impostos 900, líquida 14.100;
    - custos variáveis 3.500, margem 10.600;
    - pessoal 2.000, pró-labore 1.500, ocupação 1.000, administrativas 300, marketing 520, fixas 5.320;
    - operacional 5.280, financeiro 50, IRPJ/CSLL 0, não classificado −80, lucro líquido 5.250;
    - abaixo da linha: entradas 2.000 e saídas 1.000.
  - `percentuais`: `percentualDaReceita(10600, 15000)` ≈ 0,7067; `percentualDaReceita(5250, 15000)` = 0,35;
    `percentualDaReceita(100, 0)` = `null`.
  - `ponto de equilíbrio` = 7.528,30. Mês sem receita → `null`; margem negativa → `null`.
  - `variação`:
    - `variacao(110, 100)` = 0,1;
    - `variacao(90, -100)` = 1,9;
    - `variacao(5, 0)` = `null`;
    - `variacao(0, 0)` = `null`;
    - `Object.is(variacao(100, 100), -0)` é falso.
  - `competência`: a venda de 700 só aparece em novembro; os 250 de 30/11 sem competência caem em novembro.
  - `dreDosMeses(ls, '2026-12-01', 3)` → competências `2026-10-01`, `2026-11-01` e `2026-12-01`; outubro todo zerado,
    com `quantidade` 0.
  - `lancamentosDaLinha(..., 'marketing', personalizadas)` → os lançamentos de 400 e de 120;
    `'nao_classificado'` → o de 80.
  - Categorias:
    - `gruposPermitidos('receita')` tem 3 itens e não tem `marketing`;
    - `grupoPadrao('despesa')` = `administrativas`;
    - personalizada "Eventos" (`ambos`, `marketing`) → despesa `marketing`, receita `receita_bruta`;
    - personalizada "Diversos" (`ambos`, `abaixo_da_linha`) → `abaixo_da_linha` nos dois tipos.
- [ ] **Passo 2:** rodar `dre.test.ts` e `categorias.test.ts` → FALHAM.
- [ ] **Passo 3:** implementar `dre.ts`, o reexport e as mudanças de `categorias.ts`.
- [ ] **Passo 4:** rodar → PASSAM.
- [ ] **Passo 5: commit** `feat(dre): regra da DRE gerencial por competência e grupo das categorias personalizadas`

---

### Task 2: Regras do fluxo de caixa

**Arquivos:**
- Criar: `supabase/functions/_shared/fluxoCaixa.ts`, `supabase/functions/_shared/fluxoCaixa.test.ts`,
  `src/shared/lib/fluxoCaixa.ts` (reexport)

**Interfaces:**
- Consome: `ContaRegra`, `LancamentoRegra`, `TransferenciaRegra`, `saldoDaConta`, `dataEfetiva`
  (`_shared/financeiro.ts`); `DiasDoCartao`, `LancamentoCartao`, `referenciaDoLancamento`, `faturaDaReferencia`
  (`_shared/cartao.ts`); `ocorrenciasAte` (`_shared/recorrencia.ts`); helpers de `_shared/datas.ts` e
  `_shared/dinheiro.ts`.
- Produz:
  ```ts
  export type Granularidade = 'dia' | 'mes';
  export interface LinhaFluxo {
    inicio: string; fim: string;              // o dia, ou o dia 1 e o último dia do mês
    saldoInicial: number; entradas: number; saidas: number; saldoFinal: number;
    entradasPrevistas: number; saidasPrevistas: number;
  }
  export function fluxoRealizado(contas: ContaRegra[], ls: LancamentoRegra[], ts: TransferenciaRegra[],
    periodo: { inicio: string; fim: string }, granularidade: Granularidade, contaId?: string | null): LinhaFluxo[];
  export interface RecorrenciaProjecao {
    tipo: 'receita' | 'despesa'; valor: number; proximaData: string; tipoRecorrencia: string; diaAncora?: number | null;
  }
  export interface DiaProjecao { data: string; entradas: number; saidas: number; saldo: number }
  export interface Projecao {
    saldoInicial: number; dias: DiaProjecao[]; primeiroNegativo: string | null; menorSaldo: { data: string; valor: number };
  }
  export function projetarSaldo(e: {
    saldoInicial: number; hoje: string; dias: number;
    pendentes: LancamentoRegra[]; faturas: { vencimento: string; valor: number }[]; recorrencias: RecorrenciaProjecao[];
  }): Projecao;
  export function faturasAVencer(cartao: DiasDoCartao, ls: LancamentoCartao[], pagamentos: { valor: number; data: string }[],
    hoje: string, ate: string): { vencimento: string; valor: number }[];
  ```

**Regras:**
- **Contas consideradas** em `fluxoRealizado`: só `contaId`, quando informada; senão, as contas não arquivadas que não
  são cartão.
- **Linhas:** uma por dia ou por mês do período, em ordem.
  - `saldoInicial`/`saldoFinal` = soma de `saldoDaConta` das contas consideradas no dia anterior ao início e no fim
    da linha (lançamento sem conta é da principal).
  - `entradas`/`saidas` contam os mesmos movimentos que `saldoDaConta` conta (pagos, pela data efetiva, a partir de
    `data_saldo_inicial`).
  - Transferências entre duas contas consideradas não contam; de/para conta fora do conjunto, contam.
  - Invariante: `saldoInicial + entradas − saidas = saldoFinal` em toda linha.
- **Previsto:** pendentes das contas consideradas pela `data`: receitas em `entradasPrevistas`, despesas em
  `saidasPrevistas`.
- **`projetarSaldo`:**
  - uma entrada por dia, de `hoje` a `hoje + dias` (`dias + 1` itens);
  - pendentes com `data < hoje` entram em `hoje`; os da janela, na `data`; os de depois, fora; pagos são ignorados;
  - cada fatura é saída no vencimento;
  - cada recorrência gera as datas de `ocorrenciasAte(proximaData, tipoRecorrencia, hoje + dias, diaAncora)`, e as
    anteriores a hoje entram em hoje;
  - `saldo` é acumulado a partir de `saldoInicial`;
  - `primeiroNegativo` = primeira data com saldo < 0, ou `null`;
  - `menorSaldo` = o menor saldo (a primeira data, em empate).
- **`faturasAVencer`:**
  - valor por referência como em `resumoDoCartao` (despesas somam, estornos subtraem);
  - pagamentos até `hoje` abatem as referências mais antigas primeiro;
  - devolve as faturas com saldo > 0 e vencimento até `ate`; vencida e não paga sai com `vencimento = hoje`.

- [ ] **Passo 1: escrever os testes que falham.**
  - **Fixture do realizado:**
    - contas:
      - c1 corrente principal, saldo inicial 1.000 desde 30/11/2026;
      - c2 poupança 500, sem data;
      - k cartão (fecha dia 1, vence dia 10).
    - lançamentos:
      - receita 2.000 paga (05/12, c1);
      - despesa 300 paga com `data` 05/12 e `data_pagamento` 06/12 (c1);
      - receita 400 paga sem conta (10/12);
      - despesa 150 paga no cartão (08/12);
      - receita 800 pendente (20/12, c1);
      - despesa 600 pendente (15/12, c1);
      - despesa 999 paga em 20/11 (c1, antes do saldo inicial).
    - transferências: c1→c2 200 (07/12) e c1→k 150 (12/12).
  - `mensal no total` (dezembro):
    - saldo inicial 1.500, entradas 2.400, saídas 450, saldo final 3.450;
    - previstas 800/600;
    - saldo final = `saldoDisponivel(…, '2026-12-31')`.
  - `diário`: 31 linhas; a de 06/12 tem saída 300; a de 05/12 tem entrada 2.000 e saída 0; a invariante vale em todas.
  - `por conta`: c2 → saldo inicial 500, entrada 200, final 700; c1 → saídas 650 (300 + 200 + 150).
  - **Projeção** (hoje 24/12/2026, saldo 1.000, 30 dias):
    - pendentes: receita 500 vencida (20/12), despesa 300 (28/12), despesa 2.000 (10/01), despesa 50 (10/02, fora);
    - fatura de 400 em 05/01;
    - recorrência de receita 1.000 mensal a partir de 15/01.

    Esperado:
    - 31 dias;
    - saldos: 24/12 1.500, 28/12 1.200, 05/01 800, 10/01 −1.200, 15/01 −200, 23/01 −200;
    - `primeiroNegativo` 2027-01-10;
    - `menorSaldo` −1.200 em 10/01.
  - `projeção sem negativo` → `primeiroNegativo` `null`.
  - **Faturas** (fecha 1, vence 10, hoje 24/12/2026, até 24/03/2027):
    - compras: 300 em 15/11, paga por transferência de 300 em 09/12; 500 em 15/12; 3 parcelas de 100 com competência
      jan, fev e mar/2027;
    - esperado: 10/01 → 600; 10/02 → 100; 10/03 → 100;
    - sem o pagamento de 09/12, o primeiro item é 300 com vencimento 24/12 (a de 10/12 vencida).
- [ ] **Passo 2:** rodar → FALHA.
- [ ] **Passo 3:** implementar `fluxoCaixa.ts` e o reexport.
- [ ] **Passo 4:** rodar → PASSA.
- [ ] **Passo 5: commit** `feat(fluxo): fluxo de caixa realizado e previsto, projeção de saldo e faturas a vencer`

---

### Task 3: Regras fiscais e alertas do empresarial

**Arquivos:**
- Criar: `supabase/functions/_shared/fiscal.ts`, `supabase/functions/_shared/fiscal.test.ts`,
  `supabase/functions/_shared/contatos.ts`, `supabase/functions/_shared/contatos.test.ts`,
  `src/shared/lib/fiscal.ts`, `src/shared/lib/contatos.ts` (reexports)
- Modificar: `supabase/functions/_shared/alertas.ts`, `supabase/functions/_shared/alertas.test.ts`

**Interfaces:**
- Consome: `LancamentoDre`, `competenciaDe` (Tarefa 1); `grupoDreDe`, `CategoriaPersonalizada`
  (`_shared/categorias.ts`); helpers de datas e centavos; `Alerta` (`_shared/alertas.ts`).
- Produz:
  ```ts
  // contatos.ts
  export function normalizarNome(nome: string): string; // sem acento, minúsculas, espaços únicos, sem pontas
  // fiscal.ts
  export type Regime = 'mei' | 'simples' | 'presumido' | 'real';
  export type AnexoSimples = 'I' | 'II' | 'III' | 'IV' | 'V';
  export type AtividadeMei = 'comercio_industria' | 'servicos' | 'ambos';
  export interface PerfilFiscal { regime: Regime; anexo_simples: AnexoSimples | null; atividade_mei: AtividadeMei | null;
    uf: string | null; inicio_atividade: string | null }
  export interface ParametroFiscal { chave: string; vigencia_inicio: string; vigencia_fim: string | null; valor: unknown;
    fonte: string; provisorio: boolean }
  export interface FaixaSimples { ate: number; aliquota: number; deducao: number }
  export interface ObrigacaoParametro { chave: string; nome: string; periodicidade: 'mensal' | 'anual'; dia: number;
    mes?: number; pagamento: boolean }
  export interface ValoresFiscais {
    mei_teto: { anual: number; tolerancia: number };
    das_mei: { inss: number; icms: number; iss: number };
    simples_anexos: Record<AnexoSimples, FaixaSimples[]>;
    fator_r: { meta: number };
    reforma_aliquotas: { cbs: number; ibs: number; marco: string };
    dividendos_retencao: { limite_mensal: number; aliquota: number };
    calendario_fiscal: Partial<Record<Regime, ObrigacaoParametro[]>>;
  }
  export type ChaveFiscal = keyof ValoresFiscais;
  export interface ParametroUsado { fonte: string; vigencia_inicio: string; provisorio: boolean }
  export function validarParametro(chave: string, valor: unknown): string | null;   // null = válido
  export function parametroVigente(lista: ParametroFiscal[], chave: string, data: string): ParametroFiscal | null;
  export function valorDoParametro<K extends ChaveFiscal>(lista: ParametroFiscal[], chave: K, data: string):
    { valor: ValoresFiscais[K]; usado: ParametroUsado } | null;
  export type FaixaTetoMei = 'ok' | 'atencao' | 'excedido' | 'retroativo';
  export function faturamentoBrutoNoAno(ls: LancamentoDre[], ano: number, personalizadas?: CategoriaPersonalizada[]): number;
  export function tetoMeiDoAno(teto: ValoresFiscais['mei_teto'], ano: number, inicioAtividade: string | null): number;
  export function situacaoTetoMei(faturamento: number, limite: number, tolerancia: number):
    { percentual: number; faixa: FaixaTetoMei };
  export function dasMeiMensal(das: ValoresFiscais['das_mei'], atividade: AtividadeMei): number;
  export function rbt12(ls: LancamentoDre[], competencia: string, personalizadas?: CategoriaPersonalizada[]): number;
  export function aliquotaEfetivaSimples(faixas: FaixaSimples[], rbt12: number):
    { faixa: number; nominal: number; deducao: number; efetiva: number } | null;
  export function provisaoDas(receitaDoMes: number, efetiva: number): number;
  export interface ResultadoFatorR { folha12: number; rbt12: number; fator: number | null; meta: number;
    atingido: boolean; faltaNoPeriodo: number; faltaPorMes: number }
  export function fatorR(ls: LancamentoDre[], competencia: string, meta: number,
    personalizadas?: CategoriaPersonalizada[]): ResultadoFatorR;
  export function baseDaReforma(ls: LancamentoDre[], ultimaCompetencia: string,
    personalizadas?: CategoriaPersonalizada[]): { vendas: number; compras: number };
  export function simularReforma(aliquotas: { cbs: number; ibs: number }, base: { vendas: number; compras: number }):
    { aliquota: number; debito: number; credito: number; devido: number };
  export function linhaDoTempoReforma(lista: ParametroFiscal[]):
    { ano: number; cbs: number; ibs: number; marco: string; provisorio: boolean; fonte: string }[];
  export interface ObrigacaoNoCalendario { chave: string; nome: string; vencimento: string; competencia: string | null;
    anoBase: number | null; pagamento: boolean }
  export function calendarioFiscal(cal: ValoresFiscais['calendario_fiscal'], regime: Regime, hoje: string,
    meses?: number): ObrigacaoNoCalendario[];
  export function descricaoDaObrigacao(o: ObrigacaoNoCalendario): string;
  export function distribuicoesNoMes(ls: LancamentoDre[], mes: string, regra: ValoresFiscais['dividendos_retencao']):
    { pessoa: string; total: number; acimaDoLimite: boolean; retencaoEstimada: number }[];
  // alertas.ts
  export type TipoAlerta = /* os atuais */ | 'saldo_projetado_negativo' | 'teto_mei' | 'fator_r';
  export interface ContextoEmpresarial {
    projecao30: { primeiroNegativo: string | null; menorSaldo: number } | null;
    tetoMei: { percentual: number; faixa: FaixaTetoMei } | null;
    fatorR: { fator: number | null; meta: number; faltaPorMes: number } | null;
  }
  export function alertasEmpresariais(ctx: ContextoEmpresarial): Alerta[];
  ```

**Regras:**
- **`validarParametro`:**
  - chave fora de `ChaveFiscal` → `null` (o admin pode guardar outras chaves);
  - chave conhecida com valor fora da forma → mensagem `Valor inválido para <chave>: <motivo>.`
  - Formas esperadas:
    - `mei_teto`: `anual` > 0 e `tolerancia` de 0 a 1;
    - `das_mei`: os 3 números ≥ 0;
    - `simples_anexos`: as 5 chaves, cada uma com faixas de `ate` crescente > 0, `aliquota` de 0 a < 1 e
      `deducao` ≥ 0;
    - `fator_r`: `meta` entre 0 e 1, exclusive;
    - `reforma_aliquotas`: `cbs` e `ibs` de 0 a < 1, e `marco` em texto;
    - `dividendos_retencao`: `limite_mensal` > 0 e `aliquota` entre 0 e 1, exclusive;
    - `calendario_fiscal`: objeto com chaves de regime, e cada item com `chave`, `nome`, `periodicidade`, `dia` de 1 a
      31, `mes` de 1 a 12 quando anual, e `pagamento` booleano.
- **`parametroVigente`:** entre as linhas da chave com `vigencia_inicio ≤ data` e (`vigencia_fim` nula ou
  `≥ data`), a de início mais recente.
- **`valorDoParametro`:** `null` quando não há vigente ou quando `validarParametro` recusa.
- **`faturamentoBrutoNoAno`:** receitas pagas do grupo `receita_bruta` com `data` no ano.
- **`tetoMeiDoAno`:** abertura no próprio ano → `anual ÷ 12 × (12 − mês de abertura + 1)`; senão, `anual`.
- **`situacaoTetoMei`:**
  - `percentual` = faturamento ÷ limite, ou 0 sem limite;
  - faixas: `ok` abaixo de 0,8; `atencao` de 0,8 a < 1; `excedido` de 1 a `1 + tolerancia`; `retroativo` acima.
- **`dasMeiMensal`:**
  - comércio/indústria = INSS + ICMS;
  - serviços = INSS + ISS;
  - ambos = INSS + ICMS + ISS.
- **`rbt12`:** receitas do grupo `receita_bruta`, pagas e pendentes, nas 12 competências anteriores a `competencia`.
- **`aliquotaEfetivaSimples`:**
  - a faixa é a primeira com `rbt12 ≤ ate`;
  - `efetiva = (rbt12 × nominal − dedução) ÷ rbt12`;
  - `rbt12 ≤ 0` → faixa 1 com `efetiva = nominal`;
  - acima da última faixa → `null`.
- **`provisaoDas`:** receita × efetiva, em centavos.
- **`fatorR`:**
  - `folha12` = despesas dos grupos `pessoal` e `pro_labore`, pagas e pendentes, na mesma janela do RBT12;
  - `fator` = folha ÷ RBT12, ou `null` com RBT12 ≤ 0;
  - `faltaNoPeriodo` = `max(0, meta × rbt12 − folha12)`, e `faltaPorMes` = falta ÷ 12.
- **`baseDaReforma` e `distribuicoesNoMes`:** pelas "Regras de cálculo" do cabeçalho.
  - `pessoa` é o primeiro texto original visto para o nome normalizado, ou "Sem nome".
  - Acima do limite = `total > limite_mensal`; a retenção estimada incide sobre o total.
- **`simularReforma`:**
  - `aliquota = cbs + ibs`, `debito = vendas × aliquota` e `credito = compras × aliquota`;
  - `devido = debito − credito` (pode ser negativo: saldo credor).
- **`linhaDoTempoReforma`:** as linhas válidas de `reforma_aliquotas`, uma por ano (`ano` de `vigencia_inicio`), em
  ordem.
- **`calendarioFiscal`** (`meses` padrão 12, janela de `hoje` a `hoje + meses`, em ordem de vencimento):
  - **mensal:** vencimento no `dia` (limitado ao fim do mês) de cada mês, ≥ hoje; `competencia` = o mês anterior ao
    vencimento.
  - **anual:** o próximo `dia/mes` ≥ hoje dentro da janela; `anoBase` = o ano anterior ao do vencimento.
- **`descricaoDaObrigacao`:** `DAS-MEI — competência 12/2026` (mensal) ou `DASN-SIMEI — ano 2026` (anual). É a chave
  usada para saber se a obrigação já foi lançada.
- **`alertasEmpresariais`** (textos exatos; o detalhe pode trazer os números formatados):

  | Condição | `tipo` | `titulo` | Detalhe | `rota` |
  |---|---|---|---|---|
  | `primeiroNegativo` existe | `saldo_projetado_negativo` | "Saldo previsto negativo" | "O caixa fica negativo em dd/mm. Menor saldo: R$ X." `valor` = menor saldo | `/fluxo-caixa` |
  | faixa `atencao` | `teto_mei` | "Faturamento perto do teto do MEI" | "Você já faturou NN% do teto do ano." | `/impostos` |
  | faixa `excedido` | `teto_mei` | "Teto do MEI ultrapassado" | (mesmo detalhe) | `/impostos` |
  | faixa `retroativo` | `teto_mei` | "Teto do MEI ultrapassado em mais de 20%" | (mesmo detalhe) | `/impostos` |
  | `fator` não nulo e `< meta` | `fator_r` | "Fator R abaixo de 28%" | "Hoje em NN,N%. Faltam cerca de R$ X por mês de pró-labore ou folha." | `/impostos` |

- [ ] **Passo 1: escrever os testes que falham.**
  - `normalizarNome`:
    - `'  Maria  da   Silva '` → `'maria da silva'`;
    - `'JOÃO AÇÃO'` → `'joao acao'`;
    - `'Ñandú'` → `'nandu'`;
    - `''` → `''`.
  - DAS-MEI: `dasMeiMensal` com `{ inss: 81.05, icms: 1, iss: 5 }` → 82,05 / 86,05 / 87,05; com o INSS de 87,15 →
    88,15 / 92,15 / 93,15.
  - Teto do MEI:
    - `tetoMeiDoAno({ anual: 81000, tolerancia: 0.2 }, 2026, '2026-04-10')` = 60.750; com `null` = 81.000; com
      `'2025-03-01'` = 81.000;
    - `situacaoTetoMei(x, 81000, 0.2)`: 64.799,99 `ok`; 64.800 `atencao`; 81.000 `excedido`; 97.200 `excedido`;
      97.200,01 `retroativo`.
  - `faturamentoBrutoNoAno`:
    - vendas 1.000 paga (01/03/2026) entra;
    - não entram: serviços 500 pendente; juros-rendimentos 100; empréstimos recebidos 5.000; vendas 300 em
      31/12/2025;
    - em 2026 → 1.000.
  - `rbt12(ls, '2026-12-01')`:
    - entram: 100.000 (competência jun/2026); 50.000 pendente (nov/2026); 10.000 (dez/2025);
    - ficam de fora: 30.000 (dez/2026) e 20.000 (nov/2025);
    - total 160.000.
  - Alíquota efetiva (tabelas da semente da Tarefa 4):
    - Anexo III com RBT12 300.000 → faixa 2, nominal 0,112, dedução 9.360, efetiva 0,0808;
    - Anexo I com 180.000 → 0,04, e com 180.000,01 → ≈ 0,04 (6 casas);
    - Anexo III com 0 → 0,06;
    - Anexo III com 4.800.000,01 → `null`.
  - `provisaoDas(20000, 0.0808)` = 1.616.
  - `fatorR`:
    - `salarios` 30.000, `encargos-beneficios` 6.000 e `pro-labore` 12.000 na janela; RBT12 240.000;
    - esperado: folha 48.000, fator 0,2, não atingido, falta 19.200, por mês 1.600;
    - RBT12 0 → `fator` `null`.
  - Reforma:
    - `simularReforma({ cbs: 0.104, ibs: 0.001 }, { vendas: 100000, compras: 40000 })` → alíquota 0,105, débito
      10.500, crédito 4.200, devido 6.300;
    - `baseDaReforma`: salários, impostos e tarifas não entram nas compras; fornecedor pendente não entra.
  - Calendário MEI:
    - hoje 24/12/2026 → 13 itens; o primeiro é DAS-MEI com vencimento 2027-01-20 e competência 2026-12-01;
    - DASN-SIMEI em 2027-05-31 com ano-base 2026;
    - com hoje 10/12/2026, o primeiro DAS vence em 2026-12-20 com competência 2026-11-01;
    - `descricaoDaObrigacao` → `'DAS-MEI — competência 12/2026'` e `'DASN-SIMEI — ano 2026'`.
  - Calendário Simples: DEFIS em 2027-03-31; `presumido` → `[]`.
  - Distribuições de dezembro:
    - lançamentos: 30.000 "João Silva" + 25.000 "joão silva "; 10.000 "Maria"; 60.000 "Maria" em 30/11 (outro mês);
    - esperado: João 55.000, acima, retenção 5.500; Maria 10.000, não acima;
    - exatamente 50.000 → não acima.
  - Parâmetros:
    - vigência: DAS-MEI 2026 (fim 31/12/2026) e 2027 (sem fim) → em 2026-12-31 vale o de 2026; em 2027-01-01, o
      de 2027;
    - chave sem linha → `null`;
    - `mei_teto` com `anual: -1` → `validarParametro` devolve texto que começa com
      `Valor inválido para mei_teto`, e `valorDoParametro` → `null`;
    - anexo com alíquota 1,5 → recusado;
    - `'outra_chave'` → `null` (aceita).
  - `linhaDoTempoReforma` com linhas de 2027 e 2026 fora de ordem → 2026 e depois 2027.
  - `alertasEmpresariais`:
    - os 3 tipos com os títulos da tabela;
    - contexto vazio (`null` em tudo) → `[]`;
    - fator 0,3 com meta 0,28 → sem alerta.
- [ ] **Passo 2:** rodar os 3 arquivos → FALHAM.
- [ ] **Passo 3:** implementar `contatos.ts`, `fiscal.ts`, os reexports e a extensão de `alertas.ts`. `alertasBasicos`
  e `alertasDeOrcamento` não mudam.
- [ ] **Passo 4:** rodar → PASSAM.
- [ ] **Passo 5: commit** `feat(fiscal): regras de MEI, Simples, Fator R, reforma, calendário e alertas do empresarial`

---

### Task 4: Banco — perfil fiscal, parâmetros fiscais, grupo da DRE e impostos das empresas

**Arquivos:**
- Criar: `supabase/migrations/20261224120000_perfil_fiscal_e_parametros.sql`,
  `scripts/db/testes/68_fiscal.sql`, `scripts/db/testes/68_fiscal.privilegiado.sql`

**Interfaces:**
- Consome: `has_role(uuid, app_role)`, `minha_assinatura_ativa()`, `update_updated_at_column()`, `hoje_brasil()`;
  `concluir_onboarding(jsonb)` (`20261222120200`); `_converter_imposto_legado` e `_migrar_impostos_legados`
  (`20261222120100`).
- Produz:
  - `public.parametros_fiscais`: `id uuid`, `chave text` (`^[a-z0-9_]+$`), `vigencia_inicio date`,
    `vigencia_fim date` (nula ou ≥ início), `valor jsonb`, `fonte text` (1 a 500), `provisorio boolean`
    (padrão false), `created_at`, `updated_at`; único `(chave, vigencia_inicio)`.
  - `public.perfil_fiscal`:
    - colunas: `dashboard_id uuid` (PK, FK `user_dashboards` com cascade), `user_id uuid` (FK `auth.users` com
      cascade), `regime`, `anexo_simples`, `atividade_mei`, `uf`, `inicio_atividade date`, `created_at`, `updated_at`;
    - CHECKs de valores dos tipos da Tarefa 3; `uf ~ '^[A-Z]{2}$'`;
    - `anexo_simples` só no `simples` e `atividade_mei` só no `mei`.
  - `categorias_personalizadas.grupo_dre text` (nula, CHECK nos 10 grupos de `gruposPermitidos`, sem
    `nao_classificado`).
  - `concluir_onboarding(jsonb)` aceita a chave opcional
    `perfil_fiscal { regime, anexo_simples?, atividade_mei?, uf?, inicio_atividade? }`.

**Regras:**
- **RLS de `parametros_fiscais`:**
  - leitura para `authenticated`;
  - escrita só com `has_role(auth.uid(), 'admin')`;
  - `anon` sem acesso; `service_role` com tudo.
- **RLS de `perfil_fiscal`:** como as policies de `contas_financeiras` (`20261217120100`): dono, com posse do perfil,
  e as policies restritivas de escrita do paywall. A escrita exige ainda que o perfil seja `business`.
- **Sementes** com `INSERT … ON CONFLICT (chave, vigencia_inicio) DO NOTHING` (não sobrescreve edição do admin):

  | chave | vigência | valor | provisório | fonte |
  |---|---|---|---|---|
  | `mei_teto` | 2018-01-01 → | `{"anual":81000,"tolerancia":0.2}` | não | LC 123/2006, art. 18-A, §§ 1º e 7º (redação da LC 155/2016) |
  | `das_mei` | 2026-01-01 → 2026-12-31 | `{"inss":81.05,"icms":1,"iss":5}` | não | Salário mínimo de R$ 1.621 (Decreto 12.797/2025): INSS de 5%, mais R$ 1 de ICMS e R$ 5 de ISS (LC 123/2006, art. 18-A, § 3º) |
  | `das_mei` | 2027-01-01 → | `{"inss":87.15,"icms":1,"iss":5}` | sim | Salário mínimo de R$ 1.743 anunciado para 2027 (decreto ainda não publicado em 24/12/2026) |
  | `simples_anexos` | 2018-01-01 → | tabela abaixo | não | LC 123/2006, Anexos I a V (redação da LC 155/2016) |
  | `fator_r` | 2018-01-01 → | `{"meta":0.28}` | não | LC 123/2006, art. 18, §§ 5º-J e 5º-M |
  | `dividendos_retencao` | 2026-01-01 → | `{"limite_mensal":50000,"aliquota":0.10}` | não | Lei 15.270/2025 (retenção de 10% sobre lucros e dividendos acima de R$ 50 mil por mês, de uma mesma empresa a uma mesma pessoa física) |
  | `calendario_fiscal` | 2018-01-01 → | JSON abaixo | não | Resolução CGSN 140/2018 (DAS no dia 20; DASN-SIMEI até 31/05; DEFIS até 31/03) |
  | `reforma_aliquotas` | 2026-01-01 → 2026-12-31 | `{"cbs":0.009,"ibs":0.001,"marco":"Ano de teste: CBS de 0,9% e IBS de 0,1% destacados na nota, sem recolhimento para quem cumpre as obrigações acessórias."}` | não | LC 214/2025 (ano de teste) |
  | `reforma_aliquotas` | 2027-01-01 → 2027-12-31 | `{"cbs":0.104,"ibs":0.001,"marco":"A CBS substitui PIS e Cofins; o IBS segue em 0,1% de teste."}` | não | Resolução do Senado nº 61/2026 (referência de 10,5% menos 0,1 ponto do IBS de teste) |
  | `reforma_aliquotas` | 2028 (ano inteiro) | `{"cbs":0.104,"ibs":0.001,"marco":"Mesmas regras de 2027; a CBS é fixada a cada ano."}` | sim | Estimativa: repete 2027 |
  | `reforma_aliquotas` | 2029 | `{"cbs":0.105,"ibs":0.016,"marco":"ICMS e ISS caem 10% e o IBS começa a subir."}` | sim | Estimativa: CBS de referência de 2027 e IBS de referência de 16% (trava de 26,5% da LC 214/2025 menos a CBS) |
  | `reforma_aliquotas` | 2030 | `{"cbs":0.105,"ibs":0.032,"marco":"ICMS e ISS caem 20%."}` | sim | (mesma estimativa) |
  | `reforma_aliquotas` | 2031 | `{"cbs":0.105,"ibs":0.048,"marco":"ICMS e ISS caem 30%."}` | sim | (mesma estimativa) |
  | `reforma_aliquotas` | 2032 | `{"cbs":0.105,"ibs":0.064,"marco":"ICMS e ISS caem 40%."}` | sim | (mesma estimativa) |
  | `reforma_aliquotas` | 2033-01-01 → | `{"cbs":0.105,"ibs":0.16,"marco":"ICMS e ISS acabam; IBS e CBS integrais."}` | sim | (mesma estimativa) |

  - **`simples_anexos`** (`ate`: 180.000, 360.000, 720.000, 1.800.000, 3.600.000, 4.800.000; alíquota / dedução por
    faixa):
    - I: 4,00/0 · 7,30/5.940 · 9,50/13.860 · 10,70/22.500 · 14,30/87.300 · 19,00/378.000
    - II: 4,50/0 · 7,80/5.940 · 10,00/13.860 · 11,20/22.500 · 14,70/85.500 · 30,00/720.000
    - III: 6,00/0 · 11,20/9.360 · 13,50/17.640 · 16,00/35.640 · 21,00/125.640 · 33,00/648.000
    - IV: 4,50/0 · 9,00/8.100 · 10,20/12.420 · 14,00/39.780 · 22,00/183.780 · 33,00/828.000
    - V: 15,50/0 · 18,00/4.500 · 19,50/9.900 · 20,50/17.100 · 23,00/62.100 · 30,50/540.000

    A alíquota é gravada em fração (4,00% → 0.04).
  - **`calendario_fiscal`:**
    - `mei`: `das-mei` "DAS-MEI" mensal dia 20 com pagamento; `dasn-simei` "DASN-SIMEI" anual 31/05 sem pagamento;
    - `simples`: `das` "DAS do Simples" mensal dia 20 com pagamento; `defis` "DEFIS" anual 31/03 sem pagamento;
    - `presumido` e `real`: `[]`.
- **`concluir_onboarding`** (redefinida com o corpo de `20261222120200`, mais isto):
  - `perfil_fiscal` só vale quando `user_type` é `empresarial`; senão, é ignorado;
  - com valores fora da forma (regime desconhecido, anexo fora de I–V ou fora do Simples, atividade fora do MEI, UF
    fora do padrão, data inválida) → 22023 antes de qualquer escrita;
  - grava no perfil padrão com `ON CONFLICT (dashboard_id) DO NOTHING`;
  - a reversão no cabeçalho reaplica a definição de `20261222120200`.
- **Impostos das empresas:**
  - `converter_imposto_inserido()` passa a tentar `personal` e depois `business` (cada chamada só converte o imposto
    do seu tipo de perfil);
  - a migração roda `SELECT public._migrar_impostos_legados('business');`;
  - a reversão restaura a função só com `personal` e diz que as despesas convertidas ficam.

- [ ] **Passo 1: escrever os testes que falham.**
  - `68_fiscal.sql` (como `authenticator`, padrões de `65_orcamentos_objetivos.sql`):
    - usuário comum:
      - lê `parametros_fiscais`;
      - insert e update recusados (42501 ou 0 linhas);
    - `perfil_fiscal`:
      - o dono grava e lê o do seu perfil empresarial;
      - outro usuário não vê a linha;
      - perfil pessoal recusado;
      - sem assinatura ativa, insert recusado;
      - `anexo_simples` com regime `mei` recusado (23514);
    - `grupo_dre`: `'marketing'` aceito; `'nao_classificado'` e `'xyz'` recusados;
    - `concluir_onboarding` empresarial:
      - com `perfil_fiscal {regime: 'simples', anexo_simples: 'III', uf: 'SP'}` cria a linha; chamar de novo não
        duplica;
      - regime `'lucro'` → 22023 e nenhuma linha em `onboarding_data`.
  - `68_fiscal.privilegiado.sql`:
    - admin (papel em `user_roles`) insere uma vigência nova;
    - as sementes existem (15 linhas; `das_mei` de 2026 com `inss` 81,05; Anexo III faixa 2 = 0,112/9.360;
      `reforma_aliquotas` de 2027 com `cbs` 0,104 e não provisória);
    - imposto fixo inserido num perfil empresarial vira despesa `impostos` com `migrado_em` preenchido, e o percentual
      não vira;
    - reaplicar a conversão não duplica.
- [ ] **Passo 2:** rodar o banco do zero → os testes novos FALHAM.
- [ ] **Passo 3:** escrever a migração. Comentário em cada tabela e coluna nova, e cabeçalho no padrão das migrações
  de `20261222*`.
- [ ] **Passo 4:** banco do zero → PASSA. Reaplicar a migração pelo nome e rodar os testes de novo → PASSA.
- [ ] **Passo 5: commit** `feat(banco): perfil fiscal, parâmetros fiscais com sementes, grupo da DRE e impostos das empresas`

---

### Task 5: Banco — clientes e fornecedores

**Arquivos:**
- Criar: `supabase/migrations/20261224120100_contatos.sql`, `scripts/db/testes/69_contatos.sql`,
  `scripts/db/testes/69_contatos.privilegiado.sql`

**Interfaces:**
- Consome: padrões de RLS e paywall de `contas_financeiras`; os gatilhos BEFORE atuais de `receitas`/`despesas`
  (`ensure_*_dashboard_trigger`, `preencher_*`); `normalizarNome` (Tarefa 3, como referência de paridade).
- Produz:
  - `public.normalizar_nome(text) RETURNS text` (IMMUTABLE): sem acento (via `translate`, com as letras acentuadas do
    português, ñ e ý), minúsculas, espaços internos únicos, sem pontas; `NULL` quando vazio.
  - `public.contatos`:
    - colunas: `id uuid`, `user_id` e `dashboard_id` (FKs com cascade), `nome` (1 a 120 sem pontas),
      `nome_normalizado` (preenchido por gatilho), `tipo` (`cliente` | `fornecedor` | `ambos`, padrão `cliente`),
      `documento` (≤ 20), `email` (≤ 120), `telefone` (≤ 20), `created_at`, `updated_at`;
    - único `(dashboard_id, nome_normalizado)`.
  - `receitas.contato_id` e `despesas.contato_id`: `uuid REFERENCES contatos ON DELETE SET NULL`, com índice.
  - Gatilho `vincular_contato_trigger` (BEFORE INSERT OR UPDATE OF `cliente`/`fornecedor`, `contato_id`) nas duas
    tabelas. O nome ordena depois de `ensure_*` e `preencher_*`, que preenchem o perfil antes.

**Regras:**
- **Gatilho:**
  - só age em perfil `business` (decisão 4);
  - `contato_id` informado de outro perfil → vira `NULL`;
  - informado do perfil, com texto vazio → o texto recebe `contato.nome`;
  - `contato_id` nulo e texto normalizado não vazio, no INSERT ou quando o texto muda sem mudar `contato_id`:
    - acha o contato por `(dashboard_id, normalizar_nome(texto))` ou o cria (`nome` = texto sem pontas, cortado em
      120; `tipo` cliente nas receitas e fornecedor nas despesas);
    - contato existente do outro tipo vira `ambos`;
  - SECURITY INVOKER;
  - qualquer erro vira `RAISE WARNING` e o lançamento segue sem contato (nunca recusa).
- **Backfill idempotente:**
  - para cada perfil `business`, os textos distintos de `receitas.cliente` e `despesas.fornecedor` viram contatos;
  - o nome é a grafia do lançamento mais recente; o tipo é cliente, fornecedor ou ambos;
  - depois preenche o `contato_id` nulo dos lançamentos com texto.
- **RLS:** dono, com posse do perfil, mais o paywall restritivo de escrita.

- [ ] **Passo 1: escrever os testes que falham.**
  - `69_contatos.sql`:
    - CRUD do dono e isolamento entre usuários;
    - `'Maria'` e `' maria '` no mesmo perfil → 23505;
    - receita com `cliente 'Maria Silva'` no empresarial → contato criado e ligado;
    - receita `'MARIA SILVA '` → mesmo contato;
    - despesa `fornecedor 'maria silva'` → contato `ambos`;
    - perfil pessoal → nenhum contato;
    - `contato_id` de outro usuário → gravado `NULL`;
    - excluir o contato → `contato_id` nulo e o texto mantido.
  - `69_contatos.privilegiado.sql`:
    - insert "estilo n8n" pelo `service_role` (só `user_id`, `data`, `valor`, `categoria`, `cliente`,
      `forma_pagamento`, `descricao`) → aceito e ligado;
    - nome com 200 caracteres → contato com 120;
    - nome `'   '` → sem contato;
    - paridade de `normalizar_nome` com os exemplos da Tarefa 3;
    - o backfill rodado duas vezes mantém as mesmas contagens.
- [ ] **Passo 2:** banco do zero → FALHAM.
- [ ] **Passo 3:** escrever a migração.
- [ ] **Passo 4:** banco do zero → PASSA. Reaplicar a migração e rodar de novo → PASSA.
- [ ] **Passo 5: commit** `feat(banco): clientes e fornecedores com vínculo automático pelo nome`

---

### Task 6: Banco — folha e retirada do sócio

**Arquivos:**
- Criar: `supabase/migrations/20261224120200_folha_e_retirada.sql`, `scripts/db/testes/70_folha_retirada.sql`,
  `scripts/db/testes/70_folha_retirada.privilegiado.sql`

**Interfaces:**
- Consome: `proxima_ocorrencia(date, text, integer)`, `hoje_brasil()`, `minha_assinatura_ativa()`;
  `_gerar_recorrencias_despesas(uuid)` (`20261217120200`); `contatos` (Tarefa 5).
- Produz:
  - `despesas.equipe_membro_id uuid REFERENCES equipe_membros ON DELETE SET NULL`; `receitas.vinculo_id` e
    `despesas.vinculo_id uuid`, com índices parciais;
  - `equipe_membros.tipo text NOT NULL DEFAULT 'funcionario'` (`funcionario` | `pro_labore`) e
    `equipe_membros.dia_pagamento smallint NOT NULL DEFAULT 5` (1 a 31);
  - `public.proximo_dia_de_pagamento(p_hoje date, p_dia integer) RETURNS date`: o dia no mês de `p_hoje` (limitado
    ao fim do mês), se for ≥ `p_hoje`; senão, no mês seguinte;
  - `public._sincronizar_folha(p_membro_id uuid) RETURNS void` (interna, só backend);
  - `public.salvar_membro_folha(p_dashboard_id uuid, p_id uuid, p_nome text, p_tipo text, p_valor numeric,
    p_periodicidade text, p_dia_pagamento integer, p_ativo boolean DEFAULT true) RETURNS uuid`;
  - `public.registrar_retirada(p_empresa_id uuid, p_tipo text, p_valor numeric, p_data date,
    p_perfil_pessoal_id uuid DEFAULT NULL, p_socio text DEFAULT NULL, p_conta_empresa_id uuid DEFAULT NULL,
    p_conta_pessoal_id uuid DEFAULT NULL) RETURNS uuid` (o `vinculo_id`), com `p_tipo` `pro_labore` |
    `distribuicao_lucros`;
  - `public.excluir_retirada(p_vinculo_id uuid) RETURNS integer` (linhas apagadas).

**Regras:**
- **`_sincronizar_folha`** (decisão 7). Algoritmo:
  ```
  fecha as recorrências do membro: recorrente = false, proxima_data = NULL
  membro inativo → termina
  categoria = 'pro-labore' | 'salarios'; descricao = 'Pró-labore — <nome>' | 'Salário — <nome>'
  d = proximo_dia_de_pagamento(hoje, dia_pagamento)
  para cada despesa pendente do membro com data >= hoje, por data e id:
    valor, categoria, categoria_personalizada = NULL, descricao, data = d, competencia = mês de d
    d = proxima_ocorrencia(d, periodicidade, dia_pagamento)
  nenhuma → insere a despesa pendente em d:
    equipe_membro_id, forma_pagamento 'pix', origem 'app', sem fornecedor, sem conta (vai para a principal)
  a última reprogramada (ou a inserida) vira o modelo:
    recorrente = true, tipo_recorrencia = periodicidade, status_recorrencia = 'pendente',
    proxima_data = proxima_ocorrencia(data dela, periodicidade, dia_pagamento),
    configuracao_recorrencia.dia_ancora = dia_pagamento
  ```
- **`salvar_membro_folha`** (SECURITY DEFINER):
  - guardas, nesta ordem:
    - sem login → 42501;
    - perfil de outro usuário → 42501;
    - perfil que não é `business` → 22023;
    - assinatura inativa → a mensagem de `registrar_aporte`;
    - `p_id` de outro perfil → 42501;
  - validação (22023): nome de 1 a 120; tipo da lista; valor finito, > 0 e < 100.000.000; periodicidade `mensal` |
    `quinzenal` | `semanal`; dia de 1 a 31;
  - insert ou update em `equipe_membros`:
    - `salario`, `periodicidade`, `tipo`, `dia_pagamento` e `status` (`ativo`/`inativo`);
    - no insert, `cargo` "Funcionário" ou "Sócio (pró-labore)" e `email` `''`;
  - depois `_sincronizar_folha`.
- **Gatilho BEFORE DELETE em `equipe_membros`:** encerra as recorrências do membro.
- **`_gerar_recorrencias_despesas`:** redefinida com o corpo de `20261217120200`, copiando `equipe_membro_id` e
  `contato_id` do modelo para a cópia.
- **Backfill:** membros `ativo` de perfis `business`, com `salario > 0` e sem despesa ligada, passam por
  `_sincronizar_folha` (tipo funcionário, dia 5). É idempotente pelo "sem despesa ligada".
- **`registrar_retirada`** (SECURITY DEFINER):
  - guardas: login; empresa `business` do usuário; perfil pessoal `personal` do usuário; contas do perfil certo e que
    não são cartão (22023); assinatura; valor finito, > 0 e < 100.000.000; data não nula;
  - na empresa, cria a despesa paga:
    - categoria `pro-labore` ou `distribuicao-lucros`;
    - descrição "Pró-labore" ou "Distribuição de lucros", mais ` — <p_socio>` quando houver;
    - `fornecedor` = `p_socio`; `data_pagamento` = data; origem `app`; forma `pix`;
  - no pessoal, quando informado, cria a receita paga `pro-labore-lucros` com descrição
    "Pró-labore de <nome da empresa>" ou "Lucros de <nome da empresa>";
  - as duas com o mesmo `vinculo_id` (novo `gen_random_uuid()`).
- **Gatilho AFTER UPDATE OF `valor`, `data`, `competencia`** nas duas tabelas, com
  `WHEN (NEW.vinculo_id IS NOT NULL AND pg_trigger_depth() = 0)` e só quando algum dos 3 mudou:
  - copia valor, data e competência para a outra linha do par (mesmo `user_id`);
  - na linha paga, `data_pagamento` acompanha a data;
  - SECURITY INVOKER.
- **`excluir_retirada`** (SECURITY INVOKER): exige assinatura e apaga das duas tabelas as linhas do usuário com o
  vínculo.

- [ ] **Passo 1: escrever os testes que falham.** As datas esperadas são calculadas no próprio teste com
  `hoje_brasil()` e `proximo_dia_de_pagamento`.
  - `70_folha_retirada.sql`:
    - **membro novo** (mensal, dia 5, 3.000) → membro `ativo` e uma despesa pendente `salarios` na data D, com
      `recorrente`, `status_recorrencia` pendente e `proxima_data` = D + 1 mês;
    - **salvar de novo com 3.500** → as pendentes futuras com 3.500 e exatamente 1 linha com `recorrente`;
    - **mudar para o dia 10** → a pendente futura vai para o dia 10, e ainda 1 recorrente;
    - **desligar** (`p_ativo` false) → 0 recorrentes e a pendente mantida;
    - **religar** → 1 recorrente e nenhuma pendente duplicada no mesmo mês;
    - **pró-labore** → categoria `pro-labore` e descrição "Pró-labore — <nome>";
    - **entradas inválidas** (nome vazio, valor 0, `'Infinity'`, dia 32, periodicidade `'anual'`) → 22023;
    - **perfil de outro usuário** → 42501; perfil pessoal → 22023; sem assinatura → recusado;
    - **excluir o membro** → 0 recorrentes;
    - **retirada de pró-labore** de 5.000 com perfil pessoal → despesa `pro-labore` na empresa e receita
      `pro-labore-lucros` no pessoal, com o mesmo `vinculo_id`;
    - **editar o valor da despesa para 6.000** → a receita vai para 6.000;
    - **`excluir_retirada`** → as duas somem (devolve 2);
    - **retirada sem perfil pessoal** → só a despesa;
    - **conta de cartão** → 22023; perfil pessoal de outro usuário → 42501.
  - `70_folha_retirada.privilegiado.sql`:
    - membro antigo `ativo` sem despesa → o backfill cria 1 recorrência; rodar de novo não cria outra;
    - `_gerar_recorrencias_despesas` copia `equipe_membro_id` para a cópia gerada (com a `proxima_data` do modelo
      posta para hoje).
- [ ] **Passo 2:** banco do zero → FALHAM.
- [ ] **Passo 3:** escrever a migração.
- [ ] **Passo 4:** banco do zero → PASSA. Reaplicar a migração e rodar de novo → PASSA.
- [ ] **Passo 5: commit** `feat(banco): folha com recorrência a pagar e retirada do sócio ligada ao perfil pessoal`

---

### Task 7: Camada de dados do empresarial

**Arquivos:**
- Modificar: `src/shared/lib/tabelasNovas.ts`, `src/shared/lib/rpcNovas.ts`, `src/features/financeiro/modelo.ts`,
  `src/features/financeiro/modelo.test.ts`, `src/features/lancamentos/useLancamentos.ts`
- Criar:
  - `src/features/cadastros/modelo.ts`, `src/features/cadastros/modelo.test.ts`,
    `src/features/cadastros/useContatos.ts`, `src/features/cadastros/useFolha.ts`;
  - `src/features/impostos/usePerfilFiscal.ts`, `src/features/impostos/useParametrosFiscais.ts`;
  - `src/features/lancamentos/useRetirada.ts`.

**Interfaces:**
- Consome: `PerfilFiscal`, `ParametroFiscal` (Tarefa 3); `LancamentoDre` (Tarefa 1); `tabelaNova`, `rpcNova`;
  `useDashboard`; `ehTabelaAusente`, `ehFuncaoAusente`, `mensagemDeErro`.
- Produz:
  ```ts
  // tabelasNovas.ts
  export type NomeTabelaNova = /* atuais */ | 'contatos' | 'perfil_fiscal' | 'parametros_fiscais';
  // rpcNovas.ts (RpcsNovas)
  salvar_membro_folha: { args: { p_dashboard_id: string; p_id: string | null; p_nome: string; p_tipo: 'funcionario' | 'pro_labore';
    p_valor: number; p_periodicidade: 'mensal' | 'quinzenal' | 'semanal'; p_dia_pagamento: number; p_ativo: boolean }; retorno: string };
  registrar_retirada: { args: { p_empresa_id: string; p_tipo: 'pro_labore' | 'distribuicao_lucros'; p_valor: number; p_data: string;
    p_perfil_pessoal_id?: string | null; p_socio?: string | null; p_conta_empresa_id?: string | null;
    p_conta_pessoal_id?: string | null }; retorno: string };
  excluir_retirada: { args: { p_vinculo_id: string }; retorno: number };
  // CorpoDoOnboarding ganha: perfil_fiscal?: { regime: Regime; anexo_simples?: AnexoSimples | null;
  //   atividade_mei?: AtividadeMei | null; uf?: string | null; inicio_atividade?: string | null }
  // financeiro/modelo.ts — Lancamento ganha:
  contatoId: string | null; vinculoId: string | null; equipeMembroId: string | null;
  proximaData: string | null; diaAncora: number | null;
  // NovoLancamento ganha `contatoId?: string | null` (só vai na linha quando definido)
  export function paraLancamentoDre(l: Lancamento): LancamentoDre;
  // cadastros/modelo.ts
  export interface Contato { id: string; nome: string; tipo: 'cliente' | 'fornecedor' | 'ambos'; documento: string | null;
    email: string | null; telefone: string | null }
  export interface MembroFolha { id: string; nome: string; tipo: 'funcionario' | 'pro_labore'; valor: number;
    periodicidade: 'mensal' | 'quinzenal' | 'semanal'; diaPagamento: number; ativo: boolean }
  export function deLinhaContato(linha: Record<string, unknown>): Contato;
  export function deLinhaMembro(linha: Record<string, unknown>): MembroFolha;
  // hooks (React Query)
  export function useContatos(): UseQueryResult<Contato[]> & { indisponivel: boolean };              // ['contatos', dashboardId]
  export function useSalvarContato(): UseMutationResult<Contato, Error, Omit<Contato, 'id'> & { id?: string }>;
  export function useExcluirContato(): UseMutationResult<void, Error, string>;
  export function useMembrosFolha(): UseQueryResult<MembroFolha[]>;                                   // ['folha', dashboardId]
  export function useSalvarMembroFolha(): UseMutationResult<string, Error, Omit<MembroFolha, 'id'> & { id?: string }>;
  export function useExcluirMembro(): UseMutationResult<void, Error, string>;
  export function usePerfilFiscal(): UseQueryResult<PerfilFiscal | null> & { indisponivel: boolean }; // ['perfil-fiscal', dashboardId]
  export function useSalvarPerfilFiscal(): UseMutationResult<void, Error, PerfilFiscal>;
  export function useParametrosFiscais(): UseQueryResult<ParametroFiscal[]> & { indisponivel: boolean }; // ['parametros-fiscais']
  export function useSalvarParametro(): UseMutationResult<void, Error, ParametroFiscal & { id?: string }>;
  export function useRegistrarRetirada(): UseMutationResult<string, Error, RpcsNovas['registrar_retirada']['args']>;
  // useLancamentos.ts — a entrada de useExcluirLancamento ganha `vinculo?: string | null`
  ```

**Regras:**
- **Mapeamento:**
  - `deLinha` lê `contato_id`, `vinculo_id`, `equipe_membro_id`, `proxima_data` e
    `configuracao_recorrencia.dia_ancora`; ausentes → `null`;
  - `deLinhaMembro`: `salario` → `valor`, `status === 'ativo'` → `ativo`; `tipo` e `dia_pagamento` ausentes →
    `'funcionario'` e 5.
- **`paraLancamentoDre`:** `paraRegraCategorizada` mais `id` e `contraparte`.
- **Tabela ausente:** `useContatos`, `usePerfilFiscal` e `useParametrosFiscais` com tabela ausente devolvem dados
  vazios e `indisponivel: true`, sem erro na tela.
- **Invalidação:**
  - salvar membro, excluir membro e registrar retirada invalidam `['lancamentos', dashboardId]` e `['folha', …]`;
  - salvar ou excluir contato invalida `['contatos', …]`.
- **`useExcluirLancamento`:** lançamento com `vinculoId` chama `excluir_retirada` em vez do delete (decisão 6).
- **Perfil fiscal:** `useSalvarPerfilFiscal` faz upsert por `dashboard_id`.

- [ ] **Passo 1: escrever os testes que falham.**
  - `modelo.test.ts`:
    - linha com `contato_id`, `vinculo_id`, `proxima_data` e `configuracao_recorrencia {dia_ancora: 5}` → campos
      mapeados;
    - linha antiga sem essas colunas → `null`;
    - `paraLinha` com `contatoId: 'c1'` envia `contato_id`; sem `contatoId`, a chave não vai;
    - `paraLancamentoDre` leva categoria, personalizada e contraparte.
  - `cadastros/modelo.test.ts`: `deLinhaContato` e `deLinhaMembro`, inclusive sem `tipo`/`dia_pagamento` e com
    `status 'inativo'`.
- [ ] **Passo 2:** rodar → FALHAM.
- [ ] **Passo 3:** implementar tipos, mapeadores e hooks.
- [ ] **Passo 4:** rodar → PASSAM; `npm run typecheck` sem erros.
- [ ] **Passo 5: commit** `feat(dados): contatos, folha, perfil fiscal, parâmetros e retirada no React Query`

---

### Task 8: Tela Fluxo de caixa

**Arquivos:**
- Criar: `src/features/fluxo/FluxoDeCaixaPage.tsx`, `src/features/fluxo/TabelaFluxo.tsx`,
  `src/features/fluxo/GraficoProjecao.tsx`, `src/features/fluxo/useFluxoDeCaixa.ts`,
  `src/features/fluxo/apresentacao.ts`, `src/features/fluxo/apresentacao.test.ts`, `src/shared/lib/exportarPdf.ts`
- Modificar: `src/App.tsx`, `src/app/rotas.ts`, `src/app/rotas.test.ts`, `scripts/ui/fixtures.mjs`

**Interfaces:**
- Consome: `fluxoRealizado`, `projetarSaldo`, `faturasAVencer` (Tarefa 2); `useResumoFinanceiro`; `Lancamento`
  com `proximaData`/`diaAncora` (Tarefa 7); `downloadXlsx`/`SheetSpec` (`src/shared/lib/spreadsheetIO.ts`).
- Produz:
  ```ts
  // useFluxoDeCaixa.ts
  export function useProjecao(dias: number): { projecao: Projecao | null; carregando: boolean; erro: Error | null };
  export function useFluxoRealizado(periodo: { inicio: string; fim: string }, granularidade: Granularidade,
    contaId: string | null): { linhas: LinhaFluxo[]; carregando: boolean; erro: Error | null };
  // apresentacao.ts
  export function linhasComMovimento(linhas: LinhaFluxo[]): LinhaFluxo[]; // diário: só dias com realizado ou previsto
  export function montarAbasFluxo(titulo: string, linhas: LinhaFluxo[], granularidade: Granularidade): SheetSpec[];
  export function montarAbaProjecao(projecao: Projecao): SheetSpec[];
  export function resumoDaProjecao(p: Projecao, dias: number): string;
  // exportarPdf.ts
  export interface SecaoPdf { titulo?: string; cabecalho: string[]; linhas: string[][]; destaque?: number[] }
  export async function exportarTabelasPdf(arquivo: string, titulo: string, subtitulo: string, secoes: SecaoPdf[]): Promise<void>;
  ```
- Rota `/fluxo-caixa` e seção `fluxo-caixa` (label "Fluxo de caixa") em `SECTION_TO_ROUTE`, `MENU_ITEMS`
  (`businessOnly: true`) e `BUSINESS_ONLY_SECTIONS`. O menu do modo muda na Tarefa 16.

**Regras:**
- **Abas** "Diário", "Mensal" e "Projeção" (`Tabs` do shadcn):
  - **Diário:** seletor de mês e de conta ("Todas as contas" + contas que não são cartão nem arquivadas).
    - Cabeçalho com saldo inicial e final do mês.
    - Tabela com Dia, Saldo inicial, Entradas, Saídas, Saldo final, Previsto (entradas/saídas) e só os dias com
      movimento.
  - **Mensal:** seletor de ano e de conta; 12 linhas.
  - **Projeção:**
    - botões 30/60/90 dias;
    - gráfico de linha (recharts) do saldo dia a dia, com linha no zero;
    - aviso `role="status"`: `resumoDaProjecao`, "O caixa fica negativo em dd/mm/aaaa." ou "O saldo previsto fica
      positivo nos próximos N dias.";
    - alternativa em texto: tabela do saldo ao fim de cada semana.
- **Projeção** (`useProjecao`):
  - saldo inicial = `disponivel`;
  - pendentes e recorrências (modelos com `recorrente` e `proximaData`) só de contas que não são cartão;
  - `faturasAVencer` de cada cartão não arquivado com dias definidos, até `hoje + dias`.
- **Exportar** (menu com PDF e Planilha):
  - nomes: `fluxo-de-caixa-AAAA-MM`, `fluxo-de-caixa-AAAA` ou `projecao-AAAA-MM-DD`, `.pdf` ou `.xlsx`;
  - `exportarTabelasPdf` imita o visual de `exportarRelatorioPdf`: primeira coluna à esquerda, números à direita,
    quebra de página;
  - jsPDF e exceljs só no clique.
- **Estados:** carregando (Skeleton com `aria-busy`), erro com "Tentar novamente", e vazio ("Nenhum movimento neste
  período.").

- [ ] **Passo 1: escrever os testes que falham** (`apresentacao.test.ts`, com a fixture do realizado da Tarefa 2):
  - `linhasComMovimento` do diário de dezembro, todas as contas → só 05, 06, 10, 12, 15 e 20 (a transferência de
    07/12 entre c1 e c2 não é movimento no total);
  - `montarAbasFluxo` → aba "Fluxo de caixa" com o cabeçalho
    `['Período', 'Saldo inicial', 'Entradas', 'Saídas', 'Saldo final', 'Entradas previstas', 'Saídas previstas']`;
  - `montarAbaProjecao` → uma linha por dia;
  - `resumoDaProjecao` nos dois casos.
  - `rotas.test.ts`: `fluxo-caixa` é exclusiva do empresarial e tem rota.
- [ ] **Passo 2:** rodar → FALHAM.
- [ ] **Passo 3:** implementar a tela, o hook, a apresentação, o helper de PDF, a rota e as fixtures.
- [ ] **Passo 4:**
  - rodar os testes → PASSAM;
  - verificação do front completa;
  - capturas de `/fluxo-caixa` no empresarial (claro/escuro, celular/desktop), e com
    `CAPTURAS_CLIQUE="Projeção"`; olhar as imagens.
- [ ] **Passo 5: commit** `feat(fluxo): tela de fluxo de caixa diário, mensal e projetado com exportação`

---

### Task 9: Tela DRE e grupo da DRE nas categorias

**Arquivos:**
- Criar: `src/features/dre/DrePage.tsx`, `src/features/dre/TabelaDre.tsx`, `src/features/dre/DetalheDaLinha.tsx`,
  `src/features/dre/useDre.ts`, `src/features/dre/apresentacao.ts`, `src/features/dre/apresentacao.test.ts`
- Modificar:
  - `src/features/categorias/Categorias.tsx`, `src/features/categorias/useCategoriasPersonalizadas.tsx`;
  - `src/App.tsx`, `src/app/rotas.ts`, `src/app/rotas.test.ts`, `scripts/ui/fixtures.mjs`.

**Interfaces:**
- Consome: `dreDosMeses`, `percentualDaReceita`, `variacao`, `pontoDeEquilibrio`, `lancamentosDaLinha`, `ORDEM_DRE`
  (Tarefa 1); `gruposPermitidos`, `grupoPadrao`, `ROTULO_GRUPO_DRE`; `paraLancamentoDre`, `useResumoFinanceiro`;
  `LancamentoForm`; `usePerfilFiscal` (Tarefa 7); `exportarTabelasPdf` (Tarefa 8).
- Produz:
  ```ts
  // useDre.ts
  export function useDre(ultimaCompetencia: string, meses: number): { meses: DreMes[]; lancamentos: Lancamento[];
    personalizadas: CategoriaPersonalizada[]; carregando: boolean; erro: Error | null };
  // apresentacao.ts
  export interface LinhaTabelaDre { linha: LinhaDre; rotulo: string; valores: number[]; percentual: number | null;
    variacao: number | null; grupo: GrupoDre | null; destaque: boolean }
  export function linhasDaTabela(meses: DreMes[], regime: Regime | null): LinhaTabelaDre[];
  export function formatarPercentual(v: number | null): string; // '21,3%' | '—'
  export function montarAbasDre(perfil: string, meses: DreMes[], regime: Regime | null): SheetSpec[];
  ```
- Rota `/dre` e seção `dre` (label "DRE"), exclusiva do empresarial, como na Tarefa 8.

**Regras:**
- **Rótulos exatos, na ordem:**
  - "(+) Receita bruta", "(−) Impostos sobre vendas", "(=) Receita líquida";
  - "(−) Custos variáveis", "(=) Margem de contribuição";
  - "(−) Pessoal", "(−) Pró-labore", "(−) Ocupação", "(−) Administrativas", "(−) Marketing";
  - "(=) Resultado operacional", "(±) Resultado financeiro", "(−) IRPJ/CSLL", "(±) Não classificado",
    "(=) Lucro líquido".
- **Linhas condicionais:**
  - IRPJ/CSLL só aparece no Presumido/Real ou com valor ≠ 0;
  - "Não classificado" só com valor ≠ 0, com o botão "Reclassificar".
- **Linhas em destaque:** as `(=)`.
- **Abaixo da linha:** bloco "Abaixo da linha (não entra no lucro)" com Entradas (empréstimos, aportes) e Saídas
  (distribuição de lucros, investimentos, empréstimos pagos).
- **Controles:** mês (padrão: o atual) e "Comparar": Só o mês | 3 | 6 | 12 meses.
  - Só o mês: colunas Valor, % da receita e Variação vs. mês anterior (calcula com 2 meses e mostra 1).
  - Comparação: uma coluna por mês, e o % e a variação do mês escolhido no fim.
- **Cartões acima da tabela:**
  - Margem de contribuição (R$ e %);
  - Lucro líquido (R$ e %);
  - Ponto de equilíbrio: "R$ X de receita por mês para empatar", ou `—` com "Sem margem positiva neste mês.".
- **Detalhe da linha:**
  - clicar numa linha de grupo (botão acessível) abre `DetalheDaLinha`;
  - mostra a lista de `lancamentosDaLinha` com data, descrição, situação e valor;
  - "Editar" em cada item abre `LancamentoForm` com o lançamento (é como se reclassifica).
- **Exportar** PDF/planilha da visão atual (`dre-AAAA-MM`). O botão "Pacote do contador" entra na Tarefa 10.
- **Categorias:**
  - no perfil empresarial, criar ou editar uma categoria personalizada mostra "Grupo da DRE" com
    `gruposPermitidos(tipo)`, padrão `grupoPadrao(tipo)`;
  - grava `grupo_dre`;
  - a lista mostra o rótulo do grupo;
  - coluna ausente (migração não aplicada) → grava sem o grupo, pelo caminho antigo.
- **`personalizadas` de `useDre`:** vêm de `useCategoriasPersonalizadas`, com `grupo_dre`.

- [ ] **Passo 1: escrever os testes que falham** (`apresentacao.test.ts`, com a fixture da Tarefa 1):
  - `linhasDaTabela([dez], 'simples')`:
    - sem IRPJ/CSLL;
    - com "Não classificado" (−80);
    - "(=) Lucro líquido" com percentual 0,35 e `destaque`;
    - "(−) Marketing" com `grupo: 'marketing'`;
  - com `'presumido'` → IRPJ/CSLL aparece com 0;
  - mês sem receita → todos os `percentual` `null`;
  - `formatarPercentual`: `0.2134` → `'21,3%'`; `null` → `'—'`; `-0.0001` → `'0,0%'` (sem `-0,0%`);
  - `montarAbasDre` → aba "DRE" com uma linha por rótulo, mais o bloco "Abaixo da linha".
  - `rotas.test.ts`: `dre` exclusiva do empresarial.
- [ ] **Passo 2:** rodar → FALHAM.
- [ ] **Passo 3:** implementar a tela, o detalhe, o hook, a apresentação, as categorias, a rota e as fixtures.
- [ ] **Passo 4:**
  - rodar os testes → PASSAM;
  - verificação do front completa;
  - capturas de `/dre` no empresarial (4 variações), e com `CAPTURAS_CLIQUE="Comparar"`; olhar as imagens.
- [ ] **Passo 5: commit** `feat(dre): tela da DRE com comparação, análise vertical, detalhe das linhas e grupo nas categorias`

---

### Task 10: Pacote do contador

**Arquivos:**
- Criar: `src/features/dre/pacoteContador.ts`, `src/features/dre/pacoteContador.test.ts`
- Modificar: `src/features/dre/DrePage.tsx`

**Interfaces:**
- Consome: `montarAbasDre` (Tarefa 9); `fluxoRealizado` (Tarefa 2); `useContatos` (Tarefa 7); `useAssinatura`
  (`temRecurso('exportacao_contador')`); `nomeDaCategoria`, `ROTULO_GRUPO_DRE`, `grupoDreDe`; `downloadXlsx`,
  `exportarTabelasPdf`.
- Produz:
  ```ts
  export interface DadosPacote { perfil: string; competencia: string; lancamentos: Lancamento[]; contas: ContaFinanceira[];
    transferencias: Transferencia[]; contatos: Contato[]; personalizadas: CategoriaPersonalizada[]; regime: Regime | null;
    hoje: string }
  export function montarPacoteContador(d: DadosPacote): SheetSpec[];
  export async function exportarPacoteContador(d: DadosPacote): Promise<void>; // contador-AAAA-MM.xlsx + dre-AAAA-MM.pdf
  ```

**Regras:**
- **Abas, nesta ordem e com estes nomes:** "Lançamentos", "DRE", "Fluxo de caixa", "A pagar e a receber",
  "Contatos".
  - **Lançamentos:** os da competência do mês. Colunas: Data, Competência, Tipo, Descrição, Categoria, Grupo DRE,
    Cliente/Fornecedor, Conta, Situação, Data de pagamento, Valor.
  - **DRE:** a do mês (de `montarAbasDre`).
  - **Fluxo de caixa:** o diário do mês, todas as contas.
  - **A pagar e a receber:** todos os pendentes, de qualquer data. Colunas: Vencimento, Tipo, Descrição,
    Cliente/Fornecedor, Valor, Situação ("Vencido" ou "A vencer").
  - **Contatos:** Nome, Tipo, Documento, E-mail, Telefone.
- **Botão "Pacote do contador"** na DRE:
  - com o recurso, baixa os 2 arquivos (decisão 5);
  - sem o recurso, o botão fica desativado, com o texto "Disponível no plano Empresa Pro" e um link para
    `/assinatura`.

- [ ] **Passo 1: escrever os testes que falham:**
  - `montarPacoteContador` com a fixture da Tarefa 1 e 2 contatos:
    - 5 abas com os nomes exatos;
    - "Lançamentos" de dezembro sem a venda de novembro;
    - "A pagar e a receber" com o imposto pendente marcado "A vencer" quando `hoje` é 24/12/2026;
    - "Contatos" com 2 linhas.
- [ ] **Passo 2:** rodar → FALHA.
- [ ] **Passo 3:** implementar o builder, a exportação e o botão.
- [ ] **Passo 4:** rodar → PASSA; verificação do front completa.
- [ ] **Passo 5: commit** `feat(dre): pacote do mês para o contador no plano Empresa Pro`

---

### Task 11: Tela Impostos do empresarial

**Arquivos:**
- Criar:
  - `src/features/impostos/ImpostosEmpresariais.tsx`, `src/features/impostos/PerfilFiscalDialog.tsx`,
    `src/features/impostos/SeloEstimativa.tsx`;
  - `src/features/impostos/ferramentas/TetoMei.tsx`, `CalendarioFiscal.tsx`, `DasSimples.tsx`, `FatorR.tsx`,
    `SimuladorReforma.tsx`, `AlertaDividendos.tsx`;
  - `src/features/impostos/useResumoFiscal.ts`, `src/features/impostos/apresentacao.ts`,
    `src/features/impostos/apresentacao.test.ts`.
- Modificar: `src/features/impostos/ImpostosPage.tsx`, `scripts/ui/fixtures.mjs`
- Remover: `src/features/impostos/Impostos.tsx` (a tela antiga de "Impostos e Taxas")

**Interfaces:**
- Consome: Tarefa 3 inteira; `usePerfilFiscal`, `useSalvarPerfilFiscal`, `useParametrosFiscais` (Tarefa 7);
  `useResumoFinanceiro`, `paraLancamentoDre`; `LancamentoForm`; `useIsAdmin`.
- Produz:
  ```ts
  // useResumoFiscal.ts
  export interface ResumoFiscal {
    perfil: PerfilFiscal | null; parametros: ParametroFiscal[]; lancamentos: LancamentoDre[];
    personalizadas: CategoriaPersonalizada[]; carregando: boolean; erro: Error | null;
    teto: { faturamento: number; limite: number; percentual: number; faixa: FaixaTetoMei; usado: ParametroUsado } | null; // só MEI
    proximoDas: { descricao: string; vencimento: string; valor: number | null; usado: ParametroUsado | null } | null; // MEI e Simples
    fatorR: (ResultadoFatorR & { usado: ParametroUsado }) | null; // só Simples nos Anexos III ou V
  }
  export function useResumoFiscal(): ResumoFiscal;
  // apresentacao.ts
  export type Ferramenta = 'teto_mei' | 'calendario' | 'das_simples' | 'fator_r' | 'reforma' | 'dividendos';
  export function ferramentasDoRegime(perfil: PerfilFiscal): Ferramenta[];
  export function textoDoSelo(usado: ParametroUsado): string;
  export function obrigacoesComSituacao(obrigacoes: ObrigacaoNoCalendario[], lancamentos: { descricao: string; data: string }[]):
    (ObrigacaoNoCalendario & { lancada: boolean })[];
  ```

**Regras:**
- **`ImpostosPage`:** pessoal → redireciona como hoje; empresarial → `ImpostosEmpresariais`.
- **Sem perfil fiscal:** estado vazio "Informe o regime da empresa para ver as ferramentas", com o botão que abre
  `PerfilFiscalDialog`.
- **`PerfilFiscalDialog`:**
  - campos: regime; anexo (só Simples, I–V com a descrição curta); atividade (só MEI); UF (27 siglas); início da
    atividade;
  - também abre pelo botão "Editar perfil fiscal" no topo.
- **`ferramentasDoRegime`:**
  - `mei` → `teto_mei`, `calendario`, `reforma`, `dividendos`;
  - `simples` → `calendario`, `das_simples`, mais `fator_r` nos Anexos III/V, `reforma`, `dividendos`;
  - `presumido`/`real` → `calendario`, `reforma`, `dividendos`.
- **Selo:** cada ferramenta mostra o `SeloEstimativa` com
  `textoDoSelo` = "Estimativa — confirme com seu contador. Fonte: <fonte>. Vigente desde dd/mm/aaaa." mais
  " Valor provisório." quando for.
- **Parâmetro ausente ou inválido:** a ferramenta mostra "Parâmetro indisponível — avise o suporte." e as outras
  seguem.
- **Teto do MEI:**
  - barra com percentual em texto e o faturamento × limite do ano;
  - texto da faixa: 80% "Atenção: perto do teto"; 100% "Passou do teto: o desenquadramento vale a partir de janeiro";
    120% "Passou mais de 20%: o desenquadramento é retroativo ao início do ano".
- **Calendário:**
  - lista de `obrigacoesComSituacao`;
  - obrigações com pagamento têm "Lançar": abre `LancamentoForm` com despesa pendente `impostos`, descrição de
    `descricaoDaObrigacao`, data = vencimento e valor estimado (DAS-MEI ou provisão do Simples);
  - já lançada (mesma descrição e data) mostra "Lançado";
  - Presumido/Real: "Cadastre os vencimentos que seu contador informar como contas a pagar em Lançamentos.".
- **DAS do Simples:** RBT12, faixa, alíquota efetiva e "Guarde R$ X para o DAS de <mês>". Fora da tabela: "Receita
  acima do limite do Simples Nacional.".
- **Fator R:** percentual atual × meta de 28%, e "Faltam cerca de R$ X por mês de pró-labore ou folha" ou "Meta
  atingida: a empresa fica no Anexo III.".
- **Simulador da reforma:**
  - seletor de ano (2026–2033), linha do tempo com os marcos e os provisórios marcados;
  - Presumido/Real: vendas, compras com crédito, débito, crédito e "a pagar" (ou "saldo credor");
  - MEI e Simples: texto curto sobre regime normal × híbrido e o crédito do cliente B2B, sem números.
- **Distribuição de lucros:**
  - tabela do mês por pessoa;
  - aviso para quem passou de R$ 50 mil com a retenção estimada;
  - ressalva fixa: "No Simples Nacional a aplicação dessa retenção ainda é discutida; confirme com seu contador.".
- **Admin:** com `useIsAdmin()`, o link "Editar parâmetros fiscais" leva a `/admin/parametros-fiscais` (a tela é da
  Tarefa 15).

- [ ] **Passo 1: escrever os testes que falham** (`apresentacao.test.ts`):
  - `ferramentasDoRegime` nos 4 regimes, com Simples III (com Fator R) e Simples I (sem);
  - `textoDoSelo` com e sem provisório;
  - `obrigacoesComSituacao`: a DAS com lançamento de mesma descrição e data fica `lancada`; com data diferente, não.
- [ ] **Passo 2:** rodar → FALHA.
- [ ] **Passo 3:** implementar a tela, as ferramentas, o diálogo, o hook e as fixtures (perfil MEI e Simples nas
  capturas). Remover `Impostos.tsx` e conferir com `grep` que nada mais o importa.
- [ ] **Passo 4:**
  - rodar os testes → PASSA;
  - verificação do front completa;
  - capturas de `/impostos` no empresarial (com perfil fiscal nas fixtures) e com `CAPTURAS_CLIQUE="Editar perfil
    fiscal"`; olhar as imagens.
- [ ] **Passo 5: commit** `feat(impostos): perfil fiscal e ferramentas de MEI, Simples, Fator R, reforma e dividendos`

---

### Task 12: Cadastros — clientes, fornecedores e folha

**Arquivos:**
- Criar: `src/features/cadastros/CadastrosPage.tsx`, `src/features/cadastros/ContatosAba.tsx`,
  `src/features/cadastros/ContatoDialog.tsx`, `src/features/cadastros/FolhaAba.tsx`,
  `src/features/cadastros/MembroDialog.tsx`, `src/features/cadastros/saldos.ts`,
  `src/features/cadastros/saldos.test.ts`
- Modificar: `src/App.tsx`, `src/app/rotas.ts`, `src/app/rotas.test.ts`, `scripts/ui/fixtures.mjs`

**Interfaces:**
- Consome: `useContatos`, `useSalvarContato`, `useExcluirContato`, `useMembrosFolha`, `useSalvarMembroFolha`,
  `useExcluirMembro` (Tarefa 7); `normalizarNome` (Tarefa 3); `useResumoFinanceiro`; `ROTULOS_RECORRENCIA`.
- Produz:
  ```ts
  // saldos.ts
  export interface SaldoDoContato { aReceber: number; aReceberVencido: number; aPagar: number; aPagarVencido: number }
  export function saldosPorContato(lancamentos: Lancamento[], contatos: Contato[], hoje: string): Map<string, SaldoDoContato>;
  export function validarMembro(m: Omit<MembroFolha, 'id'>): Partial<Record<'nome' | 'valor' | 'diaPagamento', string>>;
  ```
- Rota `/cadastros` (`?aba=contatos|folha`, padrão `contatos`) e seção `cadastros` (label "Cadastros"), exclusiva do
  empresarial.

**Regras:**
- **`saldosPorContato`:**
  - só pendentes;
  - o vínculo é pelo `contatoId` ou, sem ele, pelo `normalizarNome(contraparte)` igual ao de um contato;
  - vencido = `data < hoje`.
- **Aba Clientes e fornecedores:**
  - busca, filtro (Todos, Clientes, Fornecedores) e alternância "Quem me deve" / "A quem devo";
  - cada alternância lista só quem tem saldo, com os vencidos primeiro e em destaque (texto "vencido" junto da cor);
  - adicionar e editar com nome, tipo, documento, e-mail e telefone;
  - excluir com confirmação ("Os lançamentos continuam com o nome.").
- **Aba Folha:**
  - lista com pessoa, tipo, valor, periodicidade, dia de pagamento e situação;
  - adicionar e editar com pessoa, tipo (Funcionário ou Pró-labore), valor, periodicidade (Mensal, Quinzenal,
    Semanal) e dia de pagamento (1–31);
  - "Desligar"/"Religar" e excluir;
  - textos fixos: "Salvar cria a conta a pagar recorrente na categoria Salários (ou Pró-labore)." e "Encargos como
    INSS e FGTS podem ser lançados como recorrências próprias em Lançamentos.".
- **Indisponível:** tabela ausente → "Cadastros indisponíveis até a atualização do banco." sem quebrar.

- [ ] **Passo 1: escrever os testes que falham** (`saldos.test.ts`):
  - receita pendente vencida de 300 com `contatoId` c1 e uma a vencer de 200 → c1 com a receber 500 e vencido 300;
  - despesa pendente sem `contatoId` e com contraparte `'MARIA  silva'` → conta para o contato "Maria Silva";
  - paga não conta;
  - `validarMembro`: nome vazio, valor 0 e dia 32 → 3 erros; válido → `{}`.
  - `rotas.test.ts`: `cadastros` exclusiva do empresarial.
- [ ] **Passo 2:** rodar → FALHAM.
- [ ] **Passo 3:** implementar a tela, as abas, os diálogos, a rota e as fixtures.
- [ ] **Passo 4:**
  - rodar os testes → PASSAM;
  - verificação do front completa;
  - capturas de `/cadastros` e `/cadastros?aba=folha` no empresarial; olhar as imagens.
- [ ] **Passo 5: commit** `feat(cadastros): clientes e fornecedores com quem me deve e folha no lugar de Equipe`

---

### Task 13: Lançamentos do empresarial e retirada do sócio

**Arquivos:**
- Criar: `src/features/lancamentos/SeletorDeContato.tsx`, `src/features/lancamentos/RetiradaDialog.tsx`,
  `src/features/lancamentos/retirada.ts`, `src/features/lancamentos/retirada.test.ts`
- Modificar: `src/features/lancamentos/LancamentoForm.tsx`, `src/features/lancamentos/LancamentosPage.tsx`,
  `src/features/lancamentos/FiltrosLancamentos.tsx`, `src/features/lancamentos/LancamentoItem.tsx`,
  `src/features/lancamentos/filtro.ts`, `src/features/lancamentos/filtro.test.ts`

**Interfaces:**
- Consome: `useContatos`, `useSalvarContato`, `useRegistrarRetirada`, `useExcluirLancamento` (Tarefa 7);
  `normalizarNome`; `useDashboard` (lista `dashboards`); `useContas`; `Command`/`Popover` de `src/components/ui`.
- Produz:
  ```ts
  // SeletorDeContato.tsx
  export function SeletorDeContato(props: { id: string; tipo: 'receita' | 'despesa';
    valor: { nome: string; contatoId: string | null }; aoMudar: (v: { nome: string; contatoId: string | null }) => void }): JSX.Element;
  // retirada.ts
  export interface FormRetirada { tipo: 'pro_labore' | 'distribuicao_lucros'; valor: string; data: string;
    contaEmpresaId: string | null; perfilPessoalId: string | null; socio: string }
  export function validarRetirada(f: FormRetirada): Partial<Record<'valor' | 'data', string>>;
  export function argsDaRetirada(f: FormRetirada, empresaId: string): RpcsNovas['registrar_retirada']['args'];
  // filtro.ts
  export function agruparPorDia(ls: Lancamento[], ordem?: 'desc' | 'asc'): GrupoDoDia[];
  ```

**Regras:**
- **`SeletorDeContato`** (só no empresarial, no lugar do campo "Cliente"/"Fornecedor" de "Mais opções"):
  - combobox com os contatos do tipo (receita: cliente e ambos; despesa: fornecedor e ambos);
  - texto digitado sem contato igual mostra "Criar “<texto>”", que cria o contato e o seleciona;
  - texto livre sem escolher também vale (o banco liga pelo nome);
  - contatos indisponíveis → o campo de texto atual;
  - o formulário envia `contraparte` e `contatoId`.
- **Atalhos "A receber" e "A pagar"** (empresarial, em Filtros):
  - aplicam `tipo` + `situacao=pendente` + `periodo=todos`;
  - com `situacao` `pendente` ou `vencida`, a lista sai em ordem crescente de data (vencidos primeiro).
  - O destaque de vencido que já existe no item continua.
- **Botão "Retirada do sócio"** (empresarial, no topo de Lançamentos) abre `RetiradaDialog`:
  - campos:
    - tipo (rádio Pró-labore ou Distribuição de lucros);
    - valor e data (hoje);
    - conta da empresa (contas que não são cartão);
    - perfil pessoal de destino (os perfis pessoais do usuário, mais "Não lançar no pessoal"; sem perfil pessoal, só
      essa opção, com a dica "Crie um perfil pessoal para lançar a entrada lá");
    - nome de quem recebe (preenchido com o nome do usuário);
  - texto: "Cria a despesa na empresa e a entrada no perfil pessoal. Excluir uma apaga a outra.".
- **`LancamentoItem`:** com `vinculoId`, mostra o selo "Retirada".
- **Excluir:** a confirmação de lançamento com `vinculoId` diz "A entrada ligada no outro perfil também será
  excluída.".

- [ ] **Passo 1: escrever os testes que falham:**
  - `retirada.test.ts`:
    - valor `'0'` e data vazia → 2 erros;
    - `'1.234,56'` válido;
    - `argsDaRetirada` converte o valor e manda `p_perfil_pessoal_id` `null` em "Não lançar";
  - `filtro.test.ts`: `agruparPorDia(ls, 'asc')` com 10/12, 05/12 e 20/12 → 05, 10, 20; o padrão continua
    decrescente.
- [ ] **Passo 2:** rodar → FALHAM.
- [ ] **Passo 3:** implementar o seletor, os atalhos, o diálogo, o selo e a confirmação.
- [ ] **Passo 4:**
  - rodar os testes → PASSAM;
  - verificação do front completa;
  - capturas de `/lancamentos` no empresarial com `CAPTURAS_CLIQUE="Retirada do sócio"` e de
    `/lancamentos?tipo=receita&situacao=pendente&periodo=todos`; olhar as imagens.
- [ ] **Passo 5: commit** `feat(lancamentos): cliente e fornecedor do cadastro, a receber e a pagar, e retirada do sócio`

---

### Task 14: Início empresarial e alertas

**Arquivos:**
- Criar:
  - `src/features/inicio/BlocoFluxoProjetado.tsx`, `src/features/inicio/BlocoVencimentos.tsx`,
    `src/features/inicio/BlocoImpostos.tsx`, `src/features/inicio/BlocoDre.tsx`;
  - `src/features/inicio/empresarial.ts`, `src/features/inicio/empresarial.test.ts`.
- Modificar: `src/features/inicio/InicioPage.tsx`, `src/features/inicio/useAlertas.ts`, `scripts/ui/fixtures.mjs`

**Interfaces:**
- Consome: `useProjecao` (Tarefa 8); `useDre`, `formatarPercentual` (Tarefa 9); `useResumoFiscal` (Tarefa 11);
  `alertasEmpresariais` (Tarefa 3); `useResumoFinanceiro`; `aPagarAReceber`.
- Produz:
  ```ts
  // empresarial.ts
  export interface ResumoVencimentos { atrasados: { quantidade: number; valor: number }; pagar7: number; receber7: number }
  export function resumoDeVencimentos(pendentes: LancamentoRegra[], hoje: string): ResumoVencimentos;
  export function contextoEmpresarial(projecao30: Projecao | null, fiscal: Pick<ResumoFiscal, 'teto' | 'fatorR'>): ContextoEmpresarial;
  ```

**Regras:**
- **Início empresarial** (§8.1, nesta ordem):
  - **Lançamento rápido.**
  - **Indicadores:**
    - "Saldo em caixa" (`disponivel`);
    - "A receber 30 dias" e "A pagar 30 dias" (com os vencidos na nota, como hoje);
    - "Lucro de <mês> (DRE)" com o lucro líquido do mês e o % da receita; nota "Por competência, inclui pendentes.".
  - **Fluxo projetado 90 dias:** gráfico de linha compacto e o aviso de negativo (ou "Sem saldo negativo previsto."),
    com link para `/fluxo-caixa`.
  - **Vencimentos:** "N atrasados (R$ X) · próximos 7 dias: pagar R$ Y · receber R$ Z", com link para Lançamentos
    filtrado.
  - **Impostos:**
    - MEI: "DAS de <mês> ~R$ X vence dd/mm · Teto do MEI NN%";
    - Simples: "DAS de <mês> ~R$ X vence dd/mm";
    - Presumido/Real: link para o simulador;
    - sem perfil: "Informe o regime da empresa para ver DAS e teto." com link para `/impostos`.
  - **DRE do mês:** "Receita R$ X · Margem de contribuição NN% · Resultado NN%".
  - **Alertas e Cartões.**
- **Modo pessoal:** não muda.
- **`useAlertas`:** no empresarial, acrescenta `alertasEmpresariais(contextoEmpresarial(...))` aos alertas atuais. O
  sino recebe os mesmos.
  - Perfil fiscal ou parâmetros indisponíveis → só os alertas que dependem deles somem.
- **`resumoDeVencimentos`:**
  - atrasados = pendentes com `data < hoje` (receitas e despesas);
  - `pagar7`/`receber7` = pendentes de hoje a hoje + 7.

- [ ] **Passo 1: escrever os testes que falham** (`empresarial.test.ts`):
  - pendentes: despesa 1.900 vencida, receita 3.400 em 3 dias, despesa 2.100 em 7 dias, despesa 500 em 8 dias →
    atrasados 1 (1.900), pagar7 2.100, receber7 3.400;
  - `contextoEmpresarial`: projeção com negativo e teto em `atencao` → os 2 preenchidos; tudo `null` → contexto vazio.
- [ ] **Passo 2:** rodar → FALHA.
- [ ] **Passo 3:** implementar os blocos, o ramo empresarial do Início e a extensão de `useAlertas`.
- [ ] **Passo 4:**
  - rodar os testes → PASSA;
  - verificação do front completa;
  - capturas de `/dashboard` no empresarial e no pessoal (o pessoal tem de sair igual ao da fase 2); olhar as
    imagens.
- [ ] **Passo 5: commit** `feat(inicio): Início empresarial com caixa, fluxo projetado, impostos, DRE e alertas`

---

### Task 15: Perfil fiscal no onboarding e parâmetros fiscais no admin

**Arquivos:**
- Criar: `src/features/admin/ParametrosFiscaisPage.tsx`, `src/features/admin/parametros.ts`,
  `src/features/admin/parametros.test.ts`
- Modificar:
  - `src/features/onboarding/PassoDinheiro.tsx`, `src/features/onboarding/tipos.ts`,
    `src/features/onboarding/tipos.test.ts`;
  - `src/features/configuracoes/Configuracoes.tsx` (link do admin);
  - `src/App.tsx`, `scripts/ui/fixtures.mjs`.

**Interfaces:**
- Consome: `CorpoDoOnboarding.perfil_fiscal` (Tarefa 7); `validarParametro`, `ParametroFiscal` (Tarefa 3);
  `useParametrosFiscais`, `useSalvarParametro` (Tarefa 7); `AdminGuard`.
- Produz:
  ```ts
  // onboarding/tipos.ts — Respostas ganha:
  perfilFiscal: { regime: Regime | ''; anexo: AnexoSimples | ''; atividade: AtividadeMei | ''; uf: string; inicio: string };
  // dadosParaRpc inclui perfil_fiscal só no tipo 'business' com regime escolhido
  // admin/parametros.ts
  export interface EdicaoParametro { chave: string; vigencia_inicio: string; vigencia_fim: string; fonte: string;
    provisorio: boolean; valorJson: string }
  export function paraEdicao(p: ParametroFiscal): EdicaoParametro;
  export function deEdicao(e: EdicaoParametro): { parametro: ParametroFiscal } | { erro: string };
  ```

**Regras:**
- **Passo 2 do onboarding da empresa:**
  - o fieldset "Perfil fiscal (opcional)" vem depois do saldo e do cartão;
  - regime: MEI, Simples Nacional, Lucro Presumido, Lucro Real ou "Ainda não sei", que não grava;
  - anexo só no Simples; atividade só no MEI; UF; início da atividade;
  - trocar o regime limpa anexo e atividade;
  - o pessoal não muda;
  - o texto de etapa continua "N de 2" (R9).
- **`/admin/parametros-fiscais`** (com `AdminGuard`):
  - lista agrupada por chave, com vigência, fonte e o selo "provisório";
  - "Editar" e "Nova vigência" (começa da linha escolhida) abrem um formulário: vigência início/fim, fonte,
    provisório e valor em JSON (`textarea` com rótulo);
  - salvar usa `deEdicao`, que recusa JSON que não abre, `validarParametro`, fonte vazia e fim antes do início;
  - não há exclusão (a história fica);
  - em Configurações, a área do admin ganha o link "Parâmetros fiscais".

- [ ] **Passo 1: escrever os testes que falham:**
  - `tipos.test.ts`:
    - empresa com Simples e anexo III → `perfil_fiscal {regime:'simples', anexo_simples:'III', atividade_mei:null, …}`;
    - "Ainda não sei" → sem a chave;
    - pessoal → sem a chave;
    - Simples sem anexo → erro "Escolha o anexo do Simples.".
  - `parametros.test.ts`:
    - ida e volta de `paraEdicao`/`deEdicao`;
    - JSON quebrado → `{ erro }` com "JSON inválido";
    - `mei_teto` com `anual` 0 → o erro de `validarParametro`;
    - fim antes do início → erro.
- [ ] **Passo 2:** rodar → FALHAM.
- [ ] **Passo 3:** implementar o fieldset, a tela do admin, a rota e o link.
- [ ] **Passo 4:**
  - rodar os testes → PASSAM;
  - verificação do front completa;
  - capturas com `CAPTURAS_ONBOARDING=2 CAPTURAS_PERFIL=business` e de `/admin/parametros-fiscais` (fixture com papel
    admin); olhar as imagens.
- [ ] **Passo 5: commit** `feat(onboarding): perfil fiscal da empresa no passo 2 e tela de parâmetros fiscais do admin`

---

### Task 16: Menu empresarial, rotas antigas e saída das telas substituídas

**Arquivos:**
- Modificar: `src/app/rotas.ts`, `src/app/rotas.test.ts`, `src/App.tsx`, `src/features/relatorios/RelatoriosPage.tsx`,
  `src/features/onboarding/tour/tourSteps.ts` (só o que apontar para itens que saíram)
- Remover: `src/features/fechamento/Fechamento.tsx`, `src/features/fechamento/FechamentoPage.tsx`,
  `src/features/equipe/Equipe.tsx`, `src/features/equipe/EquipePage.tsx`, `src/features/relatorios/Relatorios.tsx`

**Interfaces:**
- Consome: as seções `fluxo-caixa`, `dre` e `cadastros` (Tarefas 8, 9 e 12).
- Produz:
  ```ts
  MENU_POR_MODO.business = ['painel', 'lancamentos', 'contas', 'fluxo-caixa', 'dre', 'impostos', 'cadastros', 'agentes-ia'];
  BARRA_INFERIOR.business = ['painel', 'lancamentos', 'fluxo-caixa'];
  BUSINESS_ONLY_SECTIONS = ['fluxo-caixa', 'dre', 'cadastros'];
  ```

**Regras:**
- **`MENU_ITEMS`:**
  - `impostos` vira "Impostos";
  - saem `equipe` e `fechamento` (e as entradas deles em `SECTION_TO_ROUTE`);
  - o menu pessoal não muda.
- **Rotas antigas:**
  - `/fechamento` → `<Navigate to="/fluxo-caixa" replace />`;
  - `/equipe` → `<Navigate to="/cadastros?aba=folha" replace />`;
  - `RelatoriosPage`: pessoal → `RelatoriosPessoais`; empresarial → `<Navigate to="/dre" replace />`.
- **Arquivos e imports:** os arquivos removidos somem dos imports de `App.tsx`; `grep` confirma que nada mais os
  importa.
- **Tour:** passos do tour global que apontam para `nav-equipe`, `nav-fechamento` ou `nav-relatorios` no empresarial
  saem da lista do empresarial. A reescrita completa é da fase 4.

- [ ] **Passo 1: escrever os testes que falham** (`rotas.test.ts`):
  - menu empresarial com os 8 ids na ordem;
  - barra inferior empresarial;
  - `BUSINESS_ONLY_SECTIONS` igual à lista acima, cada um com rota;
  - nenhum item aponta para `/fechamento` ou `/equipe`;
  - menu pessoal igual ao da fase 2.
- [ ] **Passo 2:** rodar → FALHA.
- [ ] **Passo 3:** aplicar as mudanças e remover os arquivos.
- [ ] **Passo 4:**
  - rodar os testes → PASSA;
  - verificação do front completa (o chunk principal deve cair ou ficar igual);
  - capturas de `/dashboard` no empresarial (menu lateral e barra inferior), `/fechamento` e `/equipe` (abrem as
    telas novas) e `/relatorios` no pessoal; olhar as imagens.
- [ ] **Passo 5: commit** `feat(navegacao): menu empresarial com Fluxo de caixa, DRE, Impostos e Cadastros`

---

### Task 17: Verificação, revisão final e push

Esta tarefa é do controlador, não de um implementador.

- [ ] **Passo 1:** verificação completa:
  - front: `npm run typecheck && npm run lint && npm test && npm run build`;
  - `scripts/deno/checar-functions.sh`;
  - banco do zero mais reaplicação das 3 migrações novas pelo nome;
  - capturas do empresarial em todas as rotas novas, claro/escuro e celular/desktop.
- [ ] **Passo 2:** revisão final do branch (fase 3), uma rodada de correções e uma re-revisão com escopo.
- [ ] **Passo 3:** push em `claude/modest-maxwell-dra02s`; atualizar a descrição do PR #3 com a fase 3 (o que entrou,
  verificação, foco → testes, decisões, notas de deploy) mantendo as seções das fases 1 e 2; acompanhar o CI.
- [ ] **Passo 4:** acrescentar às notas de deploy da fase 4:
  - confirmar o DAS-MEI de 2027 quando o decreto do salário mínimo sair, e marcar não provisório;
  - rever as alíquotas provisórias da reforma a cada resolução do Senado;
  - o backfill de contatos e da folha roda na migração;
  - `supabase functions` não mudam nesta fase.
