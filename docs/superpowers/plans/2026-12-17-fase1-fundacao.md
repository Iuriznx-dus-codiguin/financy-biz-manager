# Fase 1 — Fundação: plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans
> para implementar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhamento.

**Objetivo:** criar a base da reestruturação: regra financeira única, contas e cartões, transferências, lançamentos
unificados com "marcar como pago", lançamento rápido, importação OFX/CSV, base de Open Finance, catálogo de planos
novo (com trimestral) e um Início comum. O app continua funcionando ao fim de cada commit, e o WhatsApp/n8n não muda.

**Arquitetura:** evolui as tabelas atuais (`receitas`, `despesas`) com colunas opcionais preenchidas por gatilho e
cria tabelas novas (`contas_financeiras`, `transferencias`, `conexoes_bancarias`, `transacoes_externas`). As regras
puras ficam em `supabase/functions/_shared/*.ts` (Vitest) e são reexportadas em `src/shared/lib`. As telas novas
usam React Query por domínio e convivem com o `AppContext` até as fases 2 e 3 substituírem as telas antigas.

**Stack:** React 18, TypeScript, Vite, Tailwind/shadcn, React Query; Supabase (Postgres/RLS, Edge Functions em Deno);
Vitest 3.2.4 via `npx`; Postgres 16 local com shim (`scripts/db`); Playwright pré-instalado para capturas.

**Spec:** `docs/superpowers/specs/2026-12-17-reestruturacao-produto-design.md` (§5, §6, §9, §10, §11, §12 e §14).
As fases 2 a 4 terão planos próprios, escritos quando cada uma começar.

**Fora desta fase** (ficam para os planos seguintes): `orcamentos`, `metas_aportes` e `metas.conta_id` (fase 2);
`contatos` com `contato_id` e o acha-ou-cria do gatilho, `perfil_fiscal`, `parametros_fiscais`,
`categorias_personalizadas.grupo_dre` e escopo por perfil, `vinculo_id`, `equipe_membro_id`, `registrar_retirada`,
`salvar_membro_folha` e a migração de `impostos` → despesas (fase 3); D-02, D-11, D-12, D-13, D-17, D-18, assistente,
suporte, tour, `docs/OPEN-FINANCE.md`, guia de deploy e prompt do Lovable (fase 4).

## Restrições globais

- Não alterar: `.env`, o `project_id` de `supabase/config.toml`, `src/integrations/supabase/client.ts` e `types.ts`,
  o `lovable-tagger` e o bloco `server` de `vite.config.ts`, os lockfiles. O front não depende de variável de ambiente
  nova. `npm install` só com `--no-save`.
- Migração nunca é editada depois de criada: crie uma nova, idempotente, sem apagar dado, com `-- REVERSÃO:` comentada
  no cabeçalho. Nenhuma tabela ou coluna atual é renomeada ou apagada.
- n8n: tabelas, colunas e slugs atuais continuam aceitos; um insert sem as colunas novas funciona e recebe os valores
  por gatilho. Nenhum payload enviado ao n8n muda.
- Identidade visual: verde da marca (`--primary` 142°), DM Sans no texto e Space Grotesk nos títulos, logos atuais,
  claro/escuro, componentes shadcn de `src/components/ui`, barra lateral no desktop e menu lateral no celular.
- Números: BRL; cor só para o sinal (verde entrada, vermelho saída) e sempre com texto ou ícone junto.
- WCAG 2.1 AA: contraste 4,5:1, foco visível, todo campo com rótulo, navegação por teclado, toque de 44 px no celular,
  `aria-live` nos avisos, respeito a `prefers-reduced-motion`.
- Dinheiro em centavos inteiros no cálculo (`_shared/dinheiro.ts`). Datas `AAAA-MM-DD` sem fuso; "hoje" é o de
  `America/Sao_Paulo` (`_shared/datas.ts`). Competência é sempre o dia 1 do mês (`AAAA-MM-01`).
- Tabelas e RPCs que ainda não estão em `types.ts` são acessadas só pelos helpers tipados
  `src/shared/lib/rpcNovas.ts` e `src/shared/lib/tabelasNovas.ts`.
- Erros para o usuário passam por `mensagemDeErro`/`erroDaFunction` (`src/shared/lib/erros.ts`).
- Textos em português do Brasil. Nenhum texto de oferta diz "ilimitado" onde há limite.
- Commits atômicos em português (Conventional Commits), adicionados por caminho, terminando com:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` e
  `Claude-Session: https://claude.ai/code/session_01TmiYnyCk71EGfhzAoJj6dJ`.

**Comandos de verificação** (usados nos passos):
- Vitest de um arquivo: `npx --yes vitest@3.2.4 run <arquivo>` (o fuso já vem do `vitest.config.mjs`).
- Banco: suba o Postgres se preciso
  (`su pgrunner -c "/usr/lib/postgresql/16/bin/pg_ctl -D ~/data -o '-p 54399 -k /tmp' -l ~/pg.log start"`), depois
  `dropdb -h /tmp -p 54399 -U postgres --if-exists financy_local && PGHOST=/tmp PGPORT=54399 scripts/db/apply-migrations.sh financy_local && PGHOST=/tmp PGPORT=54399 scripts/db/testes/rodar.sh financy_local`.
  Esperado: só as 3 falhas antigas conhecidas na aplicação (20250827211918, 20250918173518, 20250920201928) e
  "todos os testes SQL passaram".
- Functions: `scripts/deno/checar-functions.sh` → sem erros.
- Front: `npm run typecheck && npm run lint && npm test && npm run build` → 0 erros de lint (avisos já existentes
  podem ficar).

## Foco de revisão

1. **Insert "estilo n8n"** (papel `service_role`, sem as colunas novas, categoria fora do catálogo): grava, cai na
   conta principal do perfil, ganha competência e `data_pagamento` (se paga) e `origem = 'whatsapp'`; na lista aparece
   "via WhatsApp" e "Não classificado". Testado na Tarefa 5 (SQL) e na Tarefa 1 (grupo DRE).
2. **Datas-limite do cartão**: compra no dia do fechamento, fechamento 31 em fevereiro, vencimento menor ou igual ao
   fechamento, parcelas a partir dos dias 29 a 31. Nenhuma fatura é pulada ou repetida, e os centavos somam o total.
   Testado na Tarefa 3, com o mesmo exemplo também na Tarefa 6 (SQL).
3. **Conta principal**: perfil antigo sem conta ganha uma (backfill); a principal não pode ser apagada nem perder a
   marcação enquanto o perfil existe; apagar o perfil leva as contas. Testado na Tarefa 5.
4. **Pendente → paga** com outra data e outra conta, e paga → pendente: `data`, `data_pagamento`, conta e competência
   ficam coerentes, e saldo e resultado mudam no mês certo. Testado nas Tarefas 2 e 6.
5. **Mesmo extrato importado duas vezes** (e OFX em windows-1252, datas com fuso `[-3:BRT]`, valor com vírgula):
   nenhum duplicado, e datas e valores corretos. Testado nas Tarefas 7 e 12.

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `supabase/functions/_shared/categorias.ts` (+ `.test.ts`) | Catálogo de categorias por perfil, com grupo DRE |
| `supabase/functions/_shared/financeiro.ts` (+ `.test.ts`) | Regra única: resultado, saldos, a pagar/receber |
| `supabase/functions/_shared/cartao.ts` (+ `.test.ts`) | Fatura de referência, parcelas, resumo do cartão |
| `supabase/functions/_shared/alertas.ts` (+ `.test.ts`) | Alertas por regra (fase 1: vencimentos e fatura) |
| `supabase/functions/_shared/rascunho.ts` (+ `.test.ts`) | Normaliza o rascunho do lançamento rápido |
| `supabase/functions/_shared/ofx.ts` (+ `.test.ts`) | Leitura de OFX, ids de CSV, sugestão de categoria, duplicados |
| `supabase/functions/_shared/planos.ts`, `cakto.ts`, `assinatura.ts` (+ testes) | Catálogo novo, trimestral, limites por tipo |
| `supabase/functions/interpretar-lancamento/index.ts` | Function do lançamento rápido |
| `supabase/migrations/20261217120100_contas_e_lancamentos.sql` | Contas, transferências, colunas novas, gatilhos, RLS |
| `supabase/migrations/20261217120200_rpcs_limites_recorrencia_cron.sql` | RPCs de cartão/pagamento, limite por tipo, recorrência, cron |
| `supabase/migrations/20261217120300_importacao_open_finance.sql` | Conexões, transações externas, `confirmar_importacao` |
| `scripts/db/testes/60_contas.sql`, `61_contas.privilegiado.sql`, `62_rpcs_cartao.sql`, `63_limites_recorrencia.privilegiado.sql`, `64_importacao.sql` | Testes SQL das migrações |
| `src/shared/lib/{categorias,financeiro,cartao,alertas,rascunho,ofx}.ts` | Reexportações para o front |
| `src/shared/lib/tabelasNovas.ts` | Acesso tipado às tabelas fora de `types.ts` |
| `src/features/financeiro/modelo.ts` (+ `.test.ts`) | Tipo `Lancamento` unificado e mapeadores de linha |
| `src/features/contas/*` | Hooks e tela Contas e cartões, importação de extrato |
| `src/features/lancamentos/*` | Hooks, tela unificada, formulário, lançamento rápido |
| `src/features/inicio/*` | Início comum |
| `src/app/rotas.ts`, `src/App.tsx`, `src/app/navegacao/*` | Menus por modo, rotas novas, redirecionamentos, barra inferior |
| `scripts/ui/capturas.mjs` | Capturas Playwright com o Supabase simulado |

---

### Tarefa 1: Catálogo de categorias com grupo DRE

**Arquivos:**
- Criar: `supabase/functions/_shared/categorias.ts`, `supabase/functions/_shared/categorias.test.ts`, `src/shared/lib/categorias.ts`
- Modificar: `src/features/categorias/categories.ts` (passa a derivar do catálogo, mantendo a API exportada)

**Interfaces:**
- Produz:
  ```ts
  export type TipoPerfil = 'personal' | 'business';
  export type TipoLancamento = 'receita' | 'despesa';
  export type GrupoDre = 'receita_bruta' | 'impostos_vendas' | 'custos_variaveis' | 'pessoal' | 'pro_labore'
    | 'ocupacao' | 'administrativas' | 'marketing' | 'financeiro' | 'irpj_csll' | 'abaixo_da_linha' | 'nao_classificado';
  export interface CategoriaCatalogo { slug: string; nome: string; tipo: TipoLancamento; perfil: TipoPerfil;
    grupoDre: GrupoDre | null /* null no pessoal */; icone: string }
  export interface CategoriaPersonalizada { nome: string; tipo: TipoLancamento; grupo_dre?: GrupoDre | null }
  export const CATEGORIAS: readonly CategoriaCatalogo[];
  export function categoriasDo(perfil: TipoPerfil, tipo: TipoLancamento): CategoriaCatalogo[];
  export function categoriaDoCatalogo(perfil: TipoPerfil, tipo: TipoLancamento, slug: string): CategoriaCatalogo | null;
  export function grupoDreDe(tipo: TipoLancamento, slug: string, personalizada?: string | null,
    personalizadas?: CategoriaPersonalizada[]): GrupoDre;
  export function nomeDaCategoria(perfil: TipoPerfil, tipo: TipoLancamento, slug: string, personalizada?: string | null): string;
  export function ehNaoClassificada(perfil: TipoPerfil, tipo: TipoLancamento, slug: string, personalizada?: string | null,
    personalizadas?: CategoriaPersonalizada[]): boolean;
  export const ROTULO_GRUPO_DRE: Record<GrupoDre, string>;
  ```

Os slugs, nomes e grupos são os do spec §8.4 (tabela empresarial e lista pessoal). Ícones são nomes do lucide já
usados em `categories.ts` e `src/shared/ui/iconesCategoria.ts`. Categoria personalizada sem `grupo_dre` cai em
`administrativas` (despesa) ou `receita_bruta` (receita).

- [ ] **Passo 1: escrever o teste que falha** (`categorias.test.ts`)
  - `todos os slugs do spec existem`: para cada linha da tabela do §8.4 e da lista pessoal, `categoriaDoCatalogo` acha
    o slug com o grupo certo (ex.: `('business','despesa','taxas-cartao-plataformas').grupoDre === 'custos_variaveis'`,
    `('business','receita','juros-rendimentos').grupoDre === 'financeiro'`, `('business','despesa','irpj-csll') → 'irpj_csll'`,
    `('business','receita','aportes-socios') → 'abaixo_da_linha'`).
  - `slugs atuais continuam`: `vendas, servicos, juros-rendimentos, outros` (receita PJ), `fornecedores, marketing,
    tecnologia, impostos, salarios, aluguel, outros` (despesa PJ), os 4 + 7 pessoais atuais.
  - `outros`: receita PJ → `receita_bruta`; despesa PJ → `administrativas`.
  - `desconhecida vira não classificada`: `grupoDreDe('despesa','Mercado livre')` → `'nao_classificado'`;
    `ehNaoClassificada('business','despesa','combustivel')` → `true`.
  - `personalizada usa o grupo escolhido`: `grupoDreDe('despesa','outros','Software', [{nome:'Software', tipo:'despesa', grupo_dre:'administrativas'}])`
    → `'administrativas'`; sem `grupo_dre` → `'administrativas'`.
  - `pessoal não tem grupo DRE`: todas as categorias `perfil === 'personal'` têm `grupoDre === null`.
  - `nomeDaCategoria` devolve o nome do catálogo, a personalizada quando houver, ou o próprio texto quando desconhecido.
- [ ] **Passo 2:** `npx --yes vitest@3.2.4 run supabase/functions/_shared/categorias.test.ts` → FALHA (módulo inexistente).
- [ ] **Passo 3:** implementar `categorias.ts`; `src/shared/lib/categorias.ts` só reexporta (`export * from '../../../supabase/functions/_shared/categorias'`, como os outros reexports do diretório).
- [ ] **Passo 4:** reescrever `src/features/categorias/categories.ts` para montar `BUSINESS_*`/`PERSONAL_*` e
  `getPredefinedCategories` a partir de `categoriasDo(...)`, mantendo nomes e tipos exportados (`CategoryOption`).
  As categorias novas passam a aparecer nos formulários atuais.
- [ ] **Passo 5:** rodar o teste da tarefa → PASSA; `npm run typecheck && npm test` → PASSA.
- [ ] **Passo 6: commit** `feat(categorias): catálogo único por perfil com grupo da DRE e categorias novas`

---

### Tarefa 2: Regra financeira única

**Arquivos:**
- Criar: `supabase/functions/_shared/financeiro.ts`, `supabase/functions/_shared/financeiro.test.ts`, `src/shared/lib/financeiro.ts`

**Interfaces:**
- Consome: `paraCentavos`/`deCentavos` (`_shared/dinheiro.ts`); `somarDias` (`_shared/datas.ts`).
- Produz:
  ```ts
  export type TipoConta = 'corrente' | 'poupanca' | 'dinheiro' | 'investimento' | 'cartao_credito';
  export interface LancamentoRegra { tipo: 'receita' | 'despesa'; valor: number; status: 'paga' | 'pendente';
    data: string; data_pagamento?: string | null; competencia?: string | null; conta_id?: string | null }
  export interface ContaRegra { id: string; tipo: TipoConta; saldo_inicial: number; data_saldo_inicial?: string | null;
    principal?: boolean; arquivada?: boolean }
  export interface TransferenciaRegra { conta_origem_id: string; conta_destino_id: string; valor: number; data: string }
  export interface Faixas { vencidos: number; proximos7: number; proximos30: number; depois: number; total: number }
  export function dataEfetiva(l: LancamentoRegra): string;                 // coalesce(data_pagamento, data)
  export function resultadoDoPeriodo(ls: LancamentoRegra[], inicio: string, fim: string):
    { receitas: number; despesas: number; resultado: number };
  export function saldoDaConta(conta: ContaRegra, ls: LancamentoRegra[], ts: TransferenciaRegra[], ate: string,
    contaPrincipalId?: string | null): number;
  export function saldoDisponivel(contas: ContaRegra[], ls: LancamentoRegra[], ts: TransferenciaRegra[], ate: string): number;
  export function aPagarAReceber(ls: LancamentoRegra[], hoje: string): { receber: Faixas; pagar: Faixas };
  ```

Regras (spec §5.2): resultado = receitas pagas − despesas pagas com `data` em `[inicio, fim]`; pendentes e
transferências nunca entram. Saldo da conta = `saldo_inicial` + receitas pagas − despesas pagas + transferências
recebidas − enviadas, com data efetiva ≤ `ate` e ≥ `data_saldo_inicial` (quando houver). Lançamento sem `conta_id`
conta para a conta principal (`contaPrincipalId`, ou a conta com `principal: true` em `saldoDisponivel`). Saldo
disponível soma as contas não arquivadas que não são cartão. Faixas: `vencidos` = `data` < hoje; `proximos7` =
hoje…hoje+7; `proximos30` = hoje…hoje+30 (inclui os 7); `depois` > hoje+30; `total = vencidos + proximos30 + depois`.
Todo cálculo em centavos, e o retorno em reais.

- [ ] **Passo 1: escrever o teste que falha** com um conjunto fixo (hoje = `2026-12-17`):
  - `resultado ignora pendentes e outros meses`: receita paga 1000 (12/12), receita pendente 500 (20/12), despesa paga
    0,10 + 0,20 (10/12), despesa paga 300 (30/11) → dezembro: `{receitas: 1000, despesas: 0.3, resultado: 999.7}` (sem erro de ponto flutuante).
  - `paga em outro mês conta no mês do pagamento`: despesa com `data: '2027-01-03'`, `competencia: '2026-12-01'`, paga
    → fica fora de dezembro e entra em janeiro.
  - `saldo da conta`: inicial 100 em 01/12; receita paga 50 (05/12); despesa paga 30 (06/12); despesa paga 999 (30/11,
    antes do saldo inicial); transferência recebida 20 e enviada 5 → `135`; uma despesa paga com `data` 18/12 fica fora
    de `ate = 2026-12-17`.
  - `sem conta vai para a principal`: lançamento `conta_id: null` soma na principal e não em outra conta.
  - `saldo disponível exclui cartão e arquivadas`.
  - `faixas`: pendentes com vencimento em 10/12 (vencido), 17/12 e 24/12 (próximos 7), 10/01 (próximos 30), 20/02
    (depois); pagos ignorados → `pagar = {vencidos, proximos7, proximos30 (inclui os 7), depois, total}` com os valores
    do conjunto.
- [ ] **Passo 2:** rodar o teste → FALHA.
- [ ] **Passo 3:** implementar `financeiro.ts` e o reexport.
- [ ] **Passo 4:** rodar o teste → PASSA.
- [ ] **Passo 5: commit** `feat(financeiro): regra única de resultado, saldos e contas a pagar/receber`

---

### Tarefa 3: Cartão de crédito — fatura, parcelas e resumo

**Arquivos:**
- Criar: `supabase/functions/_shared/cartao.ts`, `supabase/functions/_shared/cartao.test.ts`, `src/shared/lib/cartao.ts`

**Interfaces:**
- Consome: `somarMeses(data, meses, diaAncora)` e `fimDoMes` (`_shared/datas.ts`); centavos (`_shared/dinheiro.ts`).
- Produz:
  ```ts
  export interface Fatura { referencia: string /* AAAA-MM-01 */; fechamento: string; vencimento: string }
  export function faturaDaCompra(dataCompra: string, diaFechamento: number, diaVencimento: number): Fatura;
  export function faturaDaReferencia(referencia: string, diaFechamento: number, diaVencimento: number): Fatura;
  export interface Parcela { numero: number; total: number; valor: number; data: string; competencia: string; vencimento: string }
  export function planoDeParcelas(compra: { valor: number; data: string; parcelas: number },
    cartao: { dia_fechamento: number; dia_vencimento: number }): Parcela[];
  export interface LancamentoCartao { tipo: 'receita' | 'despesa'; valor: number; data: string;
    competencia?: string | null; parcela_total?: number | null }
  export function referenciaDoLancamento(l: LancamentoCartao, cartao: { dia_fechamento: number; dia_vencimento: number }): string;
  export interface ResumoCartao { atual: Fatura & { valor: number }; fechada: Fatura & { valor: number };
    limiteUsado: number; limiteDisponivel: number | null }
  export function resumoDoCartao(cartao: { dia_fechamento: number; dia_vencimento: number; limite: number | null },
    lancamentos: LancamentoCartao[], pagamentos: { valor: number; data: string }[], hoje: string): ResumoCartao;
  ```

Regras (spec §5.3):
- O dia de fechamento é limitado ao último dia do mês. Compra com dia **menor** que o fechamento do mês da compra cai
  na fatura do mês; no dia do fechamento ou depois, na do mês seguinte. O vencimento é o dia de vencimento do mês da
  fatura se `diaVencimento > diaFechamento`; senão, do mês seguinte (também limitado ao fim do mês).
- Parcela *n*: `data = somarMeses(dataCompra, n − 1, dia da compra)`; referência = referência da compra + (n − 1) meses
  (nunca recalculada pela data da parcela, para não pular fatura); `competencia` = essa referência. Centavos: divisão
  inteira, e o resto vai na primeira parcela. `parcelas` entre 1 e 48 (fora disso, `RangeError`).
- `referenciaDoLancamento`: com `parcela_total` (lançamento criado pela RPC) a referência é a `competencia`; sem ela,
  `faturaDaCompra(data).referencia`. Receitas no cartão são estornos e reduzem a fatura da sua referência.
- `resumoDoCartao`: `devidoAte(ref)` = Σ faturas com referência ≤ ref; `pagos` = Σ pagamentos. A fatura atual é a de
  uma compra feita hoje, e a fechada é a do mês anterior. `fechada.valor = max(0, devidoAte(fechada) − pagos)`;
  `atual.valor = max(0, devidoAte(atual) − pagos) − fechada.valor`;
  `limiteUsado = max(0, Σ todas as faturas − pagos)` (parcelas futuras ocupam o limite);
  `limiteDisponivel = limite − limiteUsado` (ou `null` sem limite).

- [ ] **Passo 1: escrever o teste que falha**
  - `antes do fechamento`: `faturaDaCompra('2026-12-10', 28, 5)` → `{referencia:'2026-12-01', fechamento:'2026-12-28', vencimento:'2027-01-05'}`.
  - `no dia do fechamento vai para a próxima`: `('2026-12-28', 28, 5)` → referência `2027-01-01`, vencimento `2027-02-05`.
  - `vencimento depois do fechamento é no mesmo mês`: `('2026-12-02', 3, 10)` → vencimento `2026-12-10`.
  - `vencimento igual ao fechamento é no mês seguinte`: `('2026-12-01', 10, 10)` → vencimento `2027-01-10`.
  - `fechamento 31 em fevereiro`: `('2027-02-28', 31, 10)` → fechamento de fevereiro é `2027-02-28`, compra no dia do
    fechamento → referência `2027-03-01`.
  - `parcelas não pulam fatura`: `planoDeParcelas({valor:100, data:'2027-01-29', parcelas:3}, {dia_fechamento:30, dia_vencimento:10})`
    → datas `2027-01-29, 2027-02-28, 2027-03-29`; competências `2027-01-01, 2027-02-01, 2027-03-01`; valores `33.34, 33.33, 33.33`.
  - `compra no dia 31`: `({valor:10, data:'2027-01-31', parcelas:2}, {dia_fechamento:5, dia_vencimento:12})` → datas
    `2027-01-31, 2027-02-28`; referências `2027-02-01, 2027-03-01`.
  - `centavos sempre somam o total`: para valores 0,01…1000,00 em passos variados e 1…12 parcelas, a soma em centavos
    é igual ao total (laço simples dentro do teste).
  - `1 parcela` é uma despesa só; `0` ou `49` lançam `RangeError`.
  - `resumo`: cartão fecha dia 28, vence dia 5, limite 1000, hoje `2026-12-17`; compras 200 (10/11, fatura de nov.),
    300 (15/12, fatura de dez.), parcelado 3×100 de 01/12 (dez., jan., fev.); pagamento 150 em 03/12 →
    `fechada.valor = 50`, `atual.valor = 400`, `limiteUsado = 650`, `limiteDisponivel = 350`.
- [ ] **Passo 2:** rodar o teste → FALHA.
- [ ] **Passo 3:** implementar `cartao.ts` e o reexport.
- [ ] **Passo 4:** rodar o teste → PASSA.
- [ ] **Passo 5: commit** `feat(cartao): fatura de referência, parcelas e resumo do cartão`

---

### Tarefa 4: Catálogo de planos novo, trimestral e limites por tipo

**Arquivos:**
- Modificar: `supabase/functions/_shared/planos.ts`, `cakto.ts`, `assinatura.ts` e seus `.test.ts`;
  `src/features/assinatura/Assinatura.tsx`, `src/features/assinatura/useAssinatura.ts`,
  `src/features/dashboards/DashboardCreateDialog.tsx`, `src/features/configuracoes/Configuracoes.tsx`,
  `src/features/painel/Dashboard.tsx`, `src/features/painel/FloatingDashboardInfo.tsx`, `src/features/ia/AgentesIA.tsx`,
  `src/features/onboarding/tour/useProductTour.tsx`; `supabase/functions/cakto-webhook/index.ts` só se o tipo exigir.

**Interfaces:**
- Produz (em `planos.ts`):
  ```ts
  export type PeriodoPlano = 'monthly' | 'quarterly' | 'yearly';
  export type FamiliaId = 'pessoal' | 'pessoal_plus' | 'empresa' | 'empresa_pro';
  export type Recurso = 'ia_avancada' | 'exportacao_contador';
  export interface LimitesPlano { max_dashboards: number; max_perfis_pessoais: number; max_empresas: number;
    ai_requests_per_month: number; team_members: number; whatsapp_integration: boolean }
  // Plano ganha: familia: FamiliaId; legado: boolean; equivalente?: string (id do plano novo, só nos legados)
  export const PLANOS: readonly Plano[];            // 12 novos + 10 legados
  export const PLANOS_A_VENDA: readonly Plano[];    // só os 12 novos
  export const PERIODOS: readonly { id: PeriodoPlano; rotulo: string; meses: number }[];
  export function economiaDoPeriodo(plano: Plano): number; // Math.round(% de desconto contra 'meses' × mensal da família); 0 no mensal
  export function nomeComercial(plano: Plano): string;     // "Pessoal Plus (trimestral)"
  ```
- Produz (em `assinatura.ts`):
  ```ts
  export function limitesDePerfis(linha: LinhaAssinatura | null, assinante?: LinhaAssinante | null, agora?: Date):
    { pessoais: number; empresas: number } | null;      // null = registro antigo sem as chaves novas (usa o total)
  export function podeCriarPerfil(tipo: 'personal' | 'business', contagem: { pessoais: number; empresas: number },
    limites: { pessoais: number; empresas: number } | null, limiteTotal: number): boolean;
  ```
  `temRecurso(recurso: Recurso, ...)` mantém a assinatura atual.

Catálogo (spec §6.2): ids `pessoal_monthly|quarterly|yearly`, `pessoal_plus_*`, `empresa_*`, `empresa_pro_*`; chaves
Cakto `pessoal_mensal|trimestral|anual`, `pessoal_mais_*`, `empresa_*`, `empresa_pro_*` (sem colidir com as chaves
legadas `pessoal_plus_*`). Preços: Pessoal 24,90/59,90/179,90; Pessoal Plus 39,90/97,90/299,90; Empresa
59,90/149,90/499,90; Empresa Pro 119,90/299,90/999,90. Durações 30/90/365. Limites: Pessoal 1 pessoal/0 empresas;
Pessoal Plus 3/0; Empresa 1/1; Empresa Pro 1/3; `max_dashboards` = soma; `ai_requests_per_month: -1`;
`team_members`: 1 no pessoal e -1 no empresarial; `whatsapp_integration: true`. Recursos: `ia_avancada` em Pessoal
Plus e Empresa Pro; `exportacao_contador` só em Empresa Pro. `checkoutUrl: ''` nos 12 novos até o dono mandar os links.

Legados (ids, chaves, nomes completos, URLs e ofertas atuais mantidos): `legado: true`, escondidos da venda, com
`limites`, `recursos` e `nome` do equivalente: `personal_plus_*` → Pessoal; `personal_pro_*` → Pessoal Plus;
`business_plus_*` → Empresa; `business_pro_*` e `business_enterprise_*` → Empresa Pro (nenhum perde recurso que
tinha). Nome por palavras (último recurso de `identifyPlan`/`planoDaAssinatura`): empresarial por
`empresa|empresarial|business|company|pj`; topo por `pro|plus|mais|super|enterprise` → `*_plus` no pessoal e
`empresa_pro` no empresarial; período `trimestral|trimestre|quarterly` → trimestral, `anual|annual|yearly|ano|anuais` →
anual, senão mensal. `tierFromPlan`: pessoal/empresa → `plus`, pessoal_plus → `premium`, empresa_pro → `enterprise`;
legados como hoje.

- [ ] **Passo 1: atualizar os testes que falham**
  - `planos.test.ts`: `PLANOS_A_VENDA` tem 12 planos com os preços acima; durações 30/90/365; `economiaDoPeriodo`
    do Pessoal trimestral = 20 (59,90 vs 74,70) e anual = 40; recursos por família; nenhum novo tem `legado`;
    todo legado tem `equivalente` que existe e herda os limites dele.
  - `cakto.test.ts`: identifica `empresa_pro_quarterly` por `metadata.plan_id`; por nome "Financy Empresa Pro -
    Trimestral" → `empresa_pro_quarterly` com `billing_period: 'quarterly'` e `duration_days: 90`; a oferta legada
    `gbmkspq_506803` → `personal_plus_monthly` com os limites do Pessoal; "Pessoal - Mensal" → `pessoal_monthly`;
    plano novo sem link não é identificado por oferta vazia (`offerId: ''`, `checkoutUrl: ''` → `null` se não houver nome).
  - `assinatura.test.ts`: `limitesDePerfis` lê `features.max_perfis_pessoais`/`max_empresas`; `null` sem essas
    chaves; desenvolvedor `{-1,-1}`; sem assinatura `{0,0}`. `podeCriarPerfil('business', {pessoais:1, empresas:0},
    {pessoais:1, empresas:0}, 1)` → `false`; com Empresa `{1,1}` → `true`; `null` usa o total. `temRecurso('ia_avancada')`
    verdadeiro para Pessoal Plus e falso para Pessoal.
- [ ] **Passo 2:** `npx --yes vitest@3.2.4 run supabase/functions/_shared` → FALHA nos casos novos.
- [ ] **Passo 3:** implementar `planos.ts`, `cakto.ts` (`PlanConfig.billing_period: PeriodoPlano`), `assinatura.ts`
  (`limiteDeDashboards` inalterado; `temRecurso` com o tipo novo). `resumoDosPlanos` lista só `PLANOS_A_VENDA` com
  "/mês", "/trimestre" e "/ano".
- [ ] **Passo 4: consumidores no front** (o app continua compilando):
  - `inteligencia_basica` → `ativa` (`AgentesIA`, `FloatingDashboardInfo`, tour); `inteligencia_avancada` e
    `dashboard_avancado` → `ia_avancada` (provisório no `Dashboard.tsx` até a Tarefa 13 removê-lo).
  - `useAssinatura` expõe `limitesPerfis` (de `limitesDePerfis`); `DashboardCreateDialog` conta os perfis por tipo e usa
    `podeCriarPerfil`, com a mensagem "Seu plano permite N perfil(is) pessoal(is) e M empresa(s)".
  - `Configuracoes.tsx`: "Perfis pessoais: N · Empresas: M" (sem "Ilimitado" para planos à venda).
  - `Assinatura.tsx`: alternador Mensal / Trimestral / Anual (mesmo componente visual atual), com selo "economize X%"
    de `economiaDoPeriodo`; cards de `FAMILIAS` novas (pessoal ou empresarial conforme a aba atual); plano sem
    `checkoutUrl` mostra o botão desativado "Em breve". Textos dos itens sem "ilimitado".
- [ ] **Passo 5:** `npm run typecheck && npm run lint && npm test && scripts/deno/checar-functions.sh` → PASSA.
- [ ] **Passo 6: commit** `feat(planos): catálogo novo com trimestral, limites por tipo de perfil e planos antigos reconhecidos`

---

### Tarefa 5: Banco — contas, transferências e colunas novas dos lançamentos

**Arquivos:**
- Criar: `supabase/migrations/20261217120100_contas_e_lancamentos.sql`, `scripts/db/testes/60_contas.sql`,
  `scripts/db/testes/61_contas.privilegiado.sql`
- Modificar: `scripts/db/testes/00_dados.sql` (só se precisar de dados extras; nada existente muda)

**Interfaces (produz):**
- `public.contas_financeiras` (colunas do spec §10.1, exceto `conexao_id`, que vem na Tarefa 7): `id uuid pk`,
  `user_id uuid not null → auth.users on delete cascade`, `dashboard_id uuid not null → user_dashboards on delete cascade`,
  `nome text not null` (1–60 caracteres), `tipo` (check nos 5 tipos), `saldo_inicial numeric(14,2) not null default 0`,
  `data_saldo_inicial date`, `principal boolean not null default false`, `arquivada boolean not null default false`,
  `cor text`, `icone text`, `limite numeric(14,2)`, `dia_fechamento smallint` e `dia_vencimento smallint` (1–31,
  obrigatórios quando `tipo = 'cartao_credito'`), `conta_pagamento_id uuid → contas_financeiras on delete set null`,
  `provedor text`, `id_externo text`, `created_at`, `updated_at`. Índice único `(dashboard_id) WHERE principal`;
  principal nunca é cartão.
- `public.transferencias`: `id uuid pk`, `user_id`, `dashboard_id not null → user_dashboards on delete cascade`,
  `conta_origem_id`/`conta_destino_id uuid not null → contas_financeiras on delete cascade` (diferentes),
  `valor numeric(14,2) > 0`, `data date not null`, `descricao text`,
  `tipo text not null default 'transferencia'` (check `transferencia|pagamento_fatura|aporte_objetivo`), timestamps.
- `receitas` e `despesas` ganham (todas opcionais): `conta_id uuid → contas_financeiras on delete set null`,
  `data_pagamento date`, `competencia date` (sempre dia 1), `origem text` (check
  `app|whatsapp|assistente|importacao|recorrencia|open_finance`), `parcela_numero smallint`, `parcela_total smallint`
  (1 ≤ número ≤ total ≤ 48), `grupo_parcelamento uuid`, `id_externo text`, `status_recorrencia text` (check
  `pendente|paga`). Índices `(conta_id)`, `(dashboard_id, competencia)`, `(grupo_parcelamento)`.
- Gatilhos:
  - `criar_conta_principal()` AFTER INSERT em `user_dashboards` → conta "Conta principal", `corrente`, `principal = true`, saldo 0.
  - Backfill idempotente: todo perfil sem principal ganha uma; no perfil `is_default` o `saldo_inicial` é
    `coalesce(saldo_conta,0) + coalesce(saldo_carteira,0)` de `onboarding_data` do dono, com
    `data_saldo_inicial = onboarding_data.created_at::date` (spec §10.4).
  - `proteger_conta_principal()` BEFORE UPDATE/DELETE em `contas_financeiras`: recusa apagar a principal, ou tirar a
    marcação dela, enquanto o perfil existir (o apagamento em cascata do perfil continua funcionando). Também recusa
    arquivar a principal.
  - `validar_conta_do_perfil()` BEFORE INSERT/UPDATE em `contas_financeiras` e `transferencias`: conta de pagamento e
    contas da transferência pertencem ao mesmo perfil e ao mesmo dono.
  - `preencher_lancamento()` BEFORE INSERT/UPDATE em `receitas` e `despesas` (spec §10.3): `conta_id` nulo → principal
    do perfil (se houver); `conta_id` de outro perfil → erro; `competencia` nula → `date_trunc('month', data)`, e
    informada → normalizada para o dia 1; `status = 'paga'` e `data_pagamento` nula → `data`; `status = 'pendente'` →
    `data_pagamento` nula; no INSERT, `origem` nula → `'whatsapp'` se `public.chamador_privilegiado()`, senão `'app'`.
  - `updated_at` mantido por gatilho nas duas tabelas novas.
- RLS nas duas tabelas novas: SELECT/INSERT/UPDATE/DELETE para `authenticated` com
  `auth.uid() = user_id AND public.user_has_dashboard_access(auth.uid(), dashboard_id)`; políticas restritivas
  "Assinatura ativa para inserir/alterar" com `(SELECT public.minha_assinatura_ativa())`, iguais às de `receitas`;
  `GRANT SELECT, INSERT, UPDATE, DELETE` a `authenticated` e tudo a `service_role`.

- [ ] **Passo 1: escrever os testes SQL que falham**
  - `60_contas.sql` (como `authenticated`, no padrão do `20_paywall.sql`):
    - A tem exatamente 1 conta principal no seu perfil (backfill); C também.
    - A cria conta corrente e cartão (fechamento 28, vencimento 5); cartão sem `dia_fechamento` → erro `check_violation`.
    - A insere uma despesa sem `conta_id`/`competencia`/`origem` → conta = principal, competência = dia 1 do mês da
      `data`, `data_pagamento = data`, `origem = 'app'`.
    - Despesa pendente → `data_pagamento` nula; ao virar `paga` com `data` nova → `data_pagamento` = nova `data`;
      ao voltar para `pendente` → `data_pagamento` nula de novo, e `competencia` não muda em nenhum dos passos.
    - A não usa conta de C (`conta_id` de outro perfil → erro); A não vê as contas de C.
    - A não apaga nem desmarca a principal (erro); apaga uma conta comum e as despesas dela ficam com `conta_id` nulo.
    - Transferência entre as contas de A grava; entre conta de A e de C → erro; origem = destino → erro.
    - B (sem assinatura) não cria conta nem transferência (`insufficient_privilege`), mas lê as suas.
  - `61_contas.privilegiado.sql` (como postgres):
    - **insert estilo n8n**: `SET ROLE service_role` + `request.jwt.claim.role = 'service_role'`; insere receita só com
      as colunas atuais (`user_id, dashboard_id, data, descricao, categoria='pix do joão', valor, forma_pagamento`) →
      `origem = 'whatsapp'`, conta = principal, competência preenchida.
    - Perfil criado depois da migração ganha conta principal; apagar o perfil apaga as contas e as transferências.
    - Backfill idempotente: rodar o bloco de backfill de novo não cria segunda principal.
- [ ] **Passo 2:** comandos de banco → os arquivos 60 e 61 FALHAM (tabela inexistente).
- [ ] **Passo 3:** escrever a migração (cabeçalho com objetivo e `-- REVERSÃO:` listando os `DROP TRIGGER/FUNCTION/TABLE`
  e `ALTER TABLE … DROP COLUMN IF EXISTS`; tudo com `IF NOT EXISTS`/`CREATE OR REPLACE`/`DROP POLICY IF EXISTS`).
- [ ] **Passo 4:** comandos de banco → tudo PASSA, incluindo os testes antigos (10, 11, 20, 30, 31, 32, 40, 50).
- [ ] **Passo 5: commit** `feat(banco): contas, transferências e colunas novas dos lançamentos com preenchimento por gatilho`

---

### Tarefa 6: Banco — RPCs de cartão e pagamento, limite por tipo, recorrência e segredo do cron

**Arquivos:**
- Criar: `supabase/migrations/20261217120200_rpcs_limites_recorrencia_cron.sql`, `scripts/db/testes/62_rpcs_cartao.sql`,
  `scripts/db/testes/63_limites_recorrencia.privilegiado.sql`
- Modificar: `scripts/db/testes/50_cron.privilegiado.sql` (acrescenta o caso do nome `cron_secret_token`)

**Interfaces (produz, todas `SECURITY INVOKER`, `SET search_path = public`; a RLS garante dono e assinatura):**
- `public.fatura_da_compra(p_data date, p_dia_fechamento int, p_dia_vencimento int) RETURNS TABLE(referencia date, fechamento date, vencimento date)` — `IMMUTABLE`, espelho de `faturaDaCompra`.
- `public.criar_compra_parcelada(p_conta_id uuid, p_descricao text, p_categoria text, p_valor_total numeric, p_parcelas int, p_data date, p_fornecedor text DEFAULT NULL, p_categoria_personalizada text DEFAULT NULL) RETURNS uuid`
  — exige conta do tipo `cartao_credito`; 1 ≤ parcelas ≤ 48; valor > 0. Insere N despesas `paga`,
  `forma_pagamento = 'cartao_credito'`, `origem = 'app'`, `dashboard_id`/`user_id` da conta, com a mesma regra de
  datas, competências e centavos da Tarefa 3; devolve `grupo_parcelamento`.
- `public.pagar_fatura(p_cartao_id uuid, p_conta_origem_id uuid, p_valor numeric, p_data date) RETURNS uuid` — origem
  não pode ser cartão; cria transferência `pagamento_fatura`.
- `public.marcar_como_pago(p_tipo text, p_id bigint, p_data date, p_conta_id uuid DEFAULT NULL) RETURNS void` —
  `p_tipo` em `receita|despesa`; `status = 'paga'`, `data = p_data`, `data_pagamento = p_data`, `conta_id = coalesce(p_conta_id, conta_id)`;
  a competência não muda; registro inexistente ou de outro dono → erro `no_data_found`.
- Erros com mensagem em português e `ERRCODE` estável (`check_violation` para regra de negócio,
  `insufficient_privilege` sem assinatura: comece cada RPC com `IF NOT public.minha_assinatura_ativa() THEN RAISE …`).
- `GRANT EXECUTE` das RPCs a `authenticated`; `fatura_da_compra` a `anon, authenticated, service_role`.
- `public.limite_de_perfis(p_user_id uuid, p_tipo text) RETURNS integer` (`SECURITY DEFINER`, só `service_role`):
  desenvolvedor → -1; sem assinatura ativa → 0; `features.max_perfis_pessoais`/`max_empresas` numérico → esse valor;
  senão `NULL`. `validar_limite_de_dashboards()` (CREATE OR REPLACE, mesmo gatilho): o primeiro perfil do usuário é
  sempre permitido; com limite por tipo não nulo, conta os perfis do mesmo `type`; com `NULL`, a regra antiga do total.
- `_gerar_recorrencias_receitas/_despesas` (CREATE OR REPLACE, copiando o corpo atual de `20260927120200`): a cópia
  gerada leva `conta_id` do modelo, `origem = 'recorrencia'` e `status = coalesce(modelo.status_recorrencia, 'paga')`.
  Com `'pendente'`, gera até `public.proxima_ocorrencia(hoje, tipo)` (uma ocorrência à frente, como o imposto); com
  `'paga'` ou nulo, até hoje (comportamento atual). O modelo sem `status_recorrencia` continua idêntico.
- Cron: reagenda `daily-transaction-reminder` e `process-scheduled-webhooks-daily` como em `20260927120400`, com
  `'x-cron-secret', coalesce((… name = 'cron_secret'), (… name = 'cron_secret_token'), '')`.

- [ ] **Passo 1: escrever os testes SQL que falham**
  - `62_rpcs_cartao.sql` (A, `authenticated`):
    - `fatura_da_compra('2027-02-28', 31, 10)` → referência `2027-03-01`; `('2026-12-01', 10, 10)` → vencimento `2027-01-10`.
    - `criar_compra_parcelada(cartão, 'Geladeira', 'compras', 100, 3, '2027-01-29')` com cartão fecha 30/vence 10 →
      3 despesas com `data` 01-29, 02-28, 03-29, competências 01, 02, 03, valores 33,34/33,33/33,33, mesmo grupo,
      `parcela_numero` 1..3, `parcela_total` 3, todas `paga`.
    - RPC com conta corrente → erro; 49 parcelas → erro; B → `insufficient_privilege`.
    - `pagar_fatura(cartão, corrente, 150, '2026-12-03')` cria transferência `pagamento_fatura`; com origem = cartão → erro.
    - `marcar_como_pago('despesa', id_pendente, '2027-01-03', outra_conta)` → `status 'paga'`, `data` e
      `data_pagamento` 2027-01-03, conta trocada, competência original mantida; id de C → erro.
  - `63_limites_recorrencia.privilegiado.sql`:
    - Usuário com `features` `{max_perfis_pessoais:1, max_empresas:0, max_dashboards:1}` e um perfil pessoal: criar
      perfil `business` → erro; com `{1,1}` → permitido; criar o 2º `business` → erro. Registro antigo só com
      `max_dashboards: 2` → regra antiga (2 no total). Usuário sem perfil cria o primeiro mesmo com 0.
    - Recorrência pendente: modelo despesa mensal com `status_recorrencia = 'pendente'` e `proxima_data = hoje + 10`
      (sobrescrevendo `hoje_brasil()` como no `32_imposto_antecedencia`) → gera 1 despesa `pendente` com
      `origem = 'recorrencia'` e a conta do modelo; segunda execução gera 0.
    - Modelo sem `status_recorrencia` → gera `paga` até hoje, como antes.
  - `50_cron.privilegiado.sql`: além do caso atual, com o segredo só como `cron_secret_token` o header leva esse valor.
- [ ] **Passo 2:** comandos de banco → 62 e 63 FALHAM; 50 FALHA no caso novo.
- [ ] **Passo 3:** escrever a migração (cabeçalho e `-- REVERSÃO:`: reaplicar as funções de `20260927120100`,
  `20260927120200` e os jobs de `20260927120400`; `DROP FUNCTION` das RPCs novas).
- [ ] **Passo 4:** comandos de banco → tudo PASSA.
- [ ] **Passo 5: commit** `feat(banco): compra parcelada, pagar fatura, marcar como pago, limite por tipo e recorrência a pagar`

---

### Tarefa 7: Banco — base de importação e Open Finance

**Arquivos:**
- Criar: `supabase/migrations/20261217120300_importacao_open_finance.sql`, `scripts/db/testes/64_importacao.sql`

**Interfaces (produz):**
- `public.conexoes_bancarias`: `id uuid pk`, `user_id`, `dashboard_id not null → user_dashboards on delete cascade`,
  `provedor text not null`, `item_id_externo text not null`, `instituicao text`,
  `status text not null default 'ativa'` (check `ativa|expirada|erro|revogada`), `ultimo_sync timestamptz`,
  `consentimento_expira_em timestamptz`, timestamps; único `(provedor, item_id_externo)`. Fica vazia até o agregador
  ser contratado.
- `contas_financeiras.conexao_id uuid → conexoes_bancarias on delete set null`.
- `public.transacoes_externas`: `id uuid pk`, `user_id`, `dashboard_id`, `conta_id uuid not null → contas_financeiras on delete cascade`,
  `provedor text not null` (`ofx|csv|…`), `id_externo text not null`, `data date not null`, `descricao text not null`,
  `valor numeric(14,2) not null` (com sinal; ≠ 0), `status text not null default 'pendente'` (check
  `pendente|importada|ignorada`), `categoria_sugerida text`, `lancamento_tipo text` (`receita|despesa`),
  `lancamento_id bigint`, `payload jsonb`, timestamps; único `(conta_id, provedor, id_externo)`.
- RLS e paywall iguais aos da Tarefa 5 nas duas tabelas.
- `public.confirmar_importacao(p_itens jsonb) RETURNS integer` (`SECURITY INVOKER`): `p_itens` = lista de
  `{id, categoria, categoria_personalizada?, descricao?}`. Para cada transação `pendente` do chamador: valor > 0 →
  receita, < 0 → despesa com `abs(valor)`; `status = 'paga'`, `data`, `conta_id`, `dashboard_id`,
  `forma_pagamento = 'transferencia'`, `origem = 'importacao'` (`provedor` em `ofx|csv`) ou `'open_finance'`,
  `id_externo`; marca a transação `importada` com `lancamento_tipo`/`lancamento_id`. Itens já importados ou ignorados
  são pulados. Devolve quantos lançamentos criou. `GRANT EXECUTE` a `authenticated`.

- [ ] **Passo 1: escrever o teste SQL que falha** (`64_importacao.sql`, A):
  - Inserir 3 transações (`ofx`, ids `F1`, `F2`, `F3`: +1200, −35,90, −10); inserir `F1` de novo com
    `ON CONFLICT DO NOTHING` → continuam 3.
  - `confirmar_importacao` com F1 (`vendas`) e F2 (`alimentacao`) → devolve 2; receita 1200 e despesa 35,90 pagas na
    conta, `origem 'importacao'`, `id_externo` gravado; F1 e F2 `importada` com `lancamento_id`; F3 continua `pendente`.
  - Chamar de novo com F1 → devolve 0 (sem duplicar).
  - C não vê nem confirma as transações de A; B não insere (`insufficient_privilege`).
- [ ] **Passo 2:** comandos de banco → 64 FALHA.
- [ ] **Passo 3:** escrever a migração (cabeçalho e `-- REVERSÃO:`).
- [ ] **Passo 4:** comandos de banco → tudo PASSA.
- [ ] **Passo 5: commit** `feat(banco): base de importação de extrato e de Open Finance`

---

### Tarefa 8: Camada de dados do front (React Query)

**Arquivos:**
- Criar: `src/shared/lib/tabelasNovas.ts`, `src/features/financeiro/modelo.ts`, `src/features/financeiro/modelo.test.ts`,
  `src/features/contas/useContas.ts`, `src/features/lancamentos/useLancamentos.ts`
- Modificar: `src/shared/lib/rpcNovas.ts` (RPCs das Tarefas 6 e 7), `src/shared/lib/erros.ts` (mensagens das RPCs novas)

**Interfaces:**
- Consome: as tabelas e RPCs das Tarefas 5–7; `TipoConta`, `LancamentoRegra` (Tarefa 2); `LancamentoCartao`
  (Tarefa 3); `useDashboard()` (`currentDashboard.id`, `.type`).
- Produz:
  ```ts
  // tabelasNovas.ts
  export interface ContaFinanceira { id: string; user_id: string; dashboard_id: string; nome: string; tipo: TipoConta;
    saldo_inicial: number; data_saldo_inicial: string | null; principal: boolean; arquivada: boolean; cor: string | null;
    icone: string | null; limite: number | null; dia_fechamento: number | null; dia_vencimento: number | null;
    conta_pagamento_id: string | null }
  export interface Transferencia { id: string; dashboard_id: string; conta_origem_id: string; conta_destino_id: string;
    valor: number; data: string; descricao: string | null; tipo: 'transferencia' | 'pagamento_fatura' | 'aporte_objetivo' }
  export interface TransacaoExterna { id: string; conta_id: string; provedor: string; id_externo: string; data: string;
    descricao: string; valor: number; status: 'pendente' | 'importada' | 'ignorada'; categoria_sugerida: string | null }
  export function tabelaNova(nome: 'contas_financeiras' | 'transferencias' | 'transacoes_externas' | 'conexoes_bancarias'): /* query builder sem tipos do types.ts */;
  // modelo.ts
  export interface Lancamento { id: number; tipo: 'receita' | 'despesa'; descricao: string; valor: number;
    categoria: string; categoriaPersonalizada: string | null; data: string; dataPagamento: string | null;
    competencia: string | null; status: 'paga' | 'pendente'; contaId: string | null; contraparte: string | null;
    formaPagamento: string; origem: string | null; parcela: { numero: number; total: number; grupo: string } | null;
    recorrente: boolean; tipoRecorrencia: string | null; statusRecorrencia: 'paga' | 'pendente' | null; dashboardId: string }
  export type NovoLancamento = Omit<Lancamento, 'id' | 'dataPagamento' | 'origem' | 'parcela'> & { parcelas?: number };
  export function deLinhaReceita(linha: Record<string, unknown>): Lancamento;
  export function deLinhaDespesa(linha: Record<string, unknown>): Lancamento;
  export function paraLinha(l: NovoLancamento): Record<string, unknown>; // cliente/fornecedor conforme o tipo; sem colunas nulas desconhecidas
  export function formaPagamentoPadrao(conta: Pick<ContaFinanceira, 'tipo'> | null): string; // cartão → 'cartao_credito', dinheiro → 'dinheiro', senão 'pix'
  export function paraRegra(l: Lancamento): LancamentoRegra;           // Tarefa 2 (camelCase → colunas)
  export function paraLancamentoCartao(l: Lancamento): LancamentoCartao; // Tarefa 3
  // useContas.ts
  export function useContas(): UseQueryResult<ContaFinanceira[]>;                 // chave ['contas', dashboardId]
  export function useTransferencias(intervalo?: { inicio: string; fim: string }): UseQueryResult<Transferencia[]>;
  export function useSalvarConta(): UseMutationResult<void, Error, Partial<ContaFinanceira> & { nome: string; tipo: TipoConta }>;
  export function useArquivarConta(): UseMutationResult<void, Error, { id: string; arquivada: boolean }>;
  export function useExcluirConta(): UseMutationResult<void, Error, string>;
  export function useCriarTransferencia(): UseMutationResult<void, Error, Omit<Transferencia, 'id' | 'dashboard_id' | 'tipo'>>;
  export function usePagarFatura(): UseMutationResult<void, Error, { cartaoId: string; contaOrigemId: string; valor: number; data: string }>;
  // useLancamentos.ts
  export function useLancamentos(intervalo: { inicio: string; fim: string }): UseQueryResult<Lancamento[]>; // ['lancamentos', dashboardId, inicio, fim]
  export function usePendentes(): UseQueryResult<Lancamento[]>;   // todos os pendentes do perfil, sem período
  export function useSalvarLancamento(): UseMutationResult<void, Error, NovoLancamento & { id?: number }>; // parcelas > 1 em cartão → criar_compra_parcelada
  export function useExcluirLancamento(): UseMutationResult<void, Error, { tipo: 'receita' | 'despesa'; id: number; grupo?: string | null }>; // com grupo, apaga todas as parcelas da compra (a tela pergunta antes)
  export function useMarcarComoPago(): UseMutationResult<void, Error, { tipo: 'receita' | 'despesa'; id: number; data: string; contaId?: string }>;
  export function useMarcarComoPendente(): UseMutationResult<void, Error, { tipo: 'receita' | 'despesa'; id: number }>;
  ```
  Toda mutação invalida `['lancamentos', dashboardId]`, `['contas', dashboardId]`, `['transferencias', dashboardId]`
  e chama `carregarDados()` do `useAppContext()`, para as telas antigas se atualizarem. Um erro de tabela ausente
  (`42P01`/`PGRST205`) vira a mensagem "Atualização do banco pendente. Tente novamente em instantes." em
  `mensagemDeErro`.

- [ ] **Passo 1: escrever o teste que falha** (`modelo.test.ts`): `deLinhaReceita` mapeia `cliente` → `contraparte`,
  `parcela_*` → `parcela` (ou `null`), números em texto (`"35.90"`) → `35.9`; `deLinhaDespesa` usa `fornecedor`;
  `paraLinha` de despesa grava `fornecedor` (e não `cliente`), não envia `id`/`origem`, envia `status_recorrencia` só
  se `recorrente`; `formaPagamentoPadrao` nos três casos; `paraRegra` leva `dataPagamento` → `data_pagamento` e
  `contaId` → `conta_id`.
- [ ] **Passo 2:** `npx --yes vitest@3.2.4 run src/features/financeiro/modelo.test.ts` → FALHA.
- [ ] **Passo 3:** implementar `modelo.ts`, `tabelasNovas.ts`, as entradas de `rpcNovas.ts`, os hooks e as mensagens em `erros.ts`.
- [ ] **Passo 4:** rodar o teste → PASSA; `npm run typecheck && npm run lint` → PASSA.
- [ ] **Passo 5: commit** `feat(front): camada de dados de contas e lançamentos com React Query`

---

### Tarefa 9: Tela Contas e cartões e capturas com o Supabase simulado

**Arquivos:**
- Criar: `src/features/contas/ContasPage.tsx`, `src/features/contas/ContaDialog.tsx`, `src/features/contas/TransferenciaDialog.tsx`,
  `src/features/contas/PagarFaturaDialog.tsx`, `src/features/contas/CartaoCard.tsx`, `scripts/ui/capturas.mjs`,
  `scripts/ui/fixtures.mjs`, `scripts/ui/README.md`
- Modificar: `src/App.tsx` (rota `/contas`), `src/app/rotas.ts` (seção `contas` → `/contas`, rótulo "Contas e cartões")

**Interfaces:**
- Consome: `useContas`, `useTransferencias`, `useLancamentos`, mutações (Tarefa 8); `saldoDaConta`, `saldoDisponivel`
  (Tarefa 2); `resumoDoCartao` (Tarefa 3); `formatarBRL`, `hojeISO`.
- Produz: `scripts/ui/capturas.mjs` — `node scripts/ui/capturas.mjs [rota ...]` serve o `dist/` (`npx vite preview --port 4173`),
  abre o Chromium do Playwright com `localStorage` contendo uma sessão falsa (chave `sb-hbyozfmpsgbxofcetdez-auth-token`),
  responde `**/auth/v1/**` e `**/rest/v1/**` com `fixtures.mjs` (por tabela; padrão `[]`; RPCs por nome) e grava
  `capturas/<rota>-<claro|escuro>-<desktop|celular>.png` (1440×900 e iPhone 13) em `/tmp/claude-0/s/088236039447/scratchpad/capturas`.
  As fixtures trazem um usuário com Empresa Pro ativo, perfis pessoal e empresarial, contas (principal, poupança,
  cartão), lançamentos pagos e pendentes, um parcelado e um vindo do WhatsApp.

Tela: cabeçalho "Contas e cartões" com "Saldo disponível"; grade de contas (nome, tipo, saldo, selo "Principal");
seção "Cartões" com `CartaoCard` (fatura atual com fechamento/vencimento, fatura fechada a pagar, barra do limite
usado com texto "R$ X de R$ Y"); botões "Nova conta", "Transferir", "Pagar fatura" (valor sugerido = fatura fechada;
conta de pagamento padrão = `conta_pagamento_id`), "Importar extrato" (desativado até a Tarefa 12). Conta com
movimento mostra "Arquivar"; sem movimento, "Excluir". A principal não tem nenhum dos dois. Estados de carregando
(skeleton), vazio e erro (mensagem com "Tentar novamente").

- [ ] **Passo 1:** implementar os componentes e a rota.
- [ ] **Passo 2:** `npm run typecheck && npm run lint && npm run build` → PASSA.
- [ ] **Passo 3:** `node scripts/ui/capturas.mjs /contas` → 4 imagens; conferir (ferramenta Read) identidade visual
  (verde, fontes, cards shadcn), claro/escuro, celular sem rolagem horizontal, textos dos valores com sinal.
- [ ] **Passo 4: commit** `feat(contas): tela Contas e cartões com transferência e pagamento de fatura`

---

### Tarefa 10: Lançamentos unificados e marcar como pago

**Arquivos:**
- Criar: `src/features/lancamentos/LancamentosPage.tsx`, `src/features/lancamentos/LancamentoForm.tsx`,
  `src/features/lancamentos/FiltrosLancamentos.tsx`, `src/features/lancamentos/MarcarComoPagoDialog.tsx`,
  `src/features/lancamentos/filtro.ts`, `src/features/lancamentos/filtro.test.ts`
- Modificar: `src/App.tsx` (rota `/lancamentos`; `/receitas` → `<Navigate to="/lancamentos?tipo=receita" replace />`,
  `/despesas` → `?tipo=despesa`), `src/app/rotas.ts` (seção `lancamentos`; tira `receitas`/`despesas` do menu),
  `scripts/ui/fixtures.mjs`
- Remover: `src/features/lancamentos/{Receitas,Despesas,ReceitasPage,DespesasPage}.tsx` se nada mais os importar
  (conferir com `grep`); `RecurringTransactions`/`useRecurringTransactions` ficam se ainda forem usados.

**Interfaces:**
- Consome: hooks da Tarefa 8; `categoriasDo`, `nomeDaCategoria`, `ehNaoClassificada` (Tarefa 1); `planoDeParcelas`
  (Tarefa 3, prévia das parcelas no formulário); `TIPOS_RECORRENCIA` (`_shared/recorrencia.ts`); `spreadsheetIO.ts`
  (exportar planilha).
- Produz:
  ```ts
  export interface FiltroLancamentos { tipo?: 'receita' | 'despesa'; situacao?: 'paga' | 'pendente' | 'vencida';
    contaId?: string; categoria?: string; inicio: string; fim: string; busca?: string }
  export function filtrarLancamentos(ls: Lancamento[], f: FiltroLancamentos, hoje: string, contaPrincipalId?: string | null): Lancamento[];
  export function agruparPorDia(ls: Lancamento[]): { data: string; itens: Lancamento[]; saldoDoDia: number }[];
  export function filtroDaUrl(params: URLSearchParams, hoje: string): FiltroLancamentos;   // tipo, situacao, conta, mes=AAAA-MM
  export function urlDoFiltro(f: FiltroLancamentos): URLSearchParams;
  export function LancamentoForm(props: { aberto: boolean; aoFechar(): void; inicial?: Partial<NovoLancamento> & { id?: number } }): JSX.Element;
  ```

Tela (spec §7 e §8.2): filtros (tipo, situação, conta, categoria, mês, busca), com estado na URL; resumo do filtro
(entradas, saídas, resultado); lista agrupada por dia com valor, categoria, conta e selos "Pendente"/"Vencida",
"via WhatsApp" (`origem = 'whatsapp'`), "n/N" (parcela), "Não classificado" (com ação "Reclassificar"). Ações por
item: editar, excluir (parcelado pergunta "só esta" ou "a compra toda"), "Marcar como pago" (diálogo com data, hoje por
padrão, e conta) e "Voltar para pendente". "Exportar planilha" do período filtrado.

Formulário curto: valor, descrição, categoria (catálogo do perfil + personalizadas; "Criar categoria" abre o
cadastro existente), data, conta (padrão = principal), situação ("Pago"/"A pagar" — "Recebido"/"A receber" em
receitas). Em "Mais opções": parcelas (só com conta cartão; mostra a prévia de `planoDeParcelas`), recorrência
(7 periodicidades; "Como gerar as próximas: A pagar (padrão) / Já pago" → `status_recorrencia`), competência (só no
empresarial), cliente/fornecedor (texto, só no empresarial), forma de pagamento (padrão de `formaPagamentoPadrao`).
O rótulo segue o perfil ("Entrada"/"Gasto" no pessoal; "Receita"/"Despesa" no empresarial — `nomenclature.ts`).

- [ ] **Passo 1: escrever o teste que falha** (`filtro.test.ts`): `situacao: 'vencida'` = pendente com `data < hoje`;
  `busca` ignora maiúsculas e acentos ("cafe" acha "Café"); filtro pela conta principal inclui os lançamentos com
  `contaId` nulo (id da principal no 4º argumento), e filtro por outra conta não os inclui; `agruparPorDia` ordena por data desc e calcula `saldoDoDia` em centavos;
  `filtroDaUrl(urlDoFiltro(f)) ≡ f`; `mes=2026-02` → `inicio 2026-02-01`, `fim 2026-02-28`.
- [ ] **Passo 2:** rodar o teste → FALHA.
- [ ] **Passo 3:** implementar `filtro.ts`, a tela, o formulário, os diálogos, as rotas e as remoções.
- [ ] **Passo 4:** teste → PASSA; `npm run typecheck && npm run lint && npm test && npm run build` → PASSA.
- [ ] **Passo 5:** `node scripts/ui/capturas.mjs /lancamentos /receitas` → `/receitas` cai em `/lancamentos?tipo=receita`;
  conferir as capturas (selos legíveis no celular, formulário com rótulos, foco visível).
- [ ] **Passo 6: commit** `feat(lancamentos): lista única de entradas e gastos com filtros, parcelas e marcar como pago`

---

### Tarefa 11: Lançamento rápido (texto ou foto)

**Arquivos:**
- Criar: `supabase/functions/_shared/rascunho.ts`, `supabase/functions/_shared/rascunho.test.ts`, `src/shared/lib/rascunho.ts`,
  `supabase/functions/interpretar-lancamento/index.ts`, `src/features/lancamentos/LancamentoRapido.tsx`,
  `src/features/lancamentos/imagem.ts`
- Modificar: `supabase/config.toml` (bloco `[functions.interpretar-lancamento]` com `verify_jwt = true`; nada mais),
  `supabase/functions/_shared/ia.ts` (`content: string | ParteConteudo[] | null`, com
  `ParteConteudo = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }`)

**Interfaces:**
- Consome: `categoriasDo` (Tarefa 1); `interpretarValor` (`_shared/dinheiro.ts`); `chamarIA`, `usuarioDaRequisicao`,
  `exigirAssinaturaAtiva`, `exigirDonoDoDashboard`, `consumirLimite`, `servir`, `json`, `lerJson`, `requisicaoInvalida`
  (`_shared`); `LancamentoForm` (Tarefa 10).
- Produz:
  ```ts
  export interface RascunhoLancamento { tipo: 'receita' | 'despesa'; valor: number | null; descricao: string;
    categoria: string | null; data: string; status: 'paga' | 'pendente'; contaId: string | null;
    parcelas: number | null; contraparte: string | null }
  export function normalizarRascunho(bruto: unknown, ctx: { hoje: string; perfil: TipoPerfil;
    contas: { id: string; nome: string; tipo: TipoConta }[] }): RascunhoLancamento;
  export const ESQUEMA_RASCUNHO: object;  // parâmetros da ferramenta "registrar_rascunho" enviada à IA
  // function: POST { dashboard_id: string; texto?: string; imagem?: string /* data:image/jpeg;base64,… ≤ 4 MB */ }
  //   → 200 { rascunho: RascunhoLancamento } | 400 DADOS_INVALIDOS | 401 | 403 ASSINATURA_INATIVA | 429 LIMITE_ATINGIDO
  export async function reduzirImagem(arquivo: File, ladoMaximo?: number /* 1600 */): Promise<string>; // data URL JPEG 0,8
  export function LancamentoRapido(props: { variante: 'barra' | 'flutuante' }): JSX.Element;
  ```

`normalizarRascunho`: tipo inválido → `despesa`; valor por `interpretarValor` (positivo, ou `null`); categoria só se
existir no catálogo do perfil/tipo (senão `null`); data ISO válida (senão `hoje`); data futura → `pendente`, e
passada ou hoje → `paga` se não vier `status`; conta casada por nome sem acento e sem diferenciar maiúsculas (cartão
só se o texto citar o nome); parcelas 2–48 só com conta cartão; descrição com no máximo 120 caracteres.
Function: texto (≤ 500 caracteres) ou imagem obrigatórios; limite `consumirLimite(supabase, userId, 'interpretar_lancamento', 60, 1440)`;
o prompt de sistema traz hoje, o tipo de perfil, as categorias (slug e nome) e os nomes das contas, e exige a
ferramenta `registrar_rascunho` (`tool_choice`). Nada é gravado: o front abre o `LancamentoForm` preenchido para o
usuário confirmar. Falha da IA (ou 429/503) → abre o formulário com o texto na descrição e um aviso discreto.
Componente: campo "Lançar: ex. almoço 35 no pix" + botão de foto (`accept="image/*"`, `capture="environment"`) +
"Enviar"; a variante flutuante é um botão "+ Lançar" que abre a mesma barra num `Sheet`.

- [ ] **Passo 1: escrever o teste que falha** (`rascunho.test.ts`): "almoço 35 no pix" bruto
  `{tipo:'despesa', valor:'35', categoria:'alimentacao', data:'2026-12-17'}` → valor 35, `paga`; categoria
  inexistente → `null`; `valor: 'R$ 1.200,50'` → 1200.5; data `'2027-01-05'` sem status → `pendente`; data inválida →
  hoje; conta "nubank" casa "Nubank" (cartão) e aceita `parcelas: 3`; parcelas sem cartão → `null`; lixo (`null`,
  string) → rascunho de despesa vazio com `valor: null`.
- [ ] **Passo 2:** rodar o teste → FALHA.
- [ ] **Passo 3:** implementar `rascunho.ts`, a function, `imagem.ts` e o componente (ainda não colocado nas telas;
  isso é a Tarefa 13).
- [ ] **Passo 4:** teste → PASSA; `scripts/deno/checar-functions.sh interpretar-lancamento` → PASSA;
  `npm run typecheck && npm run lint` → PASSA.
- [ ] **Passo 5: commit** `feat(lancamentos): lançamento rápido por texto ou foto com confirmação`

---

### Tarefa 12: Importação de extrato OFX/CSV com revisão

**Arquivos:**
- Criar: `supabase/functions/_shared/ofx.ts`, `supabase/functions/_shared/ofx.test.ts`, `src/shared/lib/ofx.ts`,
  `src/features/contas/importacao/ImportarExtratoDialog.tsx`, `src/features/contas/importacao/RevisaoImportacao.tsx`,
  `src/features/contas/importacao/useImportacao.ts`
- Modificar: `src/features/contas/ContasPage.tsx` (ativa "Importar extrato" e mostra "N transações para revisar"),
  `src/shared/lib/rpcNovas.ts` (se faltar `confirmar_importacao`)

**Interfaces:**
- Consome: `transacoes_externas` e `confirmar_importacao` (Tarefa 7); `tabelaNova` (Tarefa 8); `spreadsheetIO.ts`
  (leitura de CSV/planilha); `categoriasDo` (Tarefa 1).
- Produz:
  ```ts
  export interface TransacaoLida { idExterno: string; data: string; valor: number; descricao: string }
  export function decodificarOfx(bytes: Uint8Array): string;   // CHARSET:1252/ISO-8859-1 → windows-1252; senão utf-8
  export function lerOfx(texto: string): { transacoes: TransacaoLida[]; contaOfx: { banco?: string; numero?: string } };
  export function idExternoCsv(t: { data: string; valor: number; descricao: string }, ocorrencia: number): string;
  export function sugerirCategoria(descricao: string, historico: { descricao: string; categoria: string }[]): string | null;
  export function possivelDuplicado(t: { data: string; valor: number; contaId: string },
    lancamentos: { data: string; valor: number; tipo: 'receita' | 'despesa'; contaId: string | null }[], contaPrincipalId: string): boolean;
  export function useImportacao(contaId: string): { pendentes: UseQueryResult<TransacaoExterna[]>;
    enviar(transacoes: TransacaoLida[], provedor: 'ofx' | 'csv'): Promise<{ novas: number; repetidas: number }>;
    confirmar(itens: { id: string; categoria: string; categoria_personalizada?: string | null; descricao?: string }[]): Promise<number>;
    ignorar(ids: string[]): Promise<void> };
  ```

`lerOfx`: aceita OFX 1.x (SGML, tags sem fechamento) e 2.x (XML); lê `STMTTRN` (`FITID`, `DTPOSTED`, `TRNAMT`,
`MEMO` ou `NAME`); datas `AAAAMMDD`, `AAAAMMDDHHMMSS` e com `[-3:BRT]` (usa só a parte da data, sem converter fuso);
valor com `.` ou `,`; sem `FITID` → `idExternoCsv` da transação; descrição com espaços colapsados.
`idExternoCsv`: `csv:` + hash estável (FNV-1a hex) de `data|valor em centavos|descrição normalizada|ocorrência`
(a ocorrência diferencia duas linhas iguais no mesmo arquivo). `sugerirCategoria`: descrição normalizada (sem
acento, minúsculas, sem dígitos) igual ou prefixo de uma do histórico → categoria mais frequente; senão `null`.
`possivelDuplicado`: mesma conta (nulo = principal), mesmo valor absoluto e tipo coerente com o sinal, data a até 2 dias.
`enviar` grava com `upsert(..., { onConflict: 'conta_id,provedor,id_externo', ignoreDuplicates: true })` e devolve
novas × repetidas.

Diálogo: escolher conta → arquivo (`.ofx`, `.csv`, `.xlsx`); no CSV/planilha, mapear colunas Data, Descrição e Valor
(ou Entrada/Saída) com prévia de 5 linhas. Revisão: tabela das pendentes com data, descrição, valor, categoria
(sugestão preenchida; "Não classificado" se nenhuma), selo "Possível duplicado"; selecionar todas, "Importar
selecionadas", "Ignorar". Resultado anunciado em `aria-live`.

- [ ] **Passo 1: escrever o teste que falha** (`ofx.test.ts`):
  - OFX 1.x SGML com 2 transações (crédito `1200.00`, débito `-35,90` com `DTPOSTED 20261201120000[-3:BRT]`) →
    `[{idExterno:'F1', data:'2026-12-01', valor:1200, …}, {…, valor:-35.9}]`.
  - OFX 2.x XML equivalente → mesmo resultado.
  - `decodificarOfx` de bytes windows-1252 com `CHARSET:1252` e "PADARIA SÃO JOÃO" → texto com acentos corretos.
  - Sem `FITID` → id começa com `csv:` e é estável entre chamadas.
  - `idExternoCsv` igual para a mesma linha e ocorrência, e diferente para outra ocorrência.
  - `sugerirCategoria('UBER *TRIP 1234', [{descricao:'Uber trip 998', categoria:'transporte'}])` → `'transporte'`; sem
    histórico parecido → `null`.
  - `possivelDuplicado`: mesmo valor, conta e data ±2 → `true`; 3 dias → `false`; sinal trocado → `false`.
- [ ] **Passo 2:** rodar o teste → FALHA.
- [ ] **Passo 3:** implementar `ofx.ts`, o reexport, o hook e as telas.
- [ ] **Passo 4:** teste → PASSA; `npm run typecheck && npm run lint && npm test && npm run build` → PASSA.
- [ ] **Passo 5:** `node scripts/ui/capturas.mjs /contas` com fixture de transações pendentes → conferir a revisão
  (celular e desktop).
- [ ] **Passo 6: commit** `feat(contas): importação de extrato OFX/CSV com revisão e detecção de duplicados`

---

### Tarefa 13: Navegação por modo, barra inferior e Início comum

**Arquivos:**
- Criar: `supabase/functions/_shared/alertas.ts`, `supabase/functions/_shared/alertas.test.ts`, `src/shared/lib/alertas.ts`,
  `src/features/inicio/InicioPage.tsx`, `src/features/inicio/ProximasContas.tsx`, `src/features/inicio/ResumoCartoes.tsx`,
  `src/app/navegacao/BarraInferior.tsx`
- Modificar: `src/app/rotas.ts`, `src/app/navegacao/AppSidebar.tsx`, `src/app/navegacao/MobileSidebar.tsx`,
  `src/app/AuthenticatedLayout.tsx` (barra inferior e botão flutuante "+ Lançar"), `src/App.tsx` (`/dashboard` →
  `InicioPage`), `scripts/ui/fixtures.mjs`
- Remover: `src/features/painel/DashboardAvancado.tsx`, `src/features/painel/Dashboard.tsx` e o que só eles usam
  (`InteligenciaFinanceiraBasica`, "Alertas Inteligentes", métrica de pró-labore 11% e nota de 100 pontos; conferir com
  `grep`). `DashboardPage.tsx` passa a renderizar `InicioPage` ou é substituído na rota.

**Interfaces:**
- Consome: Tarefas 2, 3, 8, 10 e 11; `useAssinatura`; `useDashboard`.
- Produz:
  ```ts
  // alertas.ts
  export type TipoAlerta = 'contas_vencidas' | 'vencendo_3_dias' | 'fatura_fechando';
  export interface Alerta { tipo: TipoAlerta; titulo: string; detalhe: string; quantidade: number; valor: number; rota: string }
  export function alertasBasicos(ctx: { hoje: string; pendentes: LancamentoRegra[];
    cartoes: { nome: string; dia_fechamento: number; dia_vencimento: number }[] }): Alerta[];
  // rotas.ts
  export type Modo = 'personal' | 'business';
  export const MENU_POR_MODO: Record<Modo, string[]>;        // ids de MENU_ITEMS, na ordem
  export const BARRA_INFERIOR: Record<Modo, [string, string, string]>; // os 3 itens além de "+ Lançar" e "Mais"
  export function itensDoMenu(modo: Modo | null | undefined): MenuItem[];
  ```

Regras de alerta: `contas_vencidas` = pendentes com `data < hoje`; `vencendo_3_dias` = pendentes de hoje a hoje+3;
`fatura_fechando` = cartão com fechamento de hoje a hoje+3. Alerta sem ocorrência não aparece. Os textos ficam em
português, com quantidade e valor ("2 contas vencidas · R$ 1.900,00"). As fases 2 e 3 acrescentam orçamento, saldo
projetado, teto do MEI e Fator R.

Menus da fase 1 (as fases 2 e 3 trocam as listas pelas finais do spec):
- `personal`: `painel` ("Início"), `lancamentos`, `contas`, `categorias`, `impostos` ("Contas e Compromissos"),
  `metas` ("Objetivos"), `relatorios`, `agentes-ia` ("Assistente").
- `business`: `painel`, `lancamentos`, `contas`, `categorias`, `impostos`, `equipe`, `metas`, `relatorios`,
  `fechamento`, `agentes-ia`.
- O grupo "Conta" (Assinatura, Configurações, Central de Ajuda, Suporte) não muda. `BARRA_INFERIOR` na fase 1:
  `['painel', 'lancamentos', 'contas']` nos dois modos.

Início (spec §7 e §8.1, com o que já existe nesta fase): `LancamentoRapido` (barra) no topo; indicadores "Saldo em
contas" (`saldoDisponivel`), "Faturas abertas" (Σ fechada + atual dos cartões), "Sobrou no mês" no pessoal ou
"Resultado do mês (caixa)" no empresarial (`resultadoDoPeriodo` do mês; a fase 3 troca pelo lucro da DRE), "A
receber 30 dias"/"A pagar 30 dias" (`aPagarAReceber`); "Próximas contas (7 dias)" com "Marcar como pago"; "Cartões"
(fecha em, valor atual); "Alertas" (`alertasBasicos`). No desktop são cards em grade, como hoje, e no celular uma
coluna. Barra inferior só abaixo de `md`, com alvos de 44 px, `aria-current` no item ativo e espaço no fim do conteúdo
para não cobrir nada. Botão flutuante "+ Lançar" só no desktop (no celular o "+" fica na barra).

- [ ] **Passo 1: escrever o teste que falha** (`alertas.test.ts`): hoje `2026-12-17`; pendentes em 10/12 e 15/12
  (vencidas: 2), 18/12 e 20/12 (vencendo: 2), 25/12 (nenhum); cartão fechando em 19/12 → 3 alertas com quantidades e
  valores; sem pendentes nem cartões → `[]`; um pago vencido não conta.
- [ ] **Passo 2:** rodar o teste → FALHA.
- [ ] **Passo 3:** implementar `alertas.ts`, menus, barra inferior, Início e remoções. Os `labelPessoal` atuais e as
  regras de `BUSINESS_ONLY_SECTIONS`/`ALLOWED_SECTIONS_WHEN_BLOCKED` continuam valendo (`lancamentos` e `contas` ficam
  bloqueadas sem assinatura, como as demais).
- [ ] **Passo 4:** teste → PASSA; `npm run typecheck && npm run lint && npm test && npm run build` → PASSA (o chunk
  principal não cresce mais de 10% contra os 798 kB da base).
- [ ] **Passo 5:** `node scripts/ui/capturas.mjs /dashboard /lancamentos /contas` nos perfis pessoal e empresarial
  (fixture alterna `currentDashboard`) → conferir menu por modo, barra inferior no celular e Início.
- [ ] **Passo 6: commit** `feat(inicio): Início comum, menus por modo e barra inferior no celular`

---

### Tarefa 14: Verificação da fase, revisão e push

**Arquivos:**
- Modificar: `docs/superpowers/specs/2026-12-17-reestruturacao-produto-design.md` só se a implementação revelar um
  ponto que o spec não cobre (registrar como nota, sem mudar decisão aprovada)

- [ ] **Passo 1:** rodar tudo do zero: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`,
  `scripts/deno/checar-functions.sh`, comandos de banco com o banco recriado. Esperado: tudo verde; só as 3 falhas
  antigas na aplicação das migrações; `git status` sem arquivos fora do escopo (sem `dist/`, lockfile ou `deno.lock`).
- [ ] **Passo 2:** conferir os 5 itens do Foco de revisão contra os testes que os cobrem (citar arquivo e nome do caso
  na descrição do PR).
- [ ] **Passo 3:** capturas finais `node scripts/ui/capturas.mjs /dashboard /lancamentos /contas /assinatura` e
  conferência visual: identidade mantida (comparar com as capturas da base feitas a partir de `49e3dc2`, se
  necessário), contraste, foco e celular.
- [ ] **Passo 4:** `git push -u origin claude/modest-maxwell-dra02s`; atualizar a descrição do PR
  Iuriznx-dus-codiguin/financy-biz-manager#3 com o resumo da fase 1, as evidências e o que fica para as fases 2–4;
  acompanhar o CI até ficar verde.
