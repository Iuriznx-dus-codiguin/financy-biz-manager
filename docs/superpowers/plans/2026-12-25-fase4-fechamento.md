# Fase 4 — Fechamento: plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development ou superpowers:executing-plans
> para implementar este plano tarefa por tarefa. Os passos usam caixas (`- [ ]`) para acompanhamento.

**Objetivo:** fechar a reestruturação para o deploy único. Os itens são:
- o assistente e o "Resumo do mês" calculam com a regra única, igual às telas;
- o suporte, a Central de Ajuda e o tour descrevem os menus novos de cada modo;
- a oferta não promete o que o app não faz;
- o contraste atende o WCAG AA sem perder a identidade visual;
- o pagamento da assinatura deixa de virar receita no perfil do cliente (D-02);
- o banco corrige o que ainda pode ser corrigido antes da primeira publicação;
- saem a documentação, o guia de deploy e o prompt do Lovable.

O app continua funcionando ao fim de cada commit, e o WhatsApp/n8n não muda.

**Arquitetura:**
- **IA:**
  - as functions `ai-agent` (assistente) e `ai-financial-insights` (Resumo do mês) passam a montar os números com
    as regras puras de `supabase/functions/_shared`, as mesmas das telas;
  - o saldo de contas e as faturas saem de uma função compartilhada nova (`_shared/resumoDeContas.ts`), que o front
    passa a usar também.
- **Textos do produto:**
  - a descrição de cada tela, por modo, mora em `_shared/produto.ts`;
  - o suporte e a Central de Ajuda leem dela, e um teste confere essas descrições contra os menus de
    `src/app/rotas.ts`.
- **Webhook da Cakto:** o fluxo do pagamento aprovado vira uma função com dependências injetadas
  (`_shared/pagamentoCakto.ts`), testada com dublês no Vitest. A URL, o payload e a resposta não mudam.
- **Banco:**
  - nenhuma migração nova: as 10 migrações `20261217*`, `20261222*` e `20261224*` nunca foram publicadas e são
    corrigidas no próprio arquivo (R14, R-F3-18);
  - as 5 de `20260927*` já estão na `main` e não são tocadas.

**Stack:** React 18, TypeScript, Vite, Tailwind/shadcn, React Query; Supabase (Postgres/RLS, Edge Functions em Deno);
Vitest 3.2.4 via `npx`; Postgres 16 local com shim (`scripts/db`); Playwright pré-instalado para as capturas.

**Spec:** `docs/superpowers/specs/2026-12-17-reestruturacao-produto-design.md` (§2, §5.2, §6.2, §9.4, §11, §12, §13,
§14 e §15). Base: os planos das fases 1, 2 e 3 (`docs/superpowers/plans/2026-12-17-fase1-fundacao.md`,
`2026-12-22-fase2-modo-pessoal.md` e `2026-12-24-fase3-modo-empresarial.md`), já implementados neste branch.

**Fora desta fase (decisões pendentes ou futuro):**
- D-21: ligar a retirada de pró-labore à conta da Folha;
- D-03: remover functions sem chamador;
- renomear categoria propagando para os lançamentos;
- agregador de Open Finance, trocar o n8n, acesso compartilhado e app nativo (spec §17).

## Restrições globais

- **Arquivos intocáveis:** `.env`, o `project_id` de `supabase/config.toml`,
  `src/integrations/supabase/client.ts` e `types.ts`, o `lovable-tagger` e o bloco `server` de `vite.config.ts`, os
  lockfiles. O front não depende de variável de ambiente nova. `npm install` só com `--no-save`. Nenhuma dependência
  nova.
- **Migrações:**
  - Nenhuma migração nova nesta fase.
  - As de `20261217*`, `20261222*` e `20261224*` podem ser corrigidas no próprio arquivo, mantendo a idempotência e o
    `-- REVERSÃO:` do cabeçalho atualizado.
  - As de `20260927*` e anteriores nunca são editadas.
  - Nenhuma tabela ou coluna é renomeada ou apagada, e nenhum dado de cliente é excluído.
- **n8n:**
  - tabelas, colunas e slugs atuais continuam aceitos;
  - gatilhos só preenchem, nunca recusam um insert do n8n;
  - nenhum payload enviado ao n8n muda.
- **Contratos das functions:**
  - URL, payload e resposta do `cakto-webhook` não mudam;
  - corpo e resposta do `ai-agent` e do `support-agent` não mudam;
  - o `ai-financial-insights` mantém o corpo (`dashboardId`, `dashboardType`, `timeFilter`, `forceRefresh`, mais o
    campo novo e opcional `mes`) e a resposta `{ insights, metrics, fromCache }`;
  - nenhum secret novo, e nenhuma function criada ou removida.
- **IA:**
  - nenhum número é calculado dentro da function: tudo sai das regras de `_shared` (`financeiro`, `cartao`, `dre`,
    `orcamento`, `objetivos`, `relatorios` e `resumoDeContas`);
  - o perfil (pessoal ou empresarial) vem de `user_dashboards.type`, não do corpo da requisição;
  - nada mais é somado "por fora": a tabela `impostos` e o custo de `equipe_membros` saem do assistente e do resumo
    (spec §5.2).
- **Identidade visual:**
  - verde da marca com matiz 142°, DM Sans no texto e Space Grotesk nos títulos, logos atuais, claro/escuro;
  - componentes shadcn de `src/components/ui`, barra lateral no desktop, menu lateral e barra inferior no celular;
  - mudanças de cor só nas luminosidades da Tarefa 7, com capturas de antes e depois.
- **Números:**
  - BRL, com cor só para o sinal (verde entrada, vermelho saída) e sempre com texto ou ícone junto;
  - percentuais com 1 casa (`21,3%`);
  - valor sem base aparece como `—`, nunca `NaN`, `Infinity` ou `0%` inventado.
- **WCAG 2.1 AA:**
  - contraste 4,5:1 no texto (3:1 em texto grande e ícones), foco visível, todo campo com rótulo;
  - navegação por teclado, toque de 44 px no celular, `aria-live` nos avisos, respeito a `prefers-reduced-motion`.
- **Dinheiro e datas:**
  - dinheiro em centavos inteiros no cálculo;
  - datas `AAAA-MM-DD` sem fuso; "hoje" é o de `America/Sao_Paulo`;
  - mês de referência é sempre o dia 1 (`AAAA-MM-01`).
- **Oferta:** nenhum texto promete o que o app não faz, nem diz "ilimitado" onde há limite. Os nomes de plano e
  recurso vêm do catálogo `_shared/planos.ts`, nunca escritos à mão em outra tela.
- **Erros para o usuário:**
  - passam por `mensagemDeErro`/`erroDaFunction` (`src/shared/lib/erros.ts`);
  - erro de mutação dos hooks já vem traduzido: mostre `error.message`.
- **Textos:** em português do Brasil.
- **Commits:** atômicos, em português (Conventional Commits), adicionados por caminho, terminando com:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` e
  `Claude-Session: https://claude.ai/code/session_01TmiYnyCk71EGfhzAoJj6dJ`.

**Comandos de verificação** (usados nos passos):
- **Vitest de um arquivo:** `npx --yes vitest@3.2.4 run <arquivo>`.
- **Banco:**
  - suba o Postgres se preciso
    (`su pgrunner -c "/usr/lib/postgresql/16/bin/pg_ctl -D ~/data -o '-p 54399 -k /tmp' -l ~/pg.log start"`);
  - depois rode
    `dropdb -h /tmp -p 54399 -U postgres --if-exists financy_local && PGHOST=/tmp PGPORT=54399 scripts/db/apply-migrations.sh financy_local && PGHOST=/tmp PGPORT=54399 scripts/db/testes/rodar.sh financy_local`;
  - esperado: só as 3 falhas antigas conhecidas (20250827211918, 20250918173518, 20250920201928) e
    "todos os testes SQL passaram";
  - migração editada: reaplique o arquivo pelo nome no banco já migrado
    (`psql -h /tmp -p 54399 -U postgres -d financy_local -v ON_ERROR_STOP=1 -q -f <arquivo>`) e rode os testes de
    novo.
- **Functions:** `scripts/deno/checar-functions.sh` → sem erros.
- **Front:** `npm run typecheck && npm run lint && npm test && npm run build` → 0 erros de lint. O chunk principal
  não cresce mais de 10% sobre 812,62 kB.
- **Capturas:**
  - rode `npm run build` e depois `CAPTURAS_PERFIL=<personal|business> CAPTURAS_DIR=<pasta> node scripts/ui/capturas.mjs <rotas>`;
  - a lista "não simuladas" impressa no fim precisa sair vazia;
  - olhe as imagens, apague `dist/` e confira que não ficou processo `vite` vivo (`ps -eo pid,args | grep vite.js`).

## Foco de revisão

1. **O assistente e a tela dizem números diferentes:**
   - "quanto sobrou este mês?" no pessoal responde o "Sobrou no mês" do Início (só pagos, pela data);
   - "qual meu lucro?" no empresarial responde o lucro da DRE do mês (competência, com pendentes);
   - "qual meu saldo?" responde o saldo disponível, sem cartões e sem contas arquivadas;
   - compra no cartão não reduz o saldo disponível, só a fatura.

   Testado nas Tarefas 1 e 2 com o mesmo cenário dos testes do Início.
2. **"Registra 120 no cartão Nubank" pelo assistente:**
   - vai para o cartão, como paga, com origem `assistente` (não aparece "via WhatsApp");
   - conta com nome desconhecido não grava na principal: o assistente pergunta qual conta, listando as do perfil;
   - categoria fora do catálogo do perfil vira `outros`.

   Testado na Tarefa 2.
3. **Plano sem IA avançada chama o Resumo do mês direto pela API:** recebe 403 `RECURSO_DO_PLANO`, sem chamar a
   IA e sem consumir o limite diário. A tela mostra o recurso e "Ver planos", não um erro. Testado na Tarefa 3.
4. **A Cakto reenvia o mesmo pagamento depois de uma falha no meio:**
   - a falha ao atualizar a assinatura libera a reivindicação, e o reenvio processa;
   - o reenvio de um pagamento já processado não estende a assinatura de novo;
   - pagamento antigo, registrado como receita antes do D-02, continua reconhecido como processado.

   Testado na Tarefa 9.
5. **Ajuda, tour ou suporte apontando para uma tela que não existe no modo atual** (Fechamento, Equipe, Impostos no
   pessoal, Metas no empresarial): nenhum texto cita tela fora do menu do modo. Testado nas Tarefas 4, 5 e 6.

## Decisões deste plano (interpretações do spec, para conferir)

1. **Resumo do mês:**
   - é um cartão no fim do Início, nos dois modos;
   - só gera com um clique (cada geração custa IA e conta no limite diário de 40), para o mês atual ou o anterior;
   - sem o recurso `ia_avancada`, o cartão mostra quais planos o incluem e o botão "Ver planos".
2. **Assistente:**
   - lançamento com data depois de hoje nasce pendente (vira conta a pagar ou a receber), fora do cartão;
   - no cartão é sempre paga (spec §5.3);
   - não exclui a retirada do sócio (lançamento com `vinculo_id`): pede para excluir pela tela de Lançamentos, que
     apaga os dois lados.
3. **Contraste:**
   - no tema claro, o verde e o vermelho ficam mais escuros (luminosidade de 36% para 29% e de 60% para 50%);
   - no tema escuro, os botões não mudam: só o texto verde ou vermelho sobre o fundo escuro fica mais claro, por
     tokens próprios;
   - o matiz 142° da marca não muda.
4. **D-02** (aprovado com o spec, §15.5):
   - o webhook para de gravar a receita "Pagamento de assinatura" no perfil do cliente;
   - as receitas já gravadas ficam como estão (nenhum dado é apagado);
   - o botão para o cliente excluí-las não entra, porque não há usuários ativos.

---

### Task 1: Regras do resumo para a IA

**Arquivos:**
- Criar: `supabase/functions/_shared/resumoDeContas.ts` e `resumoDeContas.test.ts`
- Criar: `supabase/functions/_shared/resumoIA.ts` e `resumoIA.test.ts`
- Modificar: `src/features/financeiro/resumo.ts` (passa a delegar a `resumoDeContas`)
- Criar: `src/shared/lib/resumoDeContas.ts` (reexporta)

**Interfaces:**
- Consome: `saldoDaConta`, `saldoDisponivel`, `resultadoDoPeriodo` e `aPagarAReceber` (`financeiro.ts`);
  `resumoDoCartao` (`cartao.ts`); `montarDre` e `percentualDaReceita` (`dre.ts`); `resumoDoOrcamento`
  (`orcamento.ts`); `progressoDoObjetivo`, `situacaoDoObjetivo` e `sugestaoMensal` (`objetivos.ts`);
  `gastosPorCategoria` (`relatorios.ts`); `nomeDaCategoria` (`categorias.ts`).
- Produz:
  - `resumoDeContas(contas: ContaComCartao[], lancamentos: LancamentoDeConta[], transferencias: TransferenciaRegra[], hoje: DataISO): ResumoDeContas`,
    em que:
    - `ContaComCartao = ContaRegra & { limite?: number | null; dia_fechamento?: number | null; dia_vencimento?: number | null }`;
    - `LancamentoDeConta = LancamentoRegra & { parcela_total?: number | null }`;
    - `ResumoDeContas = { disponivel: number; saldos: Map<string, number>; resumos: Map<string, ResumoCartao | null>; faturasAbertas: number }`.
  - `resumoParaIA(d: DadosParaIA): ResumoParaIA` e `textoDoResumoParaIA(r: ResumoParaIA): string`, com estes tipos:

```ts
export interface ContaParaIA extends ContaComCartao { nome: string }
export interface LancamentoParaIA extends LancamentoDre { descricao?: string | null; parcela_total?: number | null }
export interface ObjetivoParaIA { titulo: string; valor_meta: number; valor_atual: number; prazo: string }
export interface DadosParaIA {
  modo: TipoPerfil; hoje: DataISO; mes: DataISO;
  contas: ContaParaIA[]; transferencias: TransferenciaRegra[]; lancamentos: LancamentoParaIA[];
  personalizadas: CategoriaPersonalizada[]; orcamentos: OrcamentoRegra[]; objetivos: ObjetivoParaIA[];
  /** true quando alguma tabela ou coluna nova ainda não existe no banco. */
  parcial: boolean;
}
export interface ResumoParaIA {
  modo: TipoPerfil; mes: DataISO; hoje: DataISO; parcial: boolean;
  saldoDisponivel: number;
  contas: { nome: string; saldo: number }[];
  cartoes: { nome: string; faturaAtual: number; faturaFechada: number; vencimentoAtual: DataISO }[];
  faturasAbertas: number;
  receber: Faixas; pagar: Faixas;
  resultadoPago: { receitas: number; despesas: number; resultado: number };
  gastosPorCategoria: { nome: string; valor: number; percentual: number }[];
  dre: { receitaBruta: number; lucroLiquido: number; margem: number | null; naoClassificado: number } | null;
  orcamento: { orcado: number; gasto: number; estourados: string[]; emAtencao: string[] } | null;
  objetivos: { titulo: string; progresso: number; situacao: SituacaoObjetivo; sugestaoMensal: number | null }[];
}
```

**Regras:**
- `contas` traz só contas ativas que não são cartão.
- `cartoes` traz só cartões ativos com fechamento e vencimento.
- `faturasAbertas` usa a mesma regra de `faturasAbertas` do front: fechada mais atual, cada uma com piso zero.
- `resultadoPago` é o do mês (`mes` até `fimDoMes(mes)`) por `resultadoDoPeriodo`.
- `gastosPorCategoria` usa as despesas pagas do mês, ordenadas da maior para a menor, no máximo 8 itens, com o nome
  de `nomeDaCategoria` (a personalizada pelo nome).
- `dre` só existe no empresarial: `montarDre(lancamentos, mes, personalizadas)`, com `margem` vinda de
  `percentualDaReceita(lucro, receita)`.
- `orcamento` só existe no pessoal e só quando há orçamentos ativos:
  - `estourados` traz o nível `estourado`, e `emAtencao` o nível `atencao`;
  - os nomes saem de `nomeDaCategoria`.
- `objetivos` só existe no pessoal (no empresarial, `[]`).

- [ ] **Passo 1: testes de `resumoDeContas`.**
  - Copie os cenários de `src/features/financeiro/resumo.test.ts` para `resumoDeContas.test.ts`, chamando a função
    nova.
  - Acrescente: `faturasAbertas` ignora cartão arquivado e cartão sem fechamento, e soma fechada mais atual com piso
    zero, como em "estorno maior que as compras não vira crédito".
  - Rode e veja falhar por função inexistente.
- [ ] **Passo 2: implemente `resumoDeContas`.**
  - Mova para lá a parte pura de `calcularResumo` e `faturasAbertas` (saldos, resumos de cartão e faturas).
  - `calcularResumo` e `faturasAbertas` do front passam a chamar a função nova; o retorno e os testes atuais do
    front não mudam.
  - Rode `npx --yes vitest@3.2.4 run supabase/functions/_shared/resumoDeContas.test.ts src/features/financeiro/resumo.test.ts`
    → tudo verde.
- [ ] **Passo 3: testes de `resumoParaIA`.** Fixture comum: conta corrente principal com saldo inicial de 1.000 em
  2026-12-01, cartão "Nubank" (fechamento 28, vencimento 5) e hoje = 2026-12-20. Cada caso traz os próprios
  lançamentos, salvo quando diz que reaproveita os do caso anterior. Casos:
  - `'sobrou no mês só conta pagos pela data'`: receita paga de 3.000 em 05/12, despesa paga de 1.200 em 10/12 e
    despesa pendente de 500 em 22/12 → `resultadoPago` igual a `{ receitas: 3000, despesas: 1200, resultado: 1800 }`.
  - `'compra no cartão não sai do saldo disponível, entra na fatura'`: os lançamentos do caso anterior mais uma
    despesa paga de 300 no Nubank em 15/12 → `saldoDisponivel` igual a 2.800 e `faturasAbertas` igual a 300.
  - `'empresarial usa o lucro da DRE com pendentes e competência'`: venda pendente de 2.000 com data 28/11 e
    competência dezembro, e despesa `aluguel` de 800 → `dre.receitaBruta` igual a 2.000, `dre.lucroLiquido` igual a
    1.200 e `dre.margem` igual a 60. No mesmo cenário pessoal, `dre` é `null`.
  - `'receita zero deixa a margem nula'`: só uma despesa no mês → `dre.margem` é `null`.
  - `'orçamento separa estourado e atenção pelo nome'`: orçamento de `alimentacao` 500 com 600 gastos e de
    `transporte` 200 com 170 → `estourados` igual a `['Alimentação']` e `emAtencao` igual a `['Transporte']`.
  - `'gastos por categoria usam o nome da personalizada'`: despesa com `categoria_personalizada` "Ração" → o item
    tem `nome` "Ração".
  - `'texto do resumo não tem NaN nem Infinity'`: `textoDoResumoParaIA` dos cenários acima não contém `NaN`,
    `Infinity` nem `undefined`, e margem nula aparece como `—`.
  - `'texto avisa dados parciais'`: com `parcial: true`, o texto contém
    "Alguns dados novos ainda não estão disponíveis".
- [ ] **Passo 4: implemente `resumoParaIA` e `textoDoResumoParaIA`.**
  - O texto tem uma linha por indicador, com rótulos do modo:
    - pessoal: "Saldo em contas", "Faturas abertas", "Sobrou no mês" e "Gastos por categoria";
    - empresarial: "Saldo em caixa", "Receita bruta (DRE)", "Lucro do mês (DRE)", "A receber em 30 dias" e
      "A pagar em 30 dias".
  - Valores com `formatarBRL`, e percentuais com 1 casa e vírgula.
  - Rode o teste → verde.
- [ ] **Passo 5: rode `npm run typecheck && npm test` → verde.**
- [ ] **Passo 6: dois commits.**
  - `refactor(financeiro): saldo de contas e faturas numa regra compartilhada com as functions`;
  - `feat(ia): resumo financeiro para a IA a partir da regra única`.

### Task 2: Assistente na regra única

**Arquivos:**
- Criar: `supabase/functions/_shared/assistente.ts` e `assistente.test.ts`
- Criar: `supabase/functions/_shared/consultasIA.ts`
- Modificar: `supabase/functions/ai-agent/contexto.ts`, `prompt.ts`, `ferramentas.ts` e `index.ts`
- Modificar: `src/features/financeiro/modelo.ts` (`formaPagamentoPadrao` passa a vir de `_shared/assistente.ts`)
- Modificar: `src/features/ia/FinancyAIChat.tsx`

**Interfaces:**
- Consome: `resumoParaIA`, `textoDoResumoParaIA` e os tipos da Tarefa 1; `categoriasDo` e `categoriaDoCatalogo`
  (`categorias.ts`); `normalizarNome` (`contatos.ts`); `lancamentosDoPeriodo` (`consultas.ts`); `dreDosMeses`
  (`dre.ts`).
- Produz:
  - em `_shared/assistente.ts`:
    - `formaPagamentoPadrao(conta: { tipo: TipoConta } | null): string`, com os mesmos valores de hoje
      (`cartao_credito`, `dinheiro`, `pix`);
    - `categoriaParaGravar(texto: string | undefined, modo: TipoPerfil, tipo: TipoLancamento, personalizadas: CategoriaPersonalizada[]): { categoria: string; categoria_personalizada: string | null }`;
    - `contaPeloNome(nome: string, contas: { id: string; nome: string; tipo: TipoConta; arquivada?: boolean }[]): { ok: true; id: string; tipo: TipoConta } | { ok: false; erro: string }`;
    - `lancamentoDoAssistente(args: Record<string, unknown>, ctx: ContextoDoRegistro): { ok: true; linha: Record<string, unknown> } | { ok: false; erro: string }`,
      com `ContextoDoRegistro = { modo: TipoPerfil; tipo: TipoLancamento; hoje: DataISO; userId: string; dashboardId: string; contas: ...; personalizadas: CategoriaPersonalizada[] }`.
  - em `_shared/consultasIA.ts`:
    - `dadosParaIA(supabase, userId: string, dashboardId: string, modo: TipoPerfil, mes: DataISO, hoje: DataISO): Promise<DadosParaIA>`;
    - `perfilDoUsuario(supabase, userId: string, dashboardId: string | null): Promise<{ dashboardId: string; modo: TipoPerfil }>`.

**Regras:**
- **`categoriaParaGravar`:**
  1. procura o slug do catálogo do perfil e do tipo;
  2. senão, o nome do catálogo (comparação por `normalizarNome`);
  3. senão, uma personalizada do tipo ou `ambos` pelo nome, que grava `categoria: 'outros'` e
     `categoria_personalizada` com o nome dela, como o formulário;
  4. senão, `outros`.
- **`contaPeloNome`:**
  - compara por `normalizarNome` só com contas não arquivadas: primeiro igualdade, depois "contém" com uma única
    conta;
  - sem achar, devolve o erro `Não achei a conta "<nome>". Contas deste perfil: <nomes separados por vírgula>.`
- **`lancamentoDoAssistente`:**
  - descrição obrigatória (até 200 caracteres);
  - valor positivo até 1 bilhão, arredondado;
  - data ISO, padrão hoje;
  - a conta vem de `args.conta` (sem ela, `conta_id` não vai e o gatilho põe a principal);
  - status: no cartão, `paga`; fora dele, `pendente` se a data é depois de hoje, senão `paga`;
  - `forma_pagamento` vem do argumento ou de `formaPagamentoPadrao(conta)`;
  - `origem: 'assistente'`;
  - `cliente` ou `fornecedor` vem do argumento.
- **`dadosParaIA`:**
  - lê `contas_financeiras`, `transferencias`, receitas e despesas de todo o período (`lancamentosDoPeriodo` de
    1900-01-01 a 2999-12-31) com as colunas da regra (`id`, `valor`, `status`, `data`, `data_pagamento`,
    `competencia`, `conta_id`, `categoria`, `categoria_personalizada`, `descricao`, `parcela_total`, `vinculo_id`) e
    `categorias_personalizadas` do perfil;
  - no pessoal, lê também `orcamentos` ativos e `metas`;
  - tabela ou coluna ausente (`42P01`, `PGRST205`, `42703`, `PGRST204`) vira lista vazia com `parcial: true`;
  - outro erro sobe.
- **`perfilDoUsuario`:**
  - com `dashboardId`, confere o dono e lê o `type`;
  - sem ele, usa `get_user_main_dashboard`;
  - o modo é `personal` ou `business` pelo `type` gravado.

- [ ] **Passo 1: testes de `assistente.test.ts`.**
  - `'categoria pelo slug, pelo nome do catálogo e pela personalizada'`:
    - pessoal, despesa: "alimentacao" → `alimentacao`; "Alimentação" → `alimentacao`;
    - "Ração", com a personalizada "Ração" do tipo `despesa`, → `{ categoria: 'outros', categoria_personalizada: 'Ração' }`;
    - "foguete" → `outros`.
  - `'categoria do outro perfil vira outros'`: "marketing" numa despesa pessoal → `outros`.
  - `'conta pelo nome, sem confundir'`:
    - contas "Nubank" (cartão), "Conta Itaú" e "Itaú Poupança";
    - "nubank" → Nubank; "conta itau" → Conta Itaú;
    - "itau" → erro, por ser ambíguo, listando as três;
    - "Inter" → erro com o texto exato da regra;
    - conta arquivada não é achada.
  - `'compra no cartão é paga e com forma cartao_credito'`: `{ descricao: 'Mercado', valor: '120', conta: 'Nubank' }`
    → `status: 'paga'`, `forma_pagamento: 'cartao_credito'` e `origem: 'assistente'`.
  - `'data futura fora do cartão vira pendente'`: data hoje + 3 → `status: 'pendente'`.
  - `'sem conta não manda conta_id'`: a linha não tem a chave `conta_id`.
  - `'valor inválido explica'`: valor "abc", `-5` ou `0` → `ok: false` com "O valor precisa ser um número positivo."
- [ ] **Passo 2: implemente `_shared/assistente.ts`** e troque a definição de `formaPagamentoPadrao` do front por
  uma reexportação. Rode os testes da Tarefa 2 e o `npm test` → verde.
- [ ] **Passo 3: implemente `_shared/consultasIA.ts`** e troque `contexto.ts` para montar o contexto com
  `perfilDoUsuario` → `dadosParaIA` → `resumoParaIA`.
  - O contexto guardado em `ai_context_cache` ganha `versao: 2`.
  - Entrada sem `versao: 2` é ignorada e recalculada.
  - Saem `impostos`, `gastosEquipe`, `gastosEquipeForaDasDespesas` e `membrosEquipe`.
- [ ] **Passo 4: reescreva `prompt.ts`.**
  - O bloco de dados é o `textoDoResumoParaIA`.
  - As categorias sugeridas saem de `categoriasDo(modo, tipo)` (slug e nome), mais os nomes das personalizadas.
  - Instruções novas:
    - "Para gastos no cartão, informe a conta pelo nome";
    - "Pendente é conta a pagar ou a receber";
    - "O lucro do empresarial é o da DRE (competência)";
    - "O 'sobrou no mês' do pessoal conta só o que foi pago".
  - Saem a linha da folha e o bloco "IMPOSTOS E TAXAS".
- [ ] **Passo 5: reescreva `ferramentas.ts`.**
  - **Registrar:** `register_expense` e `register_revenue` ganham o argumento opcional `conta` ("nome da conta ou
    do cartão") e passam por `lancamentoDoAssistente`. Um erro volta como `{ success: false, error }` para o modelo
    perguntar.
  - **`query_financial_data`:**
    - `saldo` e `contas` (novo): saldo disponível, contas e cartões do resumo;
    - `a_pagar_receber` (novo): faixas e as 10 pendências mais próximas;
    - `receitas` e `despesas`: totais pagos e pendentes, separados, pela data no período;
    - `lucro`: no pessoal, o resultado pago do período; no empresarial, a soma do lucro líquido de `dreDosMeses`
      das competências do período;
    - `por_categoria`: despesas pagas por nome;
    - `impostos`: despesas `impostos` (empresarial) ou `impostos-taxas` (pessoal) no período, pagas e pendentes;
    - `metas`: objetivos com progresso, situação e sugestão mensal;
    - `todas_transacoes` e `por_periodo`: listagem atual, mais `status`.
  - **`delete_transaction`:** lançamento com `vinculo_id` não é excluído e devolve
    "É uma retirada do sócio: exclua pela tela de Lançamentos, que apaga os dois lados."
- [ ] **Passo 6: ajuste `index.ts`.**
  - Usa `perfilDoUsuario`.
  - O modo do prompt vem dele, e `dashboardType` do corpo passa a ser ignorado.
  - O contrato do corpo e da resposta não muda.
- [ ] **Passo 7: no `FinancyAIChat.tsx`:**
  - depois de um `tool_results` com sucesso, invalide as consultas do React Query de lançamentos (`['lancamentos']`)
    e de contatos (`['contatos']`);
  - tire o evento `financial-data-changed` se não houver mais quem o ouça;
  - sugestões do empresarial: troque "Quais impostos estão pendentes?" por "Quanto tenho a pagar esta semana?";
  - sugestões do pessoal: troque "Qual meu saldo atual?" por "Quanto sobrou este mês?".
- [ ] **Passo 8:** rode `scripts/deno/checar-functions.sh ai-agent ai-financial-insights` e
  `npm run typecheck && npm run lint && npm test` → verde.
- [ ] **Passo 9: commits.**
  - `feat(ia): assistente grava com origem, conta e categoria do perfil`;
  - `feat(ia): contexto e consultas do assistente na regra única`;
  - `fix(ia): atualizar as telas depois que o assistente grava`.

### Task 3: Resumo do mês (IA avançada)

**Arquivos:**
- Modificar: `supabase/functions/_shared/assinatura.ts` (`recursoLiberado`) e `assinatura.test.ts`
- Modificar: `supabase/functions/_shared/acesso.ts` (`exigirRecurso`)
- Modificar: `supabase/functions/ai-financial-insights/index.ts`
- Criar: `src/features/ia/ResumoDoMes.tsx`, `src/features/ia/resumoDoMes.ts` e `resumoDoMes.test.ts`
- Modificar: `src/features/inicio/InicioPage.tsx`
- Apagar: `src/features/ia/InteligenciaFinanceiraIA.tsx` (sem uso)

**Interfaces:**
- Consome: `perfilDoUsuario`, `dadosParaIA`, `resumoParaIA` e `textoDoResumoParaIA` (Tarefas 1 e 2); `temRecurso`
  e `assinaturaAtiva` (`assinatura.ts`); `FAMILIAS` (`planos.ts`).
- Produz:
  - `recursoLiberado(linha, assinante, recurso: Recurso): boolean` (assinatura ativa e recurso no plano);
  - `exigirRecurso(supabase, userId, recurso): Promise<void>`, que lança 402 `ASSINATURA_INATIVA` sem assinatura e
    403 `RECURSO_DO_PLANO` com a mensagem "Este recurso não faz parte do seu plano." quando o plano não tem o recurso;
  - no front:
    - `mesDoResumo(opcao: 'atual' | 'anterior', hoje: string): string`;
    - `situacaoDoErro(codigo: string | undefined): 'bloqueado' | 'limite' | 'erro'`;
    - `planosComRecurso(recurso: Recurso): string[]` (nomes das famílias do catálogo).

- [ ] **Passo 1: testes.**
  - `assinatura.test.ts`, `'recurso só com assinatura ativa e no plano'`: Pessoal ativo sem `ia_avancada` → false;
    Pessoal Plus ativo → true; Pessoal Plus expirado → false; plano antigo `business_plus_monthly` → true (recurso
    extra).
  - `resumoDoMes.test.ts`:
    - `mesDoResumo('anterior', '2027-01-10')` → `'2026-12-01'`;
    - `situacaoDoErro('RECURSO_DO_PLANO')` → `'bloqueado'`, `situacaoDoErro('LIMITE_ATINGIDO')` → `'limite'`;
    - `planosComRecurso('ia_avancada')` → `['Pessoal Plus', 'Empresa Pro']`.
  - Rode e veja falhar.
- [ ] **Passo 2: implemente `recursoLiberado`, `exigirRecurso` e as funções do front.** Rode → verde.
- [ ] **Passo 3: reescreva `ai-financial-insights/index.ts`.** A ordem é:
  1. `usuarioDaRequisicao`;
  2. `exigirRecurso(..., 'ia_avancada')`;
  3. `perfilDoUsuario`;
  4. o mês: `mes` do corpo, se for `AAAA-MM-01`; senão, `mes-passado` dá o mês anterior e qualquer outro filtro, o
     mês atual;
  5. `dadosParaIA` → `resumoParaIA`;
  6. o cache, com chave `resumo_<dashboardId>_<mes>_<hash do JSON do resumo>`;
  7. só então `consumirLimite('ai_insights', 40)` e a IA.

  O `metrics` da resposta passa a ser o próprio `ResumoParaIA`, que nada no front lê hoje. Prompts:
  - pessoal: consultor de finanças pessoais, de 3 a 4 itens sobre "sobrou no mês", orçamento, faturas e objetivos;
  - empresarial: consultor de pequena empresa, de 3 a 4 itens sobre lucro e margem da DRE, caixa, a receber e a
    pagar.

  Os dois proíbem inventar número fora do resumo. O formato JSON e `insightsValidos` não mudam.
- [ ] **Passo 4: crie `ResumoDoMes.tsx`, um cartão com título "Resumo do mês".**
  - **Sem `temRecurso('ia_avancada')`:**
    - texto "O resumo do mês com IA faz parte dos planos " seguido de `planosComRecurso` unidos por " e ", mais um
      ponto final;
    - link-botão "Ver planos" para `/assinatura`.
  - **Com o recurso:**
    - seletor "Este mês" / "Mês passado";
    - botão "Gerar resumo", com "Gerando o resumo…" e `aria-busy` durante a chamada;
    - lista de até 6 itens, com ícone e rótulo do tipo, título, descrição e ação;
    - rodapé "Feito por IA com os números do app. Confira antes de decidir.";
    - botão "Gerar de novo", que envia `forceRefresh`.
  - **Erros:**
    - `bloqueado` mostra o estado sem recurso;
    - `limite` mostra "Você já gerou muitos resumos hoje. Tente de novo amanhã.";
    - o resto usa a mensagem de `erroDaFunction`.
  - A região de resultado tem `aria-live="polite"`.
- [ ] **Passo 5:** ponha `<ResumoDoMes />` no fim do Início pessoal e do empresarial (`InicioPage.tsx`) e apague
  `InteligenciaFinanceiraIA.tsx`.
- [ ] **Passo 6: capturas.**
  - Rotas: `/`, nos dois perfis, claro/escuro, desktop/celular.
  - Rode uma vez com uma assinatura sem `ia_avancada` (veja `scripts/ui/fixtures.mjs`) e uma com.
  - Olhe o cartão nos dois estados.
- [ ] **Passo 7:** rode `scripts/deno/checar-functions.sh ai-financial-insights` e o front completo → verde,
  conferindo o tamanho do chunk.
- [ ] **Passo 8: commits.**
  - `feat(assinatura): exigir o recurso do plano nas functions`;
  - `feat(ia): resumo do mês na regra única, só com IA avançada`;
  - `feat(inicio): cartão do resumo do mês com IA`.

### Task 4: Descrição do produto e suporte

**Arquivos:**
- Criar: `supabase/functions/_shared/produto.ts` e `produto.test.ts`
- Modificar: `supabase/functions/support-agent/index.ts`

**Interfaces:**
- Consome: `MENU_POR_MODO`, `MENU_CONTA` e `MENU_ITEMS` (`src/app/rotas.ts`, só no teste); `resumoDosPlanos`
  (`planos.ts`).
- Produz:
  - `SECOES_DO_PRODUTO: readonly SecaoDoProduto[]`, com
    `SecaoDoProduto = { id: string; nome: string; nomePessoal?: string; modos: ('personal' | 'business')[]; resumo: string }`;
  - `secoesDoModo(modo): { id: string; nome: string; resumo: string }[]`, na ordem do menu e com o nome do modo;
  - `visaoGeralDoProduto(): string`.

**Conteúdo:**
- Os `id` são os de `rotas.ts`.
- Cada `resumo` diz, em até 2 frases, o que a tela faz hoje (ver spec §7, §8, §9):
  - Lançamentos traz entradas e gastos juntos, a receber e a pagar, marcar como pago e importar extrato;
  - Contas e cartões traz saldos, faturas, transferir e pagar fatura;
  - Orçamento traz o limite por categoria, com avisos em 80% e 100%;
  - Objetivos traz aportes e resgates;
  - Relatórios traz gastos por categoria, entradas × gastos e orçado × realizado;
  - Fluxo de caixa traz diário, mensal e projeção de 30/60/90 dias;
  - DRE traz a DRE por competência, com o pacote do contador nos planos com o recurso;
  - Impostos traz o perfil fiscal, DAS, teto do MEI, Fator R, calendário e simulador da reforma, sempre como
    estimativa;
  - Cadastros traz clientes, fornecedores e a Folha;
  - Assistente traz perguntas e lançamentos por mensagem;
  - Configurações traz as categorias.
- `visaoGeralDoProduto()` junta:
  - "Modo pessoal" e "Modo empresarial", cada um com suas seções;
  - "Em todos os modos": lançamento rápido por texto ou foto, WhatsApp ("lance por texto, áudio ou foto"), alertas
    no sino, troca de perfil no topo;
  - as regras da assinatura que hoje estão no `support-agent` (sem plano gratuito; páginas liberadas sem
    assinatura; planos por `resumoDosPlanos`; atendimento humano);
  - a frase "Não invente funcionalidades, preços ou prazos que não estejam neste texto."

- [ ] **Passo 1: testes de `produto.test.ts`.**
  - `'cada item do menu de cada modo tem descrição, com o nome do menu'`: para `personal` e `business`, os `id` de
    `secoesDoModo` são exatamente `MENU_POR_MODO[modo]` seguido de `MENU_CONTA`, e cada `nome` é o rótulo de
    `MENU_ITEMS` (`labelPessoal` no pessoal).
  - `'não cita tela que saiu'`: nenhum `resumo` nem `visaoGeralDoProduto()` contém "Fechamento", "Equipe",
    "Impostos e Taxas", "Painel", "Receitas e Despesas", "Metas" (fora do `id`) ou "ilimitad".
  - `'visão geral traz os planos do catálogo'`: `visaoGeralDoProduto()` contém o nome de cada família de `FAMILIAS`.
  - Rode e veja falhar.
- [ ] **Passo 2: implemente `produto.ts`** e troque a constante `VISAO_GERAL` do `support-agent` por
  `visaoGeralDoProduto()`. Rode o teste e `scripts/deno/checar-functions.sh support-agent` → verde.
- [ ] **Passo 3: commit** `feat(suporte): descrever o produto pelos menus novos de cada modo`.

### Task 5: Central de Ajuda

**Arquivos:**
- Criar: `src/features/suporte/conteudoAjuda.ts` e `conteudoAjuda.test.ts`
- Criar: `src/shared/lib/produto.ts` (reexporta `_shared/produto.ts`)
- Modificar: `src/features/suporte/Ajuda.tsx`

**Interfaces:**
- Consome: `secoesDoModo` (Tarefa 4), reexportado em `src/shared/lib/produto.ts`; `useUserContext` (modo atual);
  `useProductTour`.
- Produz:
  - `perguntasDoModo(modo): { pergunta: string; resposta: string }[]`;
  - `guiasDoModo(modo): { id: string; titulo: string; passos: string[] }[]`.

**Conteúdo:**
- **Perguntas comuns aos dois modos** (respostas curtas, com os nomes dos menus do modo):
  - como lançar (formulário, lançamento rápido e WhatsApp);
  - conta a pagar e marcar como pago;
  - cartão e fatura;
  - importar extrato OFX/CSV;
  - categorias em Configurações;
  - trocar de perfil;
  - assinatura e o que fica liberado sem ela;
  - usar no celular.
- **Só do pessoal:** orçamento, objetivos e aportes, "sobrou no mês".
- **Só do empresarial:** fluxo de caixa × DRE (caixa × competência), clientes e fornecedores, Folha e retirada do
  sócio, impostos como estimativa.
- **Guias** (de 3 a 6 passos cada):
  - pessoal: "Primeiros passos", "Orçamento do mês" e "Contas e cartões";
  - empresarial: "Primeiros passos", "Fluxo de caixa e DRE" e "Impostos da empresa".
- Sem a seção "Impostos" no pessoal, sem Fechamento e sem Relatórios no empresarial.

- [ ] **Passo 1: testes de `conteudoAjuda.test.ts`.**
  - `'nenhum texto cita tela fora do menu do modo'`:
    - no pessoal não aparece "Fluxo de caixa", "DRE", "Cadastros" nem "Impostos";
    - no empresarial não aparece "Orçamento", "Objetivos" nem "Relatórios";
    - em nenhum aparece "Fechamento", "Equipe", "Receitas e Despesas" nem "Impostos e Taxas".
  - `'cada guia tem de 3 a 6 passos e título único'`.
  - Rode e veja falhar.
- [ ] **Passo 2: implemente `conteudoAjuda.ts`.**
- [ ] **Passo 3: reescreva `Ajuda.tsx` sem mudar o visual dos cartões.**
  - Mostra as perguntas e os guias do modo atual.
  - Os cartões "O que tem em cada tela" usam `secoesDoModo`.
  - O botão do tour inicia o tour geral (`startTour('general')`) na própria página, sem navegar.
  - O PDF de cada guia carrega o jsPDF só no clique (`await import('jspdf')`), sem o import estático, e escreve o
    título e os passos do guia.
- [ ] **Passo 4: capturas** de `/ajuda` nos dois perfis, claro/escuro, desktop/celular. Baixe um guia e confira o PDF
  (texto do modo certo).
- [ ] **Passo 5:** front completo → verde.
- [ ] **Passo 6: commit** `feat(ajuda): perguntas e guias por modo com os menus novos`.

### Task 6: Tour reescrito

**Arquivos:**
- Modificar: `src/features/onboarding/tour/tourSteps.ts` e `tourSteps.test.ts`
- Modificar: `src/features/onboarding/tour/useProductTour.tsx` (só se o contexto mudar)
- Modificar: as páginas que ganham âncora e o botão "?" (`SectionTourTrigger`): `ContasPage.tsx`,
  `OrcamentoPage.tsx`, `FluxoDeCaixaPage.tsx`, `DrePage.tsx`, `ImpostosPage.tsx`, `CadastrosPage.tsx` e
  `AgentesIA.tsx`; o Início empresarial (`InicioPage.tsx`)

**Interfaces:**
- Consome: `MENU_POR_MODO` e `MENU_CONTA` (`rotas.ts`); `planosComRecurso` (Tarefa 3).
- Produz:
  - `TourId = 'general' | 'dashboard' | 'lancamentos' | 'contas' | 'orcamento' | 'metas' | 'relatorios' | 'fluxo-caixa' | 'dre' | 'impostos' | 'cadastros' | 'categorias' | 'agentes-ia'`;
  - `BUSINESS_ONLY_TOURS = ['fluxo-caixa', 'dre', 'impostos', 'cadastros']`;
  - `PERSONAL_ONLY_TOURS = ['orcamento', 'metas', 'relatorios']`;
  - `ANCORAS_DO_TOUR: Record<Exclude<TourId, 'general'>, { arquivo: string; ancoras: string[] }>`.

**Regras:**
- **Tour geral:**
  - um passo por item do menu do modo (o `secao` é o id) e passos para o seletor de perfil, o "+ Lançar", a
    assinatura e as configurações;
  - no celular: menu, barra inferior (com Orçamento no pessoal e Fluxo no empresarial) e tema;
  - cada texto com título de até 5 palavras e conteúdo de até 2 frases, com o nome do menu do modo.
- **Tours de seção:**
  - podem ter passos diferentes por modo. O `dashboard` empresarial fala de caixa, a receber e a pagar, lucro da
    DRE, fluxo projetado e vencimentos; o pessoal, do lançamento rápido, "Sobrou no mês" e próximas contas;
  - saem os tours `equipe` e `fechamento`;
  - o `impostos` fala da tela nova (perfil fiscal, ferramentas e selo de estimativa).
- **Aviso de upgrade do passo da IA:** quando o plano não tem `ia_avancada`, o texto diz
  "O resumo do mês com IA faz parte dos planos …", com os nomes de `planosComRecurso`. Sai o texto do "plano Pro ou
  superior".

- [ ] **Passo 1: testes de `tourSteps.test.ts`.**
  - `'tour geral cobre exatamente o menu de cada modo'`: no desktop, o conjunto dos `secao` dos passos (o id do
    alvo `nav-<id>` conta como `secao`) é exatamente os ids de `MENU_POR_MODO[modo]` mais `assinatura` e
    `configuracoes`, nos dois modos.
  - `'cada âncora de tour de seção existe na página'`: para cada entrada de `ANCORAS_DO_TOUR`, ler o `arquivo` com
    `fs` e encontrar `data-tutorial="<ancora>"`; os `target` dos passos de seção estão todos em `ancoras`.
  - `'nenhum texto cita tela que saiu'`: nenhum passo contém "Fechamento", "Equipe", "painel básico",
    "Impostos e Taxas" nem "plano Pro".
  - `'tour só do empresarial não abre no pessoal'`: `getTourSteps('dre', false, { modo: 'personal' })` → `[]`, e o
    inverso para `orcamento`.
  - `'aviso de upgrade nomeia os planos do catálogo'`: com `hasAdvancedIA: false`, o passo `g-ia` contém
    "Pessoal Plus" e "Empresa Pro".
  - Rode e veja falhar.
- [ ] **Passo 2: reescreva `tourSteps.ts`** e acrescente as âncoras `data-tutorial` e o `SectionTourTrigger` ao lado
  do título de cada página listada. Rode o teste → verde.
- [ ] **Passo 3: capturas.**
  - Rode `CAPTURAS_CLIQUE` no "?" de `/fluxo-caixa`, `/dre` e `/orcamento`, e no tour geral pelo botão da Ajuda.
  - Faça nos dois perfis, desktop e celular.
  - Confira o balão apontando para o alvo certo.
- [ ] **Passo 4:** front completo → verde.
- [ ] **Passo 5: commit** `feat(tour): tours geral e de seção para os menus novos de cada modo`.

### Task 7: Contraste AA e logo do onboarding

**Arquivos:**
- Criar: `src/shared/lib/contraste.ts` e `contraste.test.ts`
- Modificar: `src/index.css`
- Modificar: os arquivos que usam `text-success` ou `text-green-500` como cor de texto (`grep -rn "text-success\b\|text-green-500" src`)
- Modificar: `src/features/onboarding/OnboardingFlow.tsx`

**Interfaces:**
- Produz:
  - `razaoDeContraste(a: string, b: string): number`, com cores no formato dos tokens (`'142 76% 29%'`);
  - `tokensDoCss(css: string, tema: 'claro' | 'escuro'): Record<string, string>`.

**Valores:**
- **Tema claro:**
  - `--primary`, `--ring` e `--sidebar-primary` passam a `142 76% 29%`;
  - `--destructive` passa a `0 72% 50%`.
- **Tema escuro:**
  - os tokens de fundo não mudam;
  - tokens novos: `--primary-texto: 142 70% 45%` e `--destructive-texto: 0 72% 60%`;
  - regras fora de `@layer`, depois dos utilitários: `.dark .text-primary { color: hsl(var(--primary-texto)); }` e
    `.dark .text-destructive { color: hsl(var(--destructive-texto)); }`.
- **Texto verde de sucesso:** `text-success` e `text-green-500` usados como texto viram `text-green-700 dark:text-green-400`
  (o padrão que o app já usa). `bg-success` não muda.
- **Logo do onboarding:** passa a seguir o tema como na barra lateral, com `financy-logo-light.png` no claro e
  `financy-logo-new-dark.png` no escuro, por `useTheme().resolvedTheme`.

- [ ] **Passo 1: testes de `contraste.test.ts`.**
  - `'razão de contraste bate com a referência'`: preto × branco = 21, e `142 76% 36%` × `0 0% 100%` ≈ 3,35
    (2 casas).
  - `'pares do tema claro passam 4,5'`: lendo `src/index.css` com `tokensDoCss`:
    - `primary` × `primary-foreground`;
    - `primary` × `background`;
    - `destructive` × `destructive-foreground`;
    - `destructive` × `background`;
    - `muted-foreground` × `background`.
  - `'pares do tema escuro passam 4,5'`:
    - `primary` × `primary-foreground`;
    - `primary-texto` × `background`;
    - `destructive` × `destructive-foreground`;
    - `destructive-texto` × `background`;
    - `muted-foreground` × `background`.
  - `'matiz da marca não muda'`: `primary` tem matiz 142 nos dois temas.
  - Rode e veja falhar.
- [ ] **Passo 2: capturas de antes.**
  - Rotas `/`, `/lancamentos`, `/assinatura` e o onboarding (`CAPTURAS_ONBOARDING`).
  - Perfil pessoal, claro/escuro, desktop.
- [ ] **Passo 3: aplique os valores** e troque as classes e o logo. Rode o teste → verde.
- [ ] **Passo 4: capturas de depois**, iguais às de antes.
  - Compare as duas lado a lado: só a luminosidade do verde e do vermelho muda no claro.
  - No escuro, só o texto verde e vermelho fica mais claro.
  - O logo aparece no onboarding claro.
- [ ] **Passo 5:** front completo → verde.
- [ ] **Passo 6: commits.**
  - `fix(acessibilidade): contraste AA do verde e do vermelho sem mudar o matiz da marca`;
  - `fix(onboarding): logo conforme o tema`.

### Task 8: Oferta e ajustes pequenos de acessibilidade

**Arquivos:**
- Modificar: `src/features/configuracoes/Configuracoes.tsx`
- Modificar: `src/app/navegacao/` (barra inferior)
- Modificar: `src/features/impostos/ferramentas/TetoMei.tsx` e `supabase/functions/_shared/alertas.ts`
- Criar ou modificar: o teste das rotas de redirecionamento (`src/app/rotas.test.ts` ou o teste existente de `App.tsx`)
- Modificar: `supabase/functions/_shared/cakto.ts` e `cakto.test.ts`

**Itens:**
1. **Configurações › "Limites do plano":**
   - saem "Receitas e despesas: Ilimitadas" e "Metas: Ilimitadas";
   - entram os perfis pessoais e as empresas do plano (`limitesPerfis`) e, para cada recurso do catálogo
     (`ia_avancada`, `exportacao_contador`), "incluído" ou "não incluído", com o nome do recurso do catálogo;
   - sem assinatura: "Exige assinatura".
2. **Barra inferior:** o item com rótulo curto ("Fluxo") ganha `aria-label` com o nome completo do menu
   ("Fluxo de caixa").
3. **Tolerância do teto do MEI:** o percentual no `TetoMei.tsx` e no título do alerta sai de uma função única
   `formatarTolerancia(tolerancia: number): string` em `_shared/alertas.ts` (1 casa, sem `,0`). 0,2 dá "20%" e
   0,255 dá "25,5%".
4. **Redirecionamentos** (o Vitest roda em `node`, sem render de componente):
   - os redirecionamentos fixos passam para a tabela
     `REDIRECIONAMENTOS: readonly { de: string; para: string }[]` em `src/app/rotas.ts`, e o `App.tsx` monta as
     `<Route … element={<Navigate replace />}>` a partir dela. Entram `/receitas`, `/despesas`, `/equipe`,
     `/fechamento` e `/categorias` → `/configuracoes#categorias`; o arquivo `CategoriasPage.tsx` sai se ficar sem
     uso;
   - o destino de `/relatorios` vem de `destinoDeRelatorios(modo: Modo): string | null` (`'/dre'` no empresarial,
     `null` no pessoal), usado pelo `RelatoriosPage.tsx`;
   - os testes cobrem a tabela (os cinco pares) e as duas saídas da função.
5. **Apelido do plano:** confira em `cakto.ts` o apelido `pessoal_mais_annual` (achado da fase 1). Se faltar,
   acrescente-o, com teste que o identifica como o mesmo plano de `pessoal_mais_anual`.

- [ ] **Passo 1:** escreva os testes dos itens 3, 4 e 5 (`'tolerância com uma casa e sem ,0'`, os quatro
  redirecionamentos e o apelido) e veja falhar o que estiver em aberto.
- [ ] **Passo 2:** implemente os cinco itens. Rode os testes → verde.
- [ ] **Passo 3:** capturas de `/configuracoes` (os dois perfis, claro) e da barra inferior do empresarial no celular.
- [ ] **Passo 4:** front completo e `scripts/deno/checar-functions.sh cakto-webhook` → verde.
- [ ] **Passo 5: commits, um por item que mudou código.**
  - `fix(configuracoes): limites do plano pelo catálogo, sem "ilimitado"`;
  - `fix(navegacao): nome completo no rótulo curto da barra inferior`;
  - `fix(impostos): mesma tolerância do teto do MEI na tela e no alerta`;
  - `test(rotas): redirecionamentos das telas que saíram`;
  - `fix(cakto): reconhecer o apelido anual do Pessoal Plus`.

### Task 9: D-02, o pagamento da assinatura deixa de virar receita do cliente

**Arquivos:**
- Criar: `supabase/functions/_shared/pagamentoCakto.ts` e `pagamentoCakto.test.ts`
- Modificar: `supabase/functions/cakto-webhook/index.ts`
- Modificar: `docs/ARQUITETURA-ALVO.md` (D-02 implementado)

**Interfaces:**
- Produz `processarPagamentoAprovado(portas: PortasDoPagamento, chave: string): Promise<'processado' | 'repetido'>`,
  com:

```ts
export interface PortasDoPagamento {
  jaProcessado(chave: string): Promise<boolean>;        // payment_notifications OU receita antiga com cakto_transaction_id
  reivindicar(chave: string): Promise<'ok' | 'conflito'>; // insert em payment_notifications com processed: true
  atualizarAssinatura(): Promise<void>;                 // upsert em user_subscriptions (lança em erro)
  efeitosSecundarios(): Promise<void>;                  // subscribers e agenda do n8n (nunca lança)
  liberar(chave: string): Promise<void>;                // apaga a reivindicação
  avisar(chave: string): Promise<void>;                 // processed: false → o front mostra "pagamento confirmado"
}
```

**Fluxo:**
1. `jaProcessado` → `'repetido'`.
2. `reivindicar`; um conflito → `'repetido'`.
3. `atualizarAssinatura`:
   - se lançar, chama `liberar` e relança o erro original (o webhook responde 500 e a Cakto reenvia);
   - se `liberar` também falhar, registra `cakto.reivindicacao_presa` com nível `error` e relança o erro original.
4. `efeitosSecundarios`.
5. `avisar`: um erro só registra aviso.
6. `'processado'`.

**Webhook:**
- sai o insert em `receitas` e o `getMainDashboardId`, se ficar sem uso;
- o resto do fluxo, os logs e a resposta continuam iguais.

- [ ] **Passo 1: testes de `pagamentoCakto.test.ts`**, com dublês que registram as chamadas:
  - `'pagamento novo atualiza a assinatura e avisa depois'`: a ordem é reivindicar, atualizar, efeitos, avisar.
  - `'repetido não atualiza'`: com `jaProcessado` true, ou com `reivindicar` dando `'conflito'`, nenhuma chamada a
    `atualizarAssinatura`.
  - `'falha ao atualizar libera e relança'`: `atualizarAssinatura` lança → `liberar` é chamado com a chave e o erro
    original sobe; um segundo processamento com os mesmos dublês (agora sem falha) atualiza.
  - `'falha ao liberar não esconde o erro original'`.
  - `'aviso que falha não derruba o pagamento'`: `avisar` lança → retorna `'processado'`.
  - Rode e veja falhar.
- [ ] **Passo 2:** implemente `pagamentoCakto.ts` e ligue o `cakto-webhook` a ele.
  - `jaProcessado` continua consultando `payment_notifications` e as receitas antigas.
  - `reivindicar` usa insert (não upsert) e trata `23505` como conflito.
  - Rode o teste e `scripts/deno/checar-functions.sh cakto-webhook` → verde.
- [ ] **Passo 3:** confira no banco local que `payment_notifications.transaction_id` tem índice único (a reivindicação
  depende dele) e que o `service_role` pode apagar e atualizar a linha.
- [ ] **Passo 4:** atualize D-02 em `docs/ARQUITETURA-ALVO.md` para "implementado na fase 4". Registre lá que as receitas
  antigas ficam e que o botão para o cliente excluí-las não entrou.
- [ ] **Passo 5: commit** `feat(cakto): parar de gravar o pagamento como receita do cliente (D-02)`.

### Task 10: Banco antes da primeira publicação

**Arquivos:**
- Modificar, se o item estiver em aberto: as migrações `20261217*`, `20261222*` e `20261224*` correspondentes, e os
  testes de `scripts/db/testes/`

Para cada item abaixo, confirme se ainda está em aberto: cite a linha da migração ou o teste que prova. Se estiver,
corrija no próprio arquivo, com teste SQL que falha antes e passa depois. Todos vêm dos registros das fases
anteriores:

1. **Backfill da conta principal:** soma o saldo do onboarding em dois perfis `is_default` do mesmo usuário (fase 1,
   tarefa 5). Deve somar uma vez, no perfil padrão mais antigo (`DISTINCT ON (user_id)`).
2. **Backfill de aportes:** filtra o valor sem arredondar e insere arredondado (fase 2, M3-1). Use
   `round(valor, 2) BETWEEN 0.01 AND 99999999.99`, para um valor como 99.999.999,995 não abortar a migração.
3. **`legado_imposto_id`:** pode ser gravado por qualquer cliente, e o índice é global (fase 2, M4-1). Um usuário
   poderia "reservar" o id de imposto de outro. Só chamador privilegiado grava a coluna: um gatilho a zera no insert
   ou update do cliente, ou a unicidade passa a ser por usuário.
4. **`saldo_conta` NaN:** o onboarding o aceita pela RPC direta (fase 2, M11-5) e deve recusar com `22023`.
5. **Vínculo de contato:** um erro no bloco `EXCEPTION` durante um UPDATE zera um vínculo de contato válido (fase 3,
   M5-3). O vínculo existente deve ficar.
6. **Folha semanal ou quinzenal:** ao reprogramar, pode recriar uma ocorrência já paga com data igual ou posterior a
   hoje (fase 3, M6-4). Não pode haver duas ocorrências do mesmo membro na mesma data.

- [ ] **Passo 1:** para cada item, registre no relatório "em aberto" ou "já resolvido", com a evidência.
- [ ] **Passo 2:** corrija cada item em aberto, com teste no arquivo de testes da fase dele, e faça um commit por item:
  `fix(banco): <o que mudou>`.
- [ ] **Passo 3:** rode o banco do zero e a reaplicação das migrações editadas → só as 3 falhas antigas, testes SQL
  verdes e reaplicação sem erro.

### Task 11: Documentação

**Arquivos:**
- Criar: `docs/OPEN-FINANCE.md`
- Modificar: `docs/DOMINIO.md`, `docs/ARQUITETURA-ALVO.md`, `CLAUDE.md` e `README.md` (se descrever telas)

**Conteúdo:**
- **`docs/OPEN-FINANCE.md`:**
  - o que já existe: `conexoes_bancarias` (vazia), `transacoes_externas` com revisão, `provedor` e `id_externo`
    nas contas, importação OFX/CSV;
  - o comparativo de agregadores com os valores do spec §9.2 ("valores de referência de dezembro de 2026; confirme
    com o fornecedor");
  - a conta de equilíbrio (cerca de 170 assinantes com o adicional de R$ 14,90);
  - os requisitos: LGPD, consentimento, webhook de sync e secrets com falha fechada;
  - o passo a passo da integração: function de sync, mapeamento para `transacoes_externas`, mesma revisão da
    importação e adicional no catálogo;
  - o que não entra antes da contratação.
- **`docs/DOMINIO.md`:** as entidades e fluxos atuais:
  - contas e cartões, transferências, lançamentos com status, competência e origem;
  - orçamento, objetivos e aportes, contatos, perfil fiscal e parâmetros, Folha e retirada;
  - onboarding em 3 passos, Resumo do mês;
  - o D-02 aplicado.

  Tire o que descreve telas que saíram.
- **`docs/ARQUITETURA-ALVO.md`:**
  - o estado das fases (1 a 4 implementadas, deploy pendente);
  - a situação de cada D-xx (implementado, pendente ou recusado), com D-21 pendente.
- **`CLAUDE.md`:**
  - a lista de domínios em `src/features`;
  - as regras puras de `_shared` (incluindo `resumoDeContas`, `resumoIA`, `assistente`, `produto` e
    `pagamentoCakto`);
  - `scripts/ui/capturas.mjs` nos comandos;
  - a regra "migração já aplicada em produção nunca é editada", que depois do deploy vale para todas;
  - `_shared/produto.ts` como fonte do texto de suporte e ajuda;
  - o resto continua.

- [ ] **Passo 1:** escreva e atualize os documentos.
- [ ] **Passo 2:** confira que todo caminho de arquivo citado existe (`ls`) e que nenhum texto cita tela que saiu
  (`grep -n "Fechamento\|Equipe" docs/DOMINIO.md CLAUDE.md`, aceitando só a menção histórica explícita).
- [ ] **Passo 3: commits.**
  - `docs: base de Open Finance e comparativo de agregadores`;
  - `docs: domínio, arquitetura e CLAUDE.md depois da reestruturação`.

### Task 12: Guia de deploy, pré-checagem e prompt do Lovable

**Arquivos:**
- Criar: `docs/DEPLOY.md`, `docs/sql/pre-deploy.sql`, `docs/sql/pos-deploy.sql` e `docs/PROMPT-LOVABLE.md`

**Fontes:**
- spec §14 ("Deploy único no fim");
- as notas de deploy registradas em `.superpowers/sdd/2026-12-17-fase1-fundacao/progress.md`,
  `.superpowers/sdd/2026-12-22-fase2-modo-pessoal/progress.md` e
  `.superpowers/sdd/2026-12-24-fase3-modo-empresarial/progress.md`, e nos relatórios citados por elas (por exemplo, o
  item 3 dos "Pontos de atenção" de `task-4-report.md` da fase 2);
- a lista de secrets que cada function lê (`grep -rn "Deno.env.get\|variavel(" supabase/functions`).

**`docs/DEPLOY.md`, nesta ordem:**
1. **Antes:**
   - backup do banco;
   - rodar `docs/sql/pre-deploy.sql`, só leitura, em que cada consulta deve voltar 0 linhas. Inclui as categorias
     que apontam perfil de outro usuário, valores que quebrariam os CHECK novos, mais de um perfil padrão por
     usuário e o que mais as notas pedirem;
   - o que fazer se alguma voltar linhas.
2. **Secrets:**
   - `N8N_WEBHOOK_SECRET` novo e aleatório (`openssl rand -hex 32`);
   - conferir `CRON_SECRET_TOKEN` igual ao valor do Vault `cron_secret_token`;
   - a tabela de cada secret, com a function que usa e o efeito quando falta (falha fechada).
3. **Migrações:**
   - as 15, em ordem, pelo nome: as 5 de `20260927*` e as 10 de `20261217*`, `20261222*` e `20261224*`;
   - aplicar pelo SQL Editor ou por `supabase db push`;
   - o que cada uma faz numa linha;
   - depois, rodar `docs/sql/pos-deploy.sql`, que confere contas principais = perfis, 15 parâmetros fiscais, os
     gatilhos e as RPCs novas e os jobs do cron.
4. **Admin:** o SQL do papel `admin` para a conta dona, com o e-mail como parâmetro a preencher.
5. **Functions:**
   - `supabase functions deploy <nome>` para cada pasta de `supabase/functions` (menos `_shared`);
   - quais mudaram desde a `main`;
   - nenhuma é removida (D-03 pendente).
6. **Cakto:**
   - as 12 ofertas (o `chaveCakto` de cada plano do catálogo);
   - onde entra cada link (`checkoutUrl` em `_shared/planos.ts`, num commit), com o redeploy do front e do
     `cakto-webhook`;
   - a URL do webhook não muda.
7. **Merge e preview:**
   - merge do PR na `main`, quando o Lovable publica o front;
   - checklist no preview:
     - login;
     - os dois modos, cada tela do menu;
     - lançamento pelo WhatsApp aparecendo com "via WhatsApp";
     - evento de teste da Cakto;
     - o cron de recorrências;
     - o assistente respondendo o saldo igual ao Início;
     - o Resumo do mês num plano com e num sem IA avançada;
     - o download duplo do pacote do contador no Safari do iPhone.
8. **Depois:**
   - confirmar o DAS-MEI de 2027 e desmarcar "provisório";
   - rever as alíquotas provisórias da reforma a cada resolução do Senado.
9. **Reversão:**
   - os blocos `-- REVERSÃO:` das migrações, em ordem inversa;
   - o redeploy das functions a partir da `main` anterior ao merge.
10. **Notas das fases:** cada nota das três listas que ainda vale, em uma linha, como o upsert do n8n em
    `categorias` com o único antigo e as premissas de `SECURITY DEFINER`.

**`docs/PROMPT-LOVABLE.md`:** o texto para colar no chat do Lovable depois do merge.
- **Contexto:** a reestruturação foi feita fora do Lovable.
- **O que não tocar:** as regras invioláveis do `CLAUDE.md`, as migrações e os arquivos gerados.
- **Pedidos:**
  - regenerar `src/integrations/supabase/types.ts` a partir do banco já migrado;
  - conferir o build;
  - não "corrigir" erro editando migração;
  - relatar qualquer erro ao dono.
- **Checklist de telas:** o mesmo do preview.
- **Rota alternativa,** para quando o dono preferir que o agente do Lovable aplique as migrações: a lista ordenada,
  e a instrução de parar no primeiro erro.

- [ ] **Passo 1: escreva as duas consultas SQL.**
  - Rode `docs/sql/pre-deploy.sql` no banco local antes das migrações novas, para confirmar que é só leitura e que
    executa. Use um banco com as migrações até `20260927120400`.
  - Rode `docs/sql/pos-deploy.sql` depois de todas as migrações → sem erro e com o resultado esperado de cada
    consulta.
- [ ] **Passo 2:** escreva `docs/DEPLOY.md` e `docs/PROMPT-LOVABLE.md`.
  - Confira que a lista de migrações é exatamente a de `ls supabase/migrations | awk -F_ '$1>="20260927"'`.
  - Confira que a lista de functions é a das pastas.
- [ ] **Passo 3: commit** `docs: guia de deploy, checagens antes e depois e prompt do Lovable`.

### Task 13: Verificação, revisão final e push

- [ ] **Passo 1: verificação do zero.**
  - Front completo (com o tamanho do chunk), `scripts/deno/checar-functions.sh` sem argumentos, banco do zero e
    reaplicação das migrações editadas.
  - Capturas das rotas do menu dos dois modos, claro/escuro e desktop/celular, mais `/ajuda` e o onboarding.
  - Olhe as imagens.
- [ ] **Passo 2:** revisão final do branch (fase 4), uma rodada de correções e uma re-revisão com escopo.
- [ ] **Passo 3: push** em `claude/modest-maxwell-dra02s`.
  - Atualize a descrição do PR #3 com a fase 4: o que entrou, correções da revisão, verificação, foco de revisão →
    testes, e o deploy apontando para `docs/DEPLOY.md`.
  - Mantenha as seções das fases 1 a 3.
  - Acompanhe o CI.

### Task 14: Assinatura — D-11, D-12, D-13, D-17 e D-18 (adendo; executa antes da Task 12)

> Adendo da execução: o plano da fase 1 (linha 24) mandou estas cinco decisões, aprovadas no spec §15.6–15.10, para a
> fase 4, e este plano não as listou. Elas entram aqui, antes do guia de deploy, que precisa descrevê-las.

**Arquivos:**
- Modificar: `supabase/functions/_shared/assinatura.ts` e `assinatura.test.ts`
- Modificar: `supabase/functions/_shared/cakto.ts` e `cakto.test.ts`
- Modificar: `supabase/functions/cakto-webhook/index.ts` (`processSubscriptionStop`)
- Modificar: `supabase/functions/daily-transaction-reminder/index.ts`
- Modificar: `supabase/migrations/20261217120200_rpcs_limites_recorrencia_cron.sql` (não publicada) e
  `scripts/db/testes/20_paywall.sql`
- Modificar: `src/features/assinatura/useAssinatura.ts`, `src/features/assinatura/SubscriptionBanners.tsx`,
  `src/features/assinatura/Assinatura.tsx`
- Modificar: `docs/ARQUITETURA-ALVO.md` (D-11, D-12, D-13, D-17, D-18 → implementados na fase 4) e `docs/DOMINIO.md`

**Interfaces:**
- `_shared/assinatura.ts`:
  - `DIAS_DE_CARENCIA = 3`;
  - `LinhaAssinatura` ganha `cancelled_at?: string | null`;
  - `acessoAte(linha: LinhaAssinatura | null): Date | null` — `expires_at` mais 3 dias quando `cancelled_at` é nulo, ou
    o próprio `expires_at` quando há cancelamento; `null` sem expiração;
  - `assinaturaAtiva` passa a usar `acessoAte` (status `active`, tipo definido, `agora < acessoAte`);
  - `emCarencia(linha, agora): boolean` — ativa, sem cancelamento e `agora >= expires_at`;
  - `situacaoAssinatura` continua `'ativa'` durante a carência e no cancelamento agendado; depois do fim, status
    `active` com `cancelled_at` vira `'cancelada'` (não `'expirada'`).
- `_shared/cakto.ts`:
  - `efeitoDoCancelamento(evento: NormalizedCaktoPayload, expiraEm: string | null, agora: Date)` →
    `{ status: 'active' | 'cancelled' | 'refunded'; cancelled_at: string; expires_at?: string }`:
    - estorno ou chargeback (`isRefundEvent`) → `refunded`, `expires_at = agora` (corta na hora);
    - cancelamento simples com `expiraEm` no futuro → `active` com `cancelled_at` (acesso até `expires_at`, sem
      carência);
    - cancelamento simples sem `expiraEm` ou vencido → `cancelled`;
  - `eventoDeOutraAssinatura(idsDoEvento: string[], idsAtuais: string[]): boolean` — verdadeiro só quando as duas
    listas têm ids e nenhum coincide.
- `useAssinatura()` ganha `emCarencia: boolean`, `cancelamentoAgendado: boolean` e `acessoAte: Date | null`.

**Regras:**
- **D-12 (carência):** 3 dias depois de `expires_at`, com aviso, antes de bloquear — só sem `cancelled_at`. Vale igual
  no front (`assinaturaAtiva`), nas functions (`acesso.ts` usa `assinaturaAtiva`) e no banco:
  `tem_assinatura_ativa` é redefinida (`CREATE OR REPLACE`) na migração `20261217120200`, com a mesma regra (limite
  `expires_at + interval '3 days'` quando `cancelled_at IS NULL`); a reversão comentada volta o corpo de
  `20260927120100`. A migração `20260927120100` não é editada.
- **D-11 (cancelamento):** `processSubscriptionStop` grava o resultado de `efeitoDoCancelamento` (mantém `metadata` e
  os logs atuais). `subscribers.subscribed = false` só quando o acesso acaba agora (status diferente de `active`).
  Uma nova compra aprovada continua limpando `cancelled_at` (o upsert já grava `cancelled_at: null`).
- **D-18:** se `eventoDeOutraAssinatura`, não altera nada: log `cakto.cancelamento_de_outra_assinatura` (warn, como
  hoje) e resposta `{ success: true, ignored: true, code: 'other_subscription', message: 'Evento de outra assinatura' }`.
  Evento sem ids continua pelo e-mail, como hoje.
- **D-13 (lembrete diário):** `daily-transaction-reminder` envia só para quem tem assinatura ativa (inclusive
  carência e desenvolvedor) e telefone preenchido. O payload enviado ao n8n não muda. A seleção é uma função pura
  `destinatariosDoLembrete(perfis, assinaturas, assinantes, agora)` em `_shared/assinatura.ts`, com teste.
- **D-17 (aviso):** `SubscriptionBanners`:
  - ativa, sem cancelamento e a 3 dias ou menos de `expires_at` → "Sua assinatura renova em N dias." sem botão de
    pagamento (só fechar);
  - em carência → "Não recebemos a renovação. Seu acesso continua até {data}." com botão "Ver assinatura";
  - cancelamento agendado → "Assinatura cancelada. Seu acesso continua até {data}." com botão "Ver assinatura";
  - os avisos de bloqueio de hoje continuam para quem não tem acesso.
  - `Assinatura.tsx` mostra "Acesso até {data}" no lugar de "Próxima renovação" quando há cancelamento agendado.

- [ ] **Passo 1: testes que falham.**
  - `assinatura.test.ts`: vencida há 2 dias sem cancelamento → ativa e em carência; vencida há 4 dias → não ativa;
    cancelada (`cancelled_at`) com `expires_at` no futuro → ativa, sem carência; cancelada e vencida há 1 hora → não
    ativa e situação `'cancelada'`; `destinatariosDoLembrete` exclui sem telefone, sem assinatura e vencido além da
    carência, e inclui desenvolvedor com telefone.
  - `cakto.test.ts`: os três ramos de `efeitoDoCancelamento` e os casos de `eventoDeOutraAssinatura` (listas vazias →
    falso; coincide → falso; nenhum coincide → verdadeiro).
  - `20_paywall.sql`: `tem_assinatura_ativa` com os mesmos quatro casos de data.
  - Rode e veja falhar.
- [ ] **Passo 2:** implemente as regras e o banco; rode os testes e o banco do zero → verde.
- [ ] **Passo 3:** ligue o webhook, o lembrete e o front; `scripts/deno/checar-functions.sh cakto-webhook
  daily-transaction-reminder` e a verificação completa do front.
- [ ] **Passo 4:** capturas de `/` e `/assinatura` (perfil pessoal) com uma assinatura em carência, uma com
  cancelamento agendado e uma a 2 dias de renovar (ajuste temporário nas fixtures de `scripts/ui/capturas.mjs`,
  revertido, ou variável nova documentada no cabeçalho).
- [ ] **Passo 5:** atualize `docs/ARQUITETURA-ALVO.md` e `docs/DOMINIO.md`.
- [ ] **Passo 6: commits.**
  - `feat(assinatura): carência de 3 dias e cancelamento com acesso até o fim do período (D-11, D-12)`;
  - `feat(cakto): cancelamento só da mesma assinatura (D-18)`;
  - `feat(lembrete): lembrete diário só para assinantes ativos com telefone (D-13)`;
  - `feat(assinatura): aviso de renovação sem botão de pagamento (D-17)`;
  - `docs: decisões de assinatura implementadas`.
