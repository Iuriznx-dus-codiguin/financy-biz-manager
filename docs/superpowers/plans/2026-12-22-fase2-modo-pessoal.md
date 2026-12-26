# Fase 2 — Modo pessoal: plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans
> para implementar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhamento.

**Objetivo:** deixar o modo pessoal com os 7 itens do spec: Início, Lançamentos, Contas e cartões, Orçamento,
Objetivos, Relatórios e Assistente. Os itens novos são Orçamento por categoria com alertas, Objetivos com aportes,
Relatórios enxutos com exportação, Categorias dentro de Configurações e as "Contas e Compromissos" virando contas a
pagar. Também entram o Início do modo pessoal e o onboarding em 3 passos, que grava o saldo na conta principal.
O app continua funcionando ao fim de cada commit, e o WhatsApp/n8n não muda.

**Arquitetura:**
- **Banco:** a fase 1 já deu contas, lançamentos unificados e a regra única. Esta fase acrescenta `orcamentos` e
  `metas_aportes`, a coluna `metas.conta_id`, o escopo por perfil em `categorias_personalizadas` e a conversão dos
  `impostos` dos perfis pessoais em despesas. Tudo em migrações novas.
- **Regras puras:** orçamento, objetivos e relatórios ficam em `supabase/functions/_shared/*.ts`, para o assistente
  reusar na fase 4.
- **Telas:** usam o cache do React Query que Início e Contas já leem (lançamentos de todo o período). Nenhuma leitura
  nova de lançamentos é criada.

**Stack:** React 18, TypeScript, Vite, Tailwind/shadcn, React Query, recharts, jsPDF e exceljs (carregados só ao
exportar); Supabase (Postgres/RLS); Vitest 3.2.4 via `npx`; Postgres 16 local com shim (`scripts/db`); Playwright
pré-instalado para as capturas.

**Spec:** `docs/superpowers/specs/2026-12-17-reestruturacao-produto-design.md` (§5.2, §7, §9.3, §10, §12, §13 e
§15.11). Base: plano da fase 1 (`docs/superpowers/plans/2026-12-17-fase1-fundacao.md`) já implementado neste branch.

**Fora desta fase:**
- **Fase 3:** `categorias_personalizadas.grupo_dre`; conversão dos `impostos` dos perfis empresariais (a função desta
  fase já aceita o tipo); perfil fiscal no onboarding da empresa; Início, menu e telas do modo empresarial; alerta de
  saldo projetado negativo (depende do fluxo projetado).
- **Fase 4:**
  - assistente e insights na regra única;
  - reescrita do tour;
  - contraste do `--primary`;
  - guarda no banco para excluir conta com movimento;
  - resumo de saldos e faturas no servidor (hoje o front lê o histórico inteiro, o que basta sem usuários ativos);
  - guia de deploy e prompt do Lovable.

## Restrições globais

- **Arquivos intocáveis:** `.env`, o `project_id` de `supabase/config.toml`,
  `src/integrations/supabase/client.ts` e `types.ts`, o `lovable-tagger` e o bloco `server` de `vite.config.ts`, os
  lockfiles. O front não depende de variável de ambiente nova. `npm install` só com `--no-save`.
- **Migrações:**
  - Migração publicada nunca é editada: crie uma nova, idempotente, sem apagar dado, com `-- REVERSÃO:` comentada no
    cabeçalho.
  - As migrações `20261217*` e `20261222*` deste branch nunca foram publicadas e podem ser corrigidas no próprio
    arquivo durante as rodadas de correção (R14).
  - Nenhuma tabela ou coluna atual é renomeada ou apagada.
- **n8n:** tabelas, colunas e slugs atuais continuam aceitos. Um insert sem as colunas novas funciona e recebe os
  valores por gatilho (gatilhos só preenchem, nunca recusam um insert do n8n). Nenhum payload enviado ao n8n muda.
- **Identidade visual:** verde da marca (`--primary` 142°), DM Sans no texto e Space Grotesk nos títulos, logos atuais,
  claro/escuro, componentes shadcn de `src/components/ui`, barra lateral no desktop, menu lateral e barra inferior no
  celular.
- **Números:** BRL; cor só para o sinal (verde entrada, vermelho saída) e sempre com texto ou ícone junto. As barras
  de progresso também têm o percentual em texto.
- **WCAG 2.1 AA:**
  - contraste 4,5:1, foco visível, todo campo com rótulo, navegação por teclado, toque de 44 px no celular,
    `aria-live` nos avisos, respeito a `prefers-reduced-motion`;
  - gráficos com alternativa em texto ou tabela.
- **Dinheiro e datas:** dinheiro em centavos inteiros no cálculo (`_shared/dinheiro.ts`). Datas `AAAA-MM-DD` sem fuso;
  "hoje" é o de `America/Sao_Paulo` (`_shared/datas.ts`). Mês de referência é sempre o dia 1 (`AAAA-MM-01`).
- **Tabelas e RPCs fora de `types.ts`:** acessadas só pelos helpers `src/shared/lib/tabelasNovas.ts` e
  `src/shared/lib/rpcNovas.ts`.
- **Erros para o usuário:**
  - passam por `mensagemDeErro`/`erroDaFunction` (`src/shared/lib/erros.ts`);
  - erro de mutação dos hooks já vem traduzido: mostre `error.message`, sem passar de novo por `mensagemDeErro` (R18).
- **Assinatura:** `lancamentos`, `contas`, `orcamento`, `metas` e `relatorios` continuam bloqueados sem assinatura
  ativa. `ALLOWED_SECTIONS_WHEN_BLOCKED` não muda.
- **Textos:** em português do Brasil.
- **Commits:** atômicos, em português (Conventional Commits), adicionados por caminho, terminando com:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` e
  `Claude-Session: https://claude.ai/code/session_01TmiYnyCk71EGfhzAoJj6dJ`.

**Regras de cálculo desta fase:**
- **Gasto do orçamento:** despesas **pagas e pendentes** com `data` no mês (o que já foi gasto mais o que está
  comprometido).
  - Compra no cartão conta na data da compra, e cada parcela na sua `data`.
  - Transferências, inclusive pagamento de fatura e aporte a objetivo, nunca contam.
  - A chave da categoria é o nome da personalizada quando houver; senão, o slug.
- **Relatórios** "Gastos por categoria" e "Entradas × gastos": só lançamentos **pagos**, pela `data`. É a mesma regra
  do "Sobrou no mês" (§5.2).
- **Progresso do objetivo** = soma dos aportes (`metas.valor_atual`, mantido pelo banco).

**Comandos de verificação** (usados nos passos):
- **Vitest de um arquivo:** `npx --yes vitest@3.2.4 run <arquivo>` (o fuso já vem do `vitest.config.mjs`).
- **Banco:**
  - suba o Postgres se preciso
    (`su pgrunner -c "/usr/lib/postgresql/16/bin/pg_ctl -D ~/data -o '-p 54399 -k /tmp' -l ~/pg.log start"`);
  - depois rode
    `dropdb -h /tmp -p 54399 -U postgres --if-exists financy_local && PGHOST=/tmp PGPORT=54399 scripts/db/apply-migrations.sh financy_local && PGHOST=/tmp PGPORT=54399 scripts/db/testes/rodar.sh financy_local`;
  - esperado: só as 3 falhas antigas conhecidas na aplicação (20250827211918, 20250918173518, 20250920201928) e
    "todos os testes SQL passaram";
  - migração nova ou editada: reaplique o arquivo no banco já migrado (`psql ... -v ON_ERROR_STOP=1 -f`) e rode os
    testes de novo. Isso prova a idempotência.
- **Functions:** `scripts/deno/checar-functions.sh` → sem erros.
- **Front:** `npm run typecheck && npm run lint && npm test && npm run build` → 0 erros de lint (os avisos que já
  existem podem ficar). O chunk principal não cresce mais de 10% sobre 803,77 kB.
- **Capturas:**
  - rode `npm run build` e depois
    `CAPTURAS_PERFIL=personal CAPTURAS_DIR=<pasta> node scripts/ui/capturas.mjs <rotas>` (e `business` quando a tarefa
    mexe nos dois modos);
  - olhe as imagens, apague `dist/` e confira que não ficou processo `vite` vivo
    (`ps -eo pid,args | grep vite.js`).

## Foco de revisão

1. **Mês do orçamento:**
   - parcelas de uma compra no cartão caem cada uma no mês da sua `data`;
   - pendente do mês conta, e pago de outro mês não conta;
   - pagamento de fatura e aporte a objetivo não contam;
   - categoria personalizada "Pets" (gravada como `outros` + nome) não se mistura com o orçamento de `outros`.

   Testado na Tarefa 1 e conferido na tela da Tarefa 6.
2. **Aporte com conta de destino:**
   - vira transferência e não muda o "Sobrou no mês";
   - excluir o aporte apaga a transferência, e excluir a transferência apaga o aporte;
   - excluir o objetivo mantém as transferências (o dinheiro foi movido de verdade);
   - `valor_atual` acompanha a soma, e um objetivo antigo com `valor_atual` > 0 mantém o valor.

   Testado na Tarefa 3.
3. **Categorias por perfil:**
   - o mesmo nome pode existir em dois perfis;
   - um perfil não lista as categorias do outro;
   - categoria antiga sem perfil vai para o perfil padrão;
   - inserir sem `dashboard_id` cai no perfil padrão.

   Testado na Tarefa 4 e usado na Tarefa 5.
4. **Contas e Compromissos convertidas duas vezes:**
   - rodar a conversão de novo não duplica;
   - o imposto recorrente antigo para de gerar cópias em `impostos`, e a despesa convertida passa a recorrer;
   - percentuais e perfis empresariais ficam intocados.

   Testado na Tarefa 4.
5. **Onboarding:**
   - concluído duas vezes não duplica nada;
   - o saldo informado vai para a conta principal;
   - o cartão opcional exige dias de 1 a 31;
   - o tipo de perfil oferecido respeita o plano, quando já há assinatura.

   Testado na Tarefa 11.

## Decisões deste plano (interpretações do spec, para conferir)

1. **Orçamento sem mês:** o orçamento não tem mês, porque se repete todo mês (a tabela da §10.1 não tem mês).
   - "Copiar do mês anterior" virou **"Usar gastos do mês passado"**: preenche os limites com o gasto do mês anterior
     de cada categoria.
   - "Sugestão pela média" usa a média dos 3 meses cheios anteriores.
   - Os dois arredondam para cima em reais inteiros, e o usuário confirma antes de gravar.
2. **O que conta como gasto:** o orçamento conta pagos e pendentes, e os relatórios contam só pagos (ver "Regras de
   cálculo desta fase").
3. **Objetivos:** ganham **"Resgatar"** (aporte negativo), para o progresso não ficar errado quando o dinheiro sai.
   Excluir um objetivo mantém as transferências já feitas.
4. **Colunas do spec que não entram:**
   - `orcamentos` sem a coluna `ativo`: remover apaga a linha.
   - Sem `transferencias.meta_id`: o vínculo fica em `metas_aportes.transferencia_id`.
5. **Categorias:** vão para Configurações nos **dois** modos, porque a §13 tira a tela Categorias dos dois menus.
6. **Início pessoal:** mostra 3 números (Saldo em contas, Faturas abertas, Sobrou no mês), como o rascunho da §7. A
   receber e A pagar ficam na lista "Próximas contas". O Início empresarial não muda nesta fase.
7. **Sino de alertas** (§9.3): entra nesta fase, com os alertas do Início.

---

### Task 1: Regras de orçamento e alertas de orçamento

**Arquivos:**
- Criar: `supabase/functions/_shared/orcamento.ts`, `supabase/functions/_shared/orcamento.test.ts`,
  `src/shared/lib/orcamento.ts` (reexport)
- Modificar: `supabase/functions/_shared/alertas.ts`, `supabase/functions/_shared/alertas.test.ts`

**Interfaces:**
- Consome: `LancamentoRegra` (`_shared/financeiro.ts`); `paraCentavos`/`deCentavos`/`formatarBRL`
  (`_shared/dinheiro.ts`); `inicioDoMes`, `fimDoMes`, `somarMeses` (`_shared/datas.ts`); `Alerta` (`_shared/alertas.ts`).
- Produz:
  ```ts
  export interface LancamentoCategorizado extends LancamentoRegra { categoria: string; categoria_personalizada?: string | null }
  /** '' em categoria_personalizada = sem personalizada (mesma convenção da tabela orcamentos). */
  export interface OrcamentoRegra { categoria: string; categoria_personalizada: string; valor_mensal: number }
  export type NivelOrcamento = 'ok' | 'atencao' | 'estourado';
  export interface ItemOrcamento { chave: string; categoria: string; categoria_personalizada: string; orcado: number;
    gasto: number; restante: number; percentual: number; nivel: NivelOrcamento }
  export interface ResumoOrcamento { mes: string; itens: ItemOrcamento[]; orcado: number; gasto: number;
    percentual: number; pior: ItemOrcamento | null; foraDoOrcamento: number }
  export interface SugestaoOrcamento { categoria: string; categoria_personalizada: string; valor_mensal: number }
  export function chaveDaCategoria(categoria: string, personalizada?: string | null): string; // 'p:<nome>' | 's:<slug>'
  export function nivelDoOrcamento(gasto: number, orcado: number): NivelOrcamento;
  export function gastosDoMesPorCategoria(ls: LancamentoCategorizado[], mes: string): Map<string, number>;
  export function resumoDoOrcamento(orcamentos: OrcamentoRegra[], ls: LancamentoCategorizado[], mes: string): ResumoOrcamento;
  export function sugestaoPelaMedia(ls: LancamentoCategorizado[], mes: string, meses?: number): SugestaoOrcamento[];
  export function gastosDoMesAnterior(ls: LancamentoCategorizado[], mes: string): SugestaoOrcamento[];
  export function orcadoRealizado(orcamentos: OrcamentoRegra[], ls: LancamentoCategorizado[], meses: string[]):
    { mes: string; orcado: number; realizado: number }[];
  // alertas.ts
  export type TipoAlerta = 'contas_vencidas' | 'vencendo_3_dias' | 'fatura_fechando' | 'orcamento_atencao' | 'orcamento_estourado';
  export function alertasDeOrcamento(resumo: ResumoOrcamento, nomeDe: (item: ItemOrcamento) => string): Alerta[];
  ```

**Regras:**
- **Gasto do mês:** despesas pagas e pendentes com `data` entre `inicioDoMes(mes)` e `fimDoMes(mes)`, agrupadas por
  `chaveDaCategoria`.
- **Nível pelo valor exato em centavos:** `atencao` quando `gasto ≥ 80% do orçado`, `estourado` quando
  `gasto ≥ orçado`, `ok` abaixo disso.
- **Item do resumo:**
  - `percentual` é inteiro, arredondado para baixo (`floor(gasto × 100 / orçado)`);
  - `restante = orçado − gasto` (negativo quando estoura).
- **Totais do resumo:**
  - itens em ordem decrescente de percentual;
  - `orcado`/`gasto`/`percentual` são o total das categorias com orçamento;
  - `pior` é o primeiro item, ou `null` sem itens;
  - `foraDoOrcamento` é o gasto das categorias sem orçamento.
- **Sugestões:**
  - média dos `meses` (padrão 3) meses cheios antes de `mes`, contando mês sem gasto como zero; gasto do mês anterior
    em `gastosDoMesAnterior`;
  - as duas arredondam para cima em reais inteiros e devolvem só valores > 0, em ordem decrescente;
  - `categoria` e `categoria_personalizada` saem da chave: personalizada → `outros` + nome, como o formulário grava.
- **`orcadoRealizado`:** por mês da lista, a soma do orçado e o gasto do mês nas categorias que têm orçamento.
- **`alertasDeOrcamento`:**
  - no máximo 2 alertas, os dois com `rota: '/orcamento'`;
  - `orcamento_estourado`: título "1 categoria passou do orçamento" ou "N categorias passaram do orçamento"; detalhe
    com até 3 nomes e percentuais ("Lazer 120%"), mais "e mais N" quando passar de 3; `valor` = soma dos excessos;
  - `orcamento_atencao`: título "1 categoria chegou a 80% do orçamento" ou "N categorias chegaram a 80% do orçamento";
    `valor` = soma dos restantes.

- [ ] **Passo 1: escrever os testes que falham** (`mes = '2026-12-01'`):
  - `gasto conta pagas e pendentes pela data`: Mercado paga 300 (05/12), Mercado pendente 200 (28/12), Mercado paga
    999 (30/11), receita 5000 (05/12) → Mercado em dezembro = 500.
  - `personalizada separada de outros`: `outros`+`Pets` 80 e `outros` 20 → `p:Pets` 80 e `s:outros` 20.
  - `parcelas no mês da data`: 3 parcelas de 100 (29/11, 29/12, 29/01) → 100 em dezembro.
  - `resumo`:
    - orçamentos Mercado 600, Lazer 100, Transporte 200;
    - gastos Mercado 500, Lazer 120, Transporte 50, Saúde 70;
    - esperado: itens Lazer (120%, estourado, restante −20), Mercado (83%, atenção), Transporte (25%, ok);
    - totais: orçado 900, gasto 670, percentual 74, pior Lazer, foraDoOrcamento 70.
  - `limites do nível` (orçado 100): 79,99 ok; 80 atenção; 99,99 atenção; 100 estourado; 0,10 + 0,20 sem erro de
    ponto flutuante.
  - `sugestão pela média`:
    - Mercado set 300, out 330, nov 360 → 330;
    - Lazer só em novembro, 100 → 34;
    - gasto de dezembro não entra.
  - `gastos do mês anterior`: novembro 360,40 → 361.
  - `orçado × realizado` em outubro e novembro com os dados acima.
  - Alertas:
    - `alertasDeOrcamento` com o resumo acima → estourado ("1 categoria passou do orçamento", "Lazer 120%", valor 20)
      e atenção ("1 categoria chegou a 80% do orçamento", "Mercado 83%", valor 100);
    - todos ok → `[]`;
    - 4 estourados → 3 nomes e "e mais 1".
- [ ] **Passo 2:** rodar os dois arquivos de teste → FALHAM.
- [ ] **Passo 3:** implementar `orcamento.ts`, o reexport e a extensão de `alertas.ts`. `alertasBasicos` não muda.
- [ ] **Passo 4:** rodar → PASSAM.
- [ ] **Passo 5: commit** `feat(orcamento): regra do orçamento mensal por categoria e alertas de 80% e 100%`

---

### Task 2: Regras de objetivos e de relatórios

**Arquivos:**
- Criar: `supabase/functions/_shared/objetivos.ts`, `supabase/functions/_shared/objetivos.test.ts`,
  `supabase/functions/_shared/relatorios.ts`, `supabase/functions/_shared/relatorios.test.ts`,
  `src/shared/lib/objetivos.ts`, `src/shared/lib/relatorios.ts` (reexports)

**Interfaces:**
- Consome: `resultadoDoPeriodo` (`_shared/financeiro.ts`); `LancamentoCategorizado`, `chaveDaCategoria`
  (`_shared/orcamento.ts`); `percentual` e os helpers de centavos (`_shared/dinheiro.ts`); `inicioDoMes`, `somarMeses`
  (`_shared/datas.ts`).
- Produz:
  ```ts
  // objetivos.ts
  export type SituacaoObjetivo = 'em_andamento' | 'concluido' | 'atrasado';
  export interface ObjetivoRegra { valor_meta: number; valor_atual: number; prazo: string }
  export function situacaoDoObjetivo(o: ObjetivoRegra, hoje: string): SituacaoObjetivo;
  export function progressoDoObjetivo(o: ObjetivoRegra): number;        // 0..100, inteiro, arredondado para baixo
  export function mesesAtePrazo(hoje: string, prazo: string): number;
  export function sugestaoMensal(o: ObjetivoRegra, hoje: string): number | null;
  export function somaDosAportes(aportes: { valor: number }[]): number;
  // relatorios.ts
  export interface GastoCategoria { chave: string; categoria: string; categoria_personalizada: string | null;
    valor: number; percentual: number }
  export interface MesEvolucao { mes: string; receitas: number; despesas: number; resultado: number }
  export function gastosPorCategoria(ls: LancamentoCategorizado[], inicio: string, fim: string): GastoCategoria[];
  export function evolucaoMensal(ls: LancamentoRegra[], ultimoMes: string, meses: number): MesEvolucao[];
  ```

**Regras:**
- **Situação:** `concluido` quando `valor_atual ≥ valor_meta` (vale mesmo com o prazo vencido); senão `atrasado` se
  `prazo < hoje`; senão `em_andamento`.
- **Progresso:** `floor(atual × 100 / meta)` limitado a 0..100; `meta ≤ 0` → 0.
- **`mesesAtePrazo`:** meses entre `inicioDoMes(hoje)` e `inicioDoMes(prazo)`; prazo no mês atual ou no futuro → no
  mínimo 1; prazo vencido → 0.
- **Sugestão mensal:**
  - concluído → 0; atrasado → `null`;
  - senão, a falta em centavos dividida pelos meses, arredondada para cima no centavo.
- **`gastosPorCategoria`:**
  - só despesas **pagas** com `data` no intervalo, agrupadas por `chaveDaCategoria`, em ordem decrescente;
  - `percentual` com uma casa sobre o total.
- **`evolucaoMensal`:** os `meses` meses terminando no mês de `ultimoMes`, em ordem cronológica, cada um com
  `resultadoDoPeriodo` do mês.

- [ ] **Passo 1: escrever os testes que falham** (`hoje = '2026-12-22'`):
  - Objetivos:
    - `situação e progresso`:
      - meta 1200, atual 300, prazo 2027-06-30 → em andamento, 25%, 6 meses, sugestão 150;
      - prazo 2026-12-31 → 1 mês, sugestão 900;
      - prazo 2026-12-21 → atrasado, sugestão `null`;
      - atual 1200 → concluído, 100%, sugestão 0;
      - atual 1300 com prazo vencido → concluído, 100%.
    - `sugestão arredonda para cima`: falta 1000 em 3 meses → 333,34.
    - `soma dos aportes`: 0,10 + 0,20 − 0,05 → 0,25.
  - Relatórios:
    - `gastos por categoria só pagos`: Mercado paga 300 e pendente 200, Lazer paga 100 em dezembro; receita ignorada
      → Mercado 300 (75,0%), Lazer 100 (25,0%).
    - `evolução`: 6 meses terminando em dezembro, com um mês sem lançamentos → 6 entradas em ordem, zeros no mês
      vazio, resultado = receitas pagas − despesas pagas.
- [ ] **Passo 2:** rodar → FALHAM.
- [ ] **Passo 3:** implementar os dois módulos e os reexports.
- [ ] **Passo 4:** rodar → PASSAM.
- [ ] **Passo 5: commit** `feat(objetivos): regras de situação, progresso e sugestão mensal; agregações dos relatórios`

---

### Task 3: Banco — orçamentos, aportes e conta do objetivo

**Arquivos:**
- Criar: `supabase/migrations/20261222120000_orcamentos_e_objetivos.sql`,
  `scripts/db/testes/65_orcamentos_objetivos.sql`

**Interfaces:**
- Consome:
  - o bloco de RLS das tabelas novas da fase 1 (dono com `user_has_dashboard_access`, mais as policies RESTRICTIVE
    "Assinatura ativa para inserir/alterar" com `(SELECT public.minha_assinatura_ativa())`, `REVOKE ALL` de `anon` e
    `authenticated` e grants explícitos). Ver `contas_financeiras` em `20261217120100_contas_e_lancamentos.sql`;
  - `contas_financeiras` e `transferencias` (`tipo` já aceita `aporte_objetivo`);
  - `public.hoje_brasil()`.
- Produz:
  - Tabela `orcamentos` (`id uuid`, `user_id`, `dashboard_id` NOT NULL com FK que cascateia, `categoria text` NOT NULL
    e não vazia, `categoria_personalizada text NOT NULL DEFAULT ''`, `valor_mensal numeric(14,2)` CHECK
    `> 0 AND < 100000000`, `created_at`, `updated_at`).
    - Restrição única nomeada `orcamentos_perfil_categoria_key (dashboard_id, categoria, categoria_personalizada)`:
      o front faz upsert com `onConflict: 'dashboard_id,categoria,categoria_personalizada'`.
  - Tabela `metas_aportes` (`id uuid`, `user_id`, `dashboard_id`, `meta_id uuid` com FK que cascateia, `valor
    numeric(14,2)` CHECK `<> 0 AND abs(valor) < 100000000`, `data date NOT NULL`, `transferencia_id uuid NULL` com
    FK para `transferencias` ON DELETE CASCADE, `created_at`, `updated_at`).
    - O gatilho preenche `user_id`/`dashboard_id` a partir da meta quando faltam e recusa meta de outro usuário.
  - Coluna `metas.conta_id uuid NULL` com FK para `contas_financeiras` ON DELETE SET NULL. Validação: conta do mesmo
    perfil, não arquivada e que não seja cartão.
  - Gatilhos:
    - (a) `AFTER INSERT/UPDATE/DELETE` em `metas_aportes` → `metas.valor_atual` = soma dos aportes da meta;
    - (b) `AFTER DELETE` em `metas_aportes` → apaga a transferência vinculada, se houver;
    - (c) `BEFORE DELETE` em `metas` → desvincula as transferências (`transferencia_id = NULL` nos aportes), para a
      exclusão do objetivo manter as transferências;
    - (d) `BEFORE INSERT/UPDATE` em `metas` → `progresso` = `round(valor_atual / valor_meta × 100)` (0 se meta ≤ 0) e
      `status` = `concluida` (atual ≥ meta), `atrasada` (prazo < hoje) ou `em_andamento`.
  - Backfill: cada meta com `valor_atual > 0` e sem aportes ganha um aporte de mesmo valor, com
    `data = least(created_at::date, hoje)`. Idempotente.
  - RPC `registrar_aporte(p_meta_id uuid, p_valor numeric, p_data date, p_conta_origem_id uuid DEFAULT NULL)
    RETURNS uuid` (id do aporte), SECURITY INVOKER, começando pela checagem de assinatura como as RPCs da fase 1:
    - meta invisível → `P0002` "Objetivo não encontrado";
    - resgate (valor negativo) maior que o guardado → `P0001` "O resgate passa do valor guardado no objetivo";
    - com `metas.conta_id` e `p_conta_origem_id`: a origem é do mesmo perfil, não é cartão, não está arquivada e é
      diferente da conta do objetivo (senão `P0001` com mensagem em português);
    - cria a transferência `aporte_objetivo` (valor positivo: origem → conta do objetivo; negativo: o contrário, com
      `abs(valor)`), com descrição "Aporte: <título>" ou "Resgate: <título>", e grava o aporte com
      `transferencia_id`;
    - sem conta no objetivo, ou sem origem, grava só o aporte;
    - `GRANT EXECUTE` só para `authenticated` e `service_role`.

- [ ] **Passo 1: escrever `65_orcamentos_objetivos.sql`** no estilo de `60_contas.sql` (usuários A e B, assinatura
  ativa para A, `SET ROLE authenticated` com claims). Cada asserção precisa poder falhar: prove por mutação em pelo
  menos três casos.
  - Orçamentos:
    - A cria, lista e faz upsert do mesmo (perfil, categoria, personalizada), que atualiza o valor sem duplicar;
    - B não vê nem altera os de A;
    - sem assinatura não insere;
    - valor 0 é recusado;
    - `outros` + `''` e `outros` + `Pets` convivem.
  - Aportes:
    - sem conta: +300 → `valor_atual` 300, `progresso` e `status` coerentes;
    - com conta: +200 com origem corrente → transferência `aporte_objetivo` corrente → poupança de 200;
    - resgate −50 → transferência poupança → corrente de 50;
    - resgate maior que o guardado → erro;
    - origem cartão → erro;
    - conta do objetivo em outro perfil → erro.
  - Exclusões:
    - excluir o aporte → a transferência some e `valor_atual` volta;
    - excluir a transferência → o aporte some;
    - excluir o objetivo → os aportes somem e as transferências ficam.
  - Backfill e recálculo:
    - meta antiga com `valor_atual` 250 → um aporte de 250, e reaplicar a função de backfill não duplica;
    - `valor_meta` alterado → `progresso` recalculado.
  - `excluir_dashboard` leva orçamentos e aportes.
- [ ] **Passo 2:** rodar os testes de banco → o arquivo novo FALHA (objetos não existem).
- [ ] **Passo 3:** escrever a migração, idempotente e com `-- REVERSÃO:`.
- [ ] **Passo 4:** rodar o banco do zero e reaplicar a migração → só as 3 falhas antigas, todos os testes SQL passam.
- [ ] **Passo 5: commit** `feat(banco): orçamentos, aportes de objetivos e conta do objetivo`

---

### Task 4: Banco — categorias por perfil e Contas e Compromissos viram despesas

**Arquivos:**
- Criar: `supabase/migrations/20261222120100_categorias_por_perfil_e_impostos_pessoais.sql`,
  `scripts/db/testes/66_categorias_impostos.privilegiado.sql`

**Interfaces:**
- Consome: `categorias_personalizadas` (coluna `dashboard_id` já existe, nula em linhas antigas; único atual
  `categorias_personalizadas_user_id_nome_tipo_key`); `impostos` (`valor_tipo`, `tipo_recorrencia`, `proxima_data`);
  `public._gerar_recorrencias_impostos(uuid)` (versão de `20261217120000`); o gerador de despesas recorrentes da fase 1.
- Produz:
  - **Categorias:**
    - backfill de `categorias_personalizadas.dashboard_id` nulo → perfil padrão do usuário;
    - gatilho `BEFORE INSERT` que preenche `dashboard_id` nulo com o perfil padrão (só preenche);
    - troca do único por `categorias_personalizadas_perfil_nome_tipo_key (dashboard_id, nome, tipo)`.
    - A reversão recria o único antigo e avisa que falha se houver nomes repetidos entre perfis.
  - **Despesas convertidas:** coluna `despesas.legado_imposto_id bigint NULL`, com índice único parcial onde não é
    nula.
  - **Função `_migrar_impostos_legados(p_tipo_perfil text) RETURNS integer`:**
    - SECURITY DEFINER; `REVOKE` de `public`, `anon` e `authenticated`;
    - converte cada `impostos` com `valor_tipo = 'fixo'` dos perfis do tipo pedido (perfil = `dashboard_id`, ou o
      padrão quando nulo) que ainda não tem despesa com o mesmo `legado_imposto_id`;
    - campos da despesa: `categoria` = `impostos-taxas` no pessoal e `impostos` no empresarial, `data` = vencimento,
      `status` = `paga` se `pago` e senão `pendente`, mesma descrição e valor;
    - recorrência: `recorrente`, `tipo_recorrencia`, `proxima_data` e `status_recorrencia = 'pendente'`;
    - `origem = 'app'`, `legado_imposto_id` = id do imposto.
  - **Gerador de impostos:** nova definição de `_gerar_recorrencias_impostos` (`CREATE OR REPLACE` nesta migração),
    que ignora impostos com despesa convertida.
  - A migração executa `SELECT public._migrar_impostos_legados('personal');`. Os perfis empresariais ficam para a
    fase 3.
  - Nada é apagado de `impostos`.

- [ ] **Passo 1: escrever `66_categorias_impostos.privilegiado.sql`.**
  - Categorias:
    - mesmo nome/tipo em dois perfis de A → aceito;
    - repetido no mesmo perfil → `23505`;
    - insert sem `dashboard_id` → perfil padrão;
    - linha antiga com `dashboard_id` nulo → padrão após o backfill.
  - Conversão de impostos:
    - pessoal fixo pago → despesa paga `impostos-taxas`, mesma data e valor;
    - pessoal pendente → pendente;
    - percentual → não convertido;
    - imposto de perfil empresarial → intocado;
    - rodar `_migrar_impostos_legados('personal')` de novo → 0 e sem duplicatas;
    - imposto recorrente pessoal → despesa recorrente com a mesma `proxima_data`, e `processar_recorrencias` (ou o
      gerador da fase 1) não insere mais linhas em `impostos` para ele, mas gera a despesa pendente;
    - `authenticated` não executa a função.
  - Prove por mutação pelo menos dois casos.
- [ ] **Passo 2:** rodar → FALHA.
- [ ] **Passo 3:** escrever a migração, idempotente e com `-- REVERSÃO:` (inclusive a definição anterior do gerador).
- [ ] **Passo 4:** banco do zero mais reaplicação → só as 3 falhas antigas, todos os testes passam.
- [ ] **Passo 5: commit** `feat(banco): categorias por perfil e contas e compromissos do pessoal como despesas`

---

### Task 5: Camada de dados — orçamentos, objetivos, categorias por perfil

**Arquivos:**
- Criar: `src/features/orcamento/useOrcamentos.ts`, `src/features/metas/useObjetivos.ts`
- Modificar: `src/shared/lib/tabelasNovas.ts`, `src/shared/lib/rpcNovas.ts`, `src/features/financeiro/modelo.ts`,
  `src/features/categorias/useCategoriasPersonalizadas.tsx`, `src/features/contas/useContas.ts` (`useAposMutacao`)
- Testar: `src/features/financeiro/modelo.test.ts` ou um `*.test.ts` novo para os mapeadores de linha

**Interfaces:**
- Consome: `tabelaNova`, `rpcNova`, `paraErro`, `useAposMutacao`, `useDashboard`/perfil atual (como em
  `useContas.ts`); migrações das Tarefas 3 e 4.
- Produz:
  ```ts
  // modelo.ts — Lancamento (camelCase) → entrada das regras de orçamento e relatórios
  export function paraRegraCategorizada(l: Lancamento): LancamentoCategorizado;
  // tabelasNovas.ts
  export interface Orcamento { id: string; dashboard_id: string; categoria: string; categoria_personalizada: string; valor_mensal: number }
  export interface AporteObjetivo { id: string; meta_id: string; valor: number; data: string; transferencia_id: string | null }
  export type NomeTabelaNova = ... | 'orcamentos' | 'metas_aportes';
  // rpcNovas.ts
  registrar_aporte: { args: { p_meta_id: string; p_valor: number; p_data: string; p_conta_origem_id?: string | null }; retorno: string };
  // useOrcamentos.ts — chave ['orcamentos', dashboardId]
  export function deLinhaOrcamento(l: Record<string, unknown>): Orcamento;
  export function useOrcamentos(): UseQueryResult<Orcamento[]>;
  export function useSalvarOrcamentos(): UseMutationResult<void, Error, Omit<Orcamento, 'id' | 'dashboard_id'>[]>;
  export function useExcluirOrcamento(): UseMutationResult<void, Error, string>;
  // useObjetivos.ts — chaves ['objetivos', dashboardId] e ['aportes', dashboardId]
  export interface Objetivo { id: string; titulo: string; valor_meta: number; valor_atual: number; prazo: string; conta_id: string | null; created_at: string }
  export function deLinhaObjetivo(l: Record<string, unknown>): Objetivo;
  export function deLinhaAporte(l: Record<string, unknown>): AporteObjetivo;
  export function useObjetivos(): UseQueryResult<Objetivo[]>;
  export function useAportes(): UseQueryResult<AporteObjetivo[]>;   // todos os aportes do perfil numa leitura
  export function useSalvarObjetivo(): UseMutationResult<void, Error, Omit<Objetivo, 'id' | 'valor_atual' | 'created_at'> & { id?: string }>;
  export function useExcluirObjetivo(): UseMutationResult<void, Error, string>;
  export function useRegistrarAporte(): UseMutationResult<void, Error, { metaId: string; valor: number; data: string; contaOrigemId?: string | null }>;
  export function useExcluirAporte(): UseMutationResult<void, Error, string>;
  ```

**Regras:**
- **Erros:** os hooks seguem o padrão de `useContas.ts` (`paraErro`, `useAposMutacao`).
- **Salvar objetivo:** grava `categoria: 'Financeira'` quando não há outra, porque a coluna é obrigatória e não aparece
  na tela nova.
- **`useAposMutacao`:**
  - também invalida `orcamentos`, `objetivos` e `aportes`;
  - uma falha de `carregarDados()` depois de uma gravação bem-sucedida é registrada (`console.warn`) e não vira erro
    da mutação (achado adiado da fase 1).
- **`useCategoriasPersonalizadas`:** mantém a API atual, lista só as do perfil atual (`dashboard_id`) e grava com
  `dashboard_id`. Tabela ou coluna ausente → lista vazia, sem quebrar a tela.

- [ ] **Passo 1: escrever o teste que falha** para os mapeadores (`deLinhaOrcamento`, `deLinhaObjetivo`,
  `deLinhaAporte`, `paraRegraCategorizada`): números chegam como string do PostgREST, `categoria_personalizada` nula
  vira `''` no orçamento e `null` no lançamento, e `conta_id` ausente vira `null`.
- [ ] **Passo 2:** rodar → FALHA.
- [ ] **Passo 3:** implementar os helpers, os hooks e o ajuste em `useAposMutacao` e `useCategoriasPersonalizadas`.
- [ ] **Passo 4:** `npm run typecheck && npm test` → PASSA.
- [ ] **Passo 5: commit** `feat(dados): hooks de orçamentos e objetivos e categorias do perfil atual`

---

### Task 6: Tela Orçamento

**Arquivos:**
- Criar: `src/features/orcamento/OrcamentoPage.tsx`, `src/features/orcamento/OrcamentoDialog.tsx`,
  `src/features/orcamento/SugestaoDialog.tsx`
- Modificar: `src/App.tsx` (rota `/orcamento`), `src/app/rotas.ts` (+ `rotas.test.ts`),
  `src/app/navegacao/iconesDoMenu.ts`, `scripts/ui/fixtures.mjs`

**Interfaces:**
- Consome: `useOrcamentos`/`useSalvarOrcamentos`/`useExcluirOrcamento` (Tarefa 5); `resumoDoOrcamento`,
  `sugestaoPelaMedia`, `gastosDoMesAnterior`, `chaveDaCategoria` (Tarefa 1); `useResumoFinanceiro().lancamentos`
  (cache de todo o período); `categoriasDo`, `nomeDaCategoria` (`src/shared/lib/categorias.ts`);
  `useCategoriasPersonalizadas`.
- Produz:
  - Item `{ id: 'orcamento', label: 'Orçamento' }` em `MENU_ITEMS`, `SECTION_TO_ROUTE.orcamento = '/orcamento'`.
  - Menu pessoal com `orcamento` depois de `contas`.
  - Barra inferior pessoal `['painel', 'lancamentos', 'orcamento']`, como na §12. A empresarial não muda.

**Comportamento:**
- **Seletor de mês** (← mês →, padrão o atual).
  - Cartão de resumo: orçado, gasto, barra com o percentual em texto, "Faltam R$ X" ou "Passou R$ X".
  - Lista das categorias com orçamento em ordem de percentual, com barra (cor por nível, sempre com texto
    "83% · faltam R$ 100,00") e ações Editar e Remover.
  - Grupo "Sem orçamento", com o gasto do mês e o botão "Definir limite".
  - Em mês passado, aviso discreto: "Limites atuais comparados com os gastos de <mês>".
- **"Definir orçamento":**
  - diálogo com a categoria (despesas do catálogo do perfil e personalizadas, sem as que já têm orçamento) e o valor
    mensal;
  - a edição troca só o valor.
- **"Sugerir pela média de 3 meses"** e **"Usar gastos do mês passado":**
  - diálogo com a lista proposta, uma caixa por categoria (as que já têm orçamento vêm desmarcadas) e valor editável;
  - "Aplicar" grava em lote. Lista vazia: "Sem gastos suficientes para sugerir".
- **Estado vazio:** explicação curta mais os dois botões de sugestão e "Definir orçamento".
- **Celular:** a lista vira cartões em coluna, sem rolagem horizontal.

- [ ] **Passo 1:** atualizar `rotas.test.ts`: `orcamento` no menu pessoal e na barra pessoal, fora da empresarial e
  bloqueado sem assinatura. Rodar → FALHA.
- [ ] **Passo 2:** implementar rota, menu, ícone, tela e diálogos.
- [ ] **Passo 3:** fixtures com 3 orçamentos (um ok, um em atenção, um estourado) e gastos de 3 meses.
  - Capturas pessoais de `/orcamento`; uma com `CAPTURAS_CLIQUE="Sugerir pela média"`.
  - Conferir identidade, contraste, foco e celular.
- [ ] **Passo 4:** `npm run typecheck && npm run lint && npm test && npm run build` → verde.
- [ ] **Passo 5: commit** `feat(orcamento): tela de orçamento mensal por categoria com sugestões`

---

### Task 7: Tela Objetivos com aportes

**Arquivos:**
- Criar: `src/features/metas/ObjetivosPage.tsx`, `src/features/metas/ObjetivoDialog.tsx`,
  `src/features/metas/AporteDialog.tsx`
- Modificar: `src/features/metas/MetasPage.tsx` (passa a renderizar `ObjetivosPage`), `scripts/ui/fixtures.mjs`
- Remover: `src/features/metas/Metas.tsx` (sem outros importadores: confirmar com `grep`)

**Interfaces:**
- Consome: hooks de `useObjetivos.ts` (Tarefa 5); `situacaoDoObjetivo`, `progressoDoObjetivo`, `sugestaoMensal`
  (Tarefa 2); `useContas` e `contasDePagamento` (`src/features/contas/tipos.ts`) para as contas que não são cartão.
- Produz: rota `/metas` igual, com rótulo "Objetivos" no pessoal (`labelPessoal`) e "Metas" no empresarial.

**Comportamento:**
- **Cartões dos objetivos:**
  - ordem: em andamento por prazo, depois atrasados, depois concluídos;
  - conteúdo: título, barra com o percentual em texto, "R$ guardado de R$ alvo", prazo e selo de situação com texto
    ("Em andamento", "Concluído", "Atrasado");
  - sugestão "Guarde R$ X por mês até <mês/ano>" quando houver;
  - ações: "Guardar", "Resgatar", Editar, Excluir e "Histórico" (os aportes com data, valor, "via transferência" e
    Excluir).
- **Novo/editar objetivo:** título, valor-alvo, prazo e "Conta de destino (opcional)", só contas que não são cartão.
- **Diálogo de aporte:**
  - campos: valor, data (padrão hoje) e "Tirar de" (só quando o objetivo tem conta de destino; padrão: conta
    principal);
  - o resgate mostra o máximo resgatável;
  - erros do banco aparecem como `error.message`.
- **Excluir objetivo:** confirmação dizendo que as transferências entre contas continuam registradas.
- **Estado vazio:** "Crie seu primeiro objetivo" e o botão.
- **Modo empresarial:** a mesma tela, com o texto "Metas".

- [ ] **Passo 1:** fixtures com 3 objetivos (em andamento com conta, atrasado, concluído) e aportes.
- [ ] **Passo 2:** implementar as telas e remover `Metas.tsx`. Os seletores do tour que apontavam para a tela antiga
  são reapontados ou retirados (R6).
- [ ] **Passo 3:** capturas pessoais e empresariais de `/metas`, uma com `CAPTURAS_CLIQUE="Guardar"`. Conferir
  identidade, contraste e celular.
- [ ] **Passo 4:** front verde.
- [ ] **Passo 5: commit** `feat(objetivos): objetivos com aportes, resgate e sugestão mensal`

---

### Task 8: Relatórios do modo pessoal

**Arquivos:**
- Criar: `src/features/relatorios/RelatoriosPessoais.tsx`, `src/features/relatorios/exportarRelatorio.ts`
- Modificar: `src/features/relatorios/RelatoriosPage.tsx` (pessoal → `RelatoriosPessoais`; empresarial continua com
  `Relatorios` até a fase 3), `scripts/ui/fixtures.mjs`

**Interfaces:**
- Consome: `gastosPorCategoria`, `evolucaoMensal` (Tarefa 2); `orcadoRealizado`, `resumoDoOrcamento` (Tarefa 1);
  `useResumoFinanceiro().lancamentos`; `useOrcamentos`; `nomeDaCategoria`; `downloadXlsx`
  (`src/shared/lib/spreadsheetIO.ts`); jsPDF por `import()` dinâmico.
- Produz:
  `montarAbas(dados: DadosRelatorio): SheetSpec[]` (pura),
  `exportarRelatorioPdf(dados: DadosRelatorio): Promise<void>`,
  `exportarRelatorioPlanilha(dados: DadosRelatorio): Promise<void>`, com
  `DadosRelatorio = { perfil: string; mes: string; gastos: GastoCategoria[]; evolucao: MesEvolucao[];
  orcado: ResumoOrcamento }`.

**Comportamento:**
- **Topo:** seletor de mês e escolha "6 meses / 12 meses" para a evolução.
- **"Gastos por categoria"** (só pagos):
  - lista com barra, valor e percentual, mais um gráfico de barras horizontais (recharts) com os mesmos dados;
  - total do mês;
  - categoria personalizada com o nome dela.
- **"Entradas × gastos":** barras por mês (entradas e gastos) e linha "Sobrou"; tabela acessível com os mesmos
  números abaixo do gráfico, recolhível no celular.
- **"Orçado × realizado"** do mês escolhido, por categoria com orçamento, com o mesmo nível de cor da tela Orçamento.
  Sem orçamento: link para `/orcamento`.
- **"Exportar PDF"** e **"Exportar planilha":**
  - a planilha tem abas "Gastos por categoria", "Entradas x gastos" e "Orçado x realizado";
  - o PDF traz título, perfil, mês e as três tabelas;
  - os dois são carregados só no clique.

- [ ] **Passo 1:** teste Vitest de `montarAbas`: 3 abas com os nomes acima, uma linha por categoria e por mês, e os
  valores em número (não em texto). Rodar → FALHA.
- [ ] **Passo 2:** implementar a tela e a exportação.
- [ ] **Passo 3:** capturas pessoais de `/relatorios`; a empresarial continua igual à antiga. Conferir que jsPDF e
  exceljs não entram no chunk principal (saída do build).
- [ ] **Passo 4:** front verde.
- [ ] **Passo 5: commit** `feat(relatorios): relatórios do modo pessoal com exportação em PDF e planilha`

---

### Task 9: Categorias em Configurações, menus finais do pessoal e redirecionamentos

**Arquivos:**
- Modificar:
  - `src/features/configuracoes/Configuracoes.tsx` (nova seção "Categorias" com `id="categorias"`);
  - `src/features/categorias/Categorias.tsx` (vira seção embutível `CategoriasSecao`, escopo do perfil atual);
  - `src/features/categorias/CategoriasPage.tsx` (redireciona para `/configuracoes#categorias`);
  - `src/features/impostos/ImpostosPage.tsx` (perfil pessoal → `/lancamentos?categoria=impostos-taxas&periodo=todos`);
  - `src/app/rotas.ts`, `src/app/rotas.test.ts`;
  - `src/features/onboarding/tour/tourSteps.ts`.

**Interfaces:**
- Consome: `useCategoriasPersonalizadas` (Tarefa 5); `useUserContext().currentDashboardType`.
- Produz:
  - `MENU_POR_MODO.personal = ['painel', 'lancamentos', 'contas', 'orcamento', 'metas', 'relatorios', 'agentes-ia']`
    (exatamente a §7);
  - `MENU_POR_MODO.business` sem `categorias` (o resto fica até a fase 3).

**Comportamento:**
- **Seção "Categorias":**
  - mostra o nome do perfil atual ("Categorias do perfil <nome>");
  - criar, editar, remover e uso no mês continuam como hoje;
  - ao abrir `/configuracoes#categorias`, a página rola até a seção e põe o foco no título.
- **Rotas antigas:** `/categorias` redireciona nos dois modos. `/impostos` redireciona só no pessoal: o empresarial
  continua com a tela antiga.
- **Tour:** passos que apontam para itens que saíram do menu pessoal (`categorias`, `impostos`) são retirados ou
  reapontados. A reescrita completa fica para a fase 4.

- [ ] **Passo 1:** `rotas.test.ts`:
  - o menu pessoal igual à lista acima;
  - `categorias` fora dos dois menus;
  - `impostos` fora do pessoal e dentro do empresarial.

  Rodar → FALHA.
- [ ] **Passo 2:** implementar.
- [ ] **Passo 3:** capturas pessoais e empresariais de `/configuracoes`; abrir `/categorias` e `/impostos` (pessoal)
  e conferir o destino. Conferir o tour sem passo órfão (`grep` dos `data-tutorial` usados contra os presentes).
- [ ] **Passo 4:** front verde.
- [ ] **Passo 5: commit** `feat(navegacao): menu final do modo pessoal e categorias em configurações`

---

### Task 10: Início do modo pessoal, alertas de orçamento e sino

**Arquivos:**
- Criar: `src/features/inicio/BlocoOrcamento.tsx`, `src/features/inicio/BlocoObjetivos.tsx`,
  `src/app/navegacao/SinoDeAlertas.tsx`, `src/features/inicio/useAlertas.ts`
- Modificar: `src/features/inicio/InicioPage.tsx`, `src/app/navegacao/MobileSidebar.tsx`,
  `src/app/AuthenticatedLayout.tsx`, `src/features/lancamentos/filtro.ts` (+ `filtro.test.ts`),
  `supabase/functions/_shared/alertas.ts` (rota do alerta "vencendo"), `scripts/ui/fixtures.mjs`

**Interfaces:**
- Consome: `useResumoFinanceiro`, `alertasBasicos`, `alertasDeOrcamento`, `resumoDoOrcamento`, `useOrcamentos`,
  `useObjetivos`, `situacaoDoObjetivo`, `progressoDoObjetivo`.
- Produz:
  ```ts
  export function useAlertas(): { alertas: Alerta[]; carregando: boolean };  // básicos + orçamento, mesma ordem no Início e no sino
  // filtro.ts
  situacao?: 'paga' | 'pendente' | 'vencida' | 'proximos_3_dias';           // pendente com data entre hoje e hoje+3
  ```

**Comportamento:**
- **Início no modo pessoal:**
  - lançamento rápido;
  - 3 números: Saldo em contas, Faturas abertas, Sobrou no mês;
  - "Orçamento de <mês>": barra geral com percentual, a pior categoria com o aviso quando ≥ 80%, link "Ver orçamento",
    e estado vazio "Defina limites para seus gastos";
  - Próximas contas (7 dias), Cartões;
  - "Objetivos": até 2 em andamento, por prazo, com barra; estado vazio "Crie um objetivo";
  - Alertas.
- **Início empresarial:** igual ao da fase 1, mais os alertas de orçamento se houver orçamentos.
- **Alerta "vencem em até 3 dias":** passa a abrir `/lancamentos?situacao=proximos_3_dias&periodo=todos`, e a lista
  bate com a contagem (achado adiado da fase 1). Lançamentos ganha a opção "Vencem em 3 dias" no filtro de situação.
- **Sino:**
  - posição: barra superior do celular, ao lado do tema, e canto superior direito do conteúdo no desktop, sem criar
    uma barra nova;
  - contador com texto acessível ("3 alertas") e painel com os mesmos alertas do Início e link para a rota de cada um;
  - sem alertas: "Tudo em dia";
  - `aria-live` educado quando a contagem muda;
  - não cobre o "+ Lançar" nem o botão de suporte.

- [ ] **Passo 1:** testes:
  - `filtro.test.ts`: `proximos_3_dias` na ida e volta da URL; inclui hoje e hoje+3; exclui pagos e hoje+4; a
    contagem bate com `alertasBasicos`;
  - `alertas.test.ts`: rota nova do alerta "vencendo".

  Rodar → FALHAM.
- [ ] **Passo 2:** implementar.
- [ ] **Passo 3:** capturas pessoais e empresariais de `/dashboard`, mais uma com `CAPTURAS_CLIQUE="alertas"`
  (painel do sino aberto). Conferir identidade, celular (nenhum valor quebrado entre sinal e número) e contraste.
- [ ] **Passo 4:** front verde.
- [ ] **Passo 5: commit** `feat(inicio): início do modo pessoal com orçamento, objetivos e sino de alertas`

---

### Task 11: Onboarding em 3 passos

**Arquivos:**
- Criar: `supabase/migrations/20261222120200_onboarding_tres_passos.sql`, `scripts/db/testes/67_onboarding.sql`,
  `src/features/onboarding/PassoPerfil.tsx`, `src/features/onboarding/PassoDinheiro.tsx`,
  `src/features/onboarding/PassoObjetivo.tsx`
- Modificar: `src/features/onboarding/OnboardingFlow.tsx`, `src/features/onboarding/useOnboarding.tsx`,
  `src/features/onboarding/tipos.ts`, `src/shared/lib/rpcNovas.ts` (tipo do corpo de `concluir_onboarding`)
- Remover:
  - os passos antigos que ficarem sem uso: `FinancialDataStep`, `ExpenseSheetStep`, `FinancialGoalStep` e os passos
    internos de `OnboardingFlow`;
  - antes, confirmar com `grep` que não têm outros importadores.

**Interfaces:**
- Consome: `concluir_onboarding(p_dados jsonb)` (`20260927120300`), conta principal criada pelo gatilho da fase 1,
  `useAssinatura()` e o catálogo de planos (`max_perfis_pessoais`, `max_empresas`), validação de telefone atual
  (`src/shared/lib/phoneValidation.ts`).
- Produz:
  - `concluir_onboarding(p_dados jsonb)` redefinida (mesma assinatura, `CREATE OR REPLACE`). Continua aceitando todas
    as chaves antigas e acrescenta:
    - `saldo_conta` (já existia): agora também grava `saldo_inicial` = `saldo_conta` + `saldo_carteira` e
      `data_saldo_inicial` = hoje na conta principal do perfil padrão;
    - `cartao` (`{ nome, limite, dia_fechamento, dia_vencimento }`, opcional): cria uma conta `cartao_credito` no
      perfil, com `conta_pagamento_id` = principal;
    - validação: dias inteiros de 1 a 31, limite de 0 a 99.999.999 e nome de 1 a 60 caracteres, senão `22023` com
      mensagem em português.
  - Continua idempotente (a segunda chamada devolve `ja_concluido` sem gravar nada) e SECURITY DEFINER, porque é a
    única escrita permitida antes do pagamento.
  - `tiposPermitidos(plano: Plano | null): ('personal' | 'business')[]` em `src/features/onboarding/tipos.ts` (pura):
    sem plano → os dois; plano sem empresa (`max_empresas` 0) → só `personal`; plano com empresa → os dois.

**Comportamento (§15.11):**
- **Passo 1, "Seu perfil":**
  - tipo do perfil (Pessoal/Empresa) e nome (preferido ou da empresa);
  - WhatsApp opcional, com a validação de duplicado atual;
  - aceite dos termos;
  - com assinatura ativa, só os tipos que o plano permite (plano sem empresa → só Pessoal); sem assinatura, os dois.
- **Passo 2, "Seu dinheiro hoje":** saldo da conta principal e "Tenho cartão de crédito" opcional (nome, limite,
  fechamento, vencimento). A empresa terá o perfil fiscal aqui na fase 3.
- **Passo 3, "Seu primeiro objetivo":**
  - opcional, só no pessoal: título, valor e prazo (3 meses, 6 meses, 1 ano, 2 anos, 5 anos);
  - na empresa, o fluxo termina no passo 2.
- **Comum aos passos:** rascunho salvo como hoje; progresso "Etapa N de 3"; foco no título de cada passo; botões
  Voltar e Continuar com 44 px.

- [ ] **Passo 1: escrever `67_onboarding.sql`** (como `authenticated` com claims):
  - saldo 1500 → principal com `saldo_inicial` 1500 e `data_saldo_inicial` hoje;
  - saldo mais carteira somam;
  - cartão válido → conta `cartao_credito` com pagamento pela principal;
  - dia 0 ou 32 → erro e nada gravado;
  - segunda chamada → `ja_concluido` sem segundo cartão;
  - chamada com o corpo antigo (`gastos_iniciais`, `meta_financeira`) continua funcionando.

  Prova por mutação em dois casos. Rodar → FALHA.
- [ ] **Passo 2:** escrever a migração (idempotente, com `-- REVERSÃO:` para a definição de `20260927120300`) e
  rodar o banco do zero mais a reaplicação → verde.
- [ ] **Passo 3:** implementar o fluxo novo e remover os passos sem uso. Testes Vitest de `dadosParaRpc` (corpo
  enviado: saldo, cartão só quando marcado, objetivo só no pessoal) e de `tiposPermitidos` (sem plano, Pessoal Plus,
  Empresa).
- [ ] **Passo 4:** capturas dos 3 passos (o script de capturas aceita a rota do onboarding com a fixture sem
  `onboarding_data`; se não aceitar, ajuste a fixture). Depois front verde.
- [ ] **Passo 5: commits**
  `feat(banco): onboarding grava o saldo da conta principal e o cartão opcional` e
  `feat(onboarding): onboarding em 3 passos`

---

### Task 12: Verificação da fase, revisão e push

**Arquivos:**
- Modificar: `docs/superpowers/specs/2026-12-17-reestruturacao-produto-design.md` só se a implementação revelar um
  ponto que o spec não cobre (registrar como nota, sem mudar decisão aprovada)

- [ ] **Passo 1:** rodar tudo do zero:
  - `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`;
  - `scripts/deno/checar-functions.sh`;
  - os comandos de banco com o banco recriado e a reaplicação das 3 migrações novas.

  Esperado: tudo verde; só as 3 falhas antigas; `git status` sem arquivos fora do escopo.
- [ ] **Passo 2:** conferir os 5 itens do Foco de revisão contra os testes que os cobrem (citar arquivo e caso na
  descrição do PR).
- [ ] **Passo 3:** capturas finais.
  - Rotas: `/dashboard`, `/lancamentos`, `/contas`, `/orcamento`, `/metas`, `/relatorios` e `/configuracoes`, nos
    dois perfis.
  - Conferência visual: identidade mantida, contraste, foco, celular e menu com os 7 itens no pessoal.
- [ ] **Passo 4:**
  - `git push -u origin claude/modest-maxwell-dra02s`;
  - atualizar a descrição do PR Iuriznx-dus-codiguin/financy-biz-manager#3 com o resumo da fase 2, as evidências e o
    que fica para as fases 3–4;
  - acompanhar o CI até ficar verde.
