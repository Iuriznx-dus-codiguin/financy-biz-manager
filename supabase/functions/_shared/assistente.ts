// Regras do assistente in-app (function ai-agent): o que ele grava e o que responde às consultas, pelas mesmas
// regras das telas. Pura e testada em assistente.test.ts; o front reexporta formaPagamentoPadrao em
// src/features/financeiro/modelo.ts.
import {
  type CategoriaPersonalizada, categoriasDo, nomeDaCategoria, type TipoLancamento, type TipoPerfil,
} from './categorias.ts';
import { normalizarNome } from './contatos.ts';
import {
  type DataISO, dataNoIntervalo, ehDataISO, fimDoMes, inicioDoMes, type Intervalo, intervaloDoFiltro,
} from './datas.ts';
import { arredondarReais, deCentavos, formatarPercentual, interpretarValor, paraCentavos } from './dinheiro.ts';
import { competenciaDe, dreDosMeses, percentualDaReceita } from './dre.ts';
import { aPagarAReceber, resultadoDoPeriodo, type TipoConta } from './financeiro.ts';
import { progressoDoObjetivo, situacaoDoObjetivo, sugestaoMensal } from './objetivos.ts';
import { gastosPorCategoria } from './relatorios.ts';
import { type DadosParaIA, type LancamentoParaIA, resumoParaIA } from './resumoIA.ts';

// ---------------------------------------------------------------- validação dos argumentos do modelo

/** Argumento recusado: a mensagem volta ao modelo, que a explica ao usuário. */
export class ArgumentoInvalido extends Error {}

export function textoDoArgumento(valor: unknown, campo: string, maximo: number, obrigatorio = false): string | undefined {
  if (valor === undefined || valor === null || valor === '') {
    if (obrigatorio) throw new ArgumentoInvalido(`Informe ${campo}.`);
    return undefined;
  }
  if (typeof valor !== 'string' && typeof valor !== 'number') throw new ArgumentoInvalido(`${campo} inválido.`);
  const limpo = String(valor).trim().slice(0, maximo);
  if (!limpo && obrigatorio) throw new ArgumentoInvalido(`Informe ${campo}.`);
  return limpo || undefined;
}

/** Positivo até 1 bilhão, arredondado ao centavo. */
export function valorDoArgumento(valor: unknown, obrigatorio = true): number | undefined {
  if ((valor === undefined || valor === null || valor === '') && !obrigatorio) return undefined;
  const numero = interpretarValor(valor);
  if (numero === null || numero <= 0 || numero > 1_000_000_000) {
    throw new ArgumentoInvalido('O valor precisa ser um número positivo.');
  }
  return arredondarReais(numero);
}

export function dataDoArgumento(valor: unknown, padrao?: DataISO): DataISO | undefined {
  if (valor === undefined || valor === null || valor === '') return padrao;
  if (!ehDataISO(valor)) throw new ArgumentoInvalido('Data inválida. Use o formato AAAA-MM-DD.');
  return valor;
}

// ---------------------------------------------------------------- registro

/** Cartão → cartão de crédito, dinheiro → dinheiro, o resto (ou sem conta) → pix. */
export function formaPagamentoPadrao(conta: { tipo: TipoConta } | null): string {
  if (conta?.tipo === 'cartao_credito') return 'cartao_credito';
  if (conta?.tipo === 'dinheiro') return 'dinheiro';
  return 'pix';
}

/**
 * Slug do catálogo do perfil e do tipo; senão o nome do catálogo; senão uma personalizada do tipo (ou 'ambos'),
 * gravada como o formulário grava (`outros` + o nome dela); senão `outros`.
 */
export function categoriaParaGravar(
  texto: string | undefined,
  modo: TipoPerfil,
  tipo: TipoLancamento,
  personalizadas: CategoriaPersonalizada[],
): { categoria: string; categoria_personalizada: string | null } {
  const alvo = normalizarNome(texto ?? '');
  const catalogo = categoriasDo(modo, tipo);
  const doCatalogo = catalogo.find((c) => c.slug === alvo) ?? catalogo.find((c) => normalizarNome(c.nome) === alvo);
  if (alvo && doCatalogo) return { categoria: doCatalogo.slug, categoria_personalizada: null };
  const mesmoNome = (p: CategoriaPersonalizada) => normalizarNome(p.nome) === alvo;
  const personalizada = personalizadas.find((p) => p.tipo === tipo && mesmoNome(p))
    ?? personalizadas.find((p) => p.tipo === 'ambos' && mesmoNome(p));
  return { categoria: 'outros', categoria_personalizada: alvo && personalizada ? personalizada.nome : null };
}

/** Categorias que o modelo pode usar ao registrar: "slug (Nome)" do catálogo do perfil e os nomes das personalizadas. */
export function categoriasParaOModelo(modo: TipoPerfil, personalizadas: CategoriaPersonalizada[]): string {
  const pessoal = modo === 'personal';
  const lista = (tipo: TipoLancamento) => categoriasDo(modo, tipo).map((c) => `${c.slug} (${c.nome})`).join(', ');
  const rotulo = { despesa: pessoal ? 'gasto' : 'despesa', receita: pessoal ? 'entrada' : 'receita', ambos: 'ambos' };
  const linhas = [
    `- ${pessoal ? 'Gastos' : 'Despesas'}: ${lista('despesa')}`,
    `- ${pessoal ? 'Entradas' : 'Receitas'}: ${lista('receita')}`,
  ];
  if (personalizadas.length) {
    linhas.push(`- Personalizadas: ${personalizadas.map((p) => `${p.nome} (${rotulo[p.tipo]})`).join(', ')}`);
  }
  return linhas.join('\n');
}

export interface ContaDoRegistro {
  id: string;
  nome: string;
  tipo: TipoConta;
  arquivada?: boolean;
}

/**
 * Conta não arquivada pelo nome (sem acento nem caixa): primeiro a igual, depois a única que contém o texto.
 * Ambígua ou ausente, devolve o erro com as contas do perfil para o modelo perguntar qual usar.
 */
export function contaPeloNome(
  nome: string, contas: ContaDoRegistro[],
): { ok: true; id: string; tipo: TipoConta } | { ok: false; erro: string } {
  const ativas = contas.filter((c) => !c.arquivada);
  const alvo = normalizarNome(nome);
  const iguais = ativas.filter((c) => normalizarNome(c.nome) === alvo);
  const candidatas = iguais.length ? iguais : ativas.filter((c) => alvo && normalizarNome(c.nome).includes(alvo));
  if (candidatas.length === 1) return { ok: true, id: candidatas[0].id, tipo: candidatas[0].tipo };
  const nomes = ativas.map((c) => c.nome).join(', ') || '—';
  return { ok: false, erro: `Não achei a conta "${nome.trim()}". Contas deste perfil: ${nomes}.` };
}

/**
 * Gasto "no cartão" sem o nome do cartão (M2-2): com um só cartão de crédito ativo, é ele; senão o erro com os cartões
 * do perfil, para o modelo perguntar. Gravar sem conta poria a compra na conta principal, paga, reduzindo o saldo.
 */
export function cartaoSemNome(
  contas: ContaDoRegistro[],
): { ok: true; id: string; tipo: TipoConta } | { ok: false; erro: string } {
  const cartoes = contas.filter((c) => !c.arquivada && c.tipo === 'cartao_credito');
  if (cartoes.length === 1) return { ok: true, id: cartoes[0].id, tipo: cartoes[0].tipo };
  if (!cartoes.length) return { ok: false, erro: 'Em qual cartão? Não há cartão de crédito cadastrado neste perfil.' };
  return { ok: false, erro: `Em qual cartão? Cartões deste perfil: ${cartoes.map((c) => c.nome).join(', ')}.` };
}

export interface ContextoDoRegistro {
  modo: TipoPerfil;
  tipo: TipoLancamento;
  hoje: DataISO;
  userId: string;
  dashboardId: string;
  contas: ContaDoRegistro[];
  personalizadas: CategoriaPersonalizada[];
}

/**
 * Linha de receita ou despesa pedida ao assistente, com origem `assistente`. Sem conta, `conta_id` não vai e o
 * gatilho do banco usa a principal — menos no gasto com forma `cartao_credito`, que vai para o único cartão ativo ou
 * volta com a pergunta "Em qual cartão?" (`cartaoSemNome`). No cartão é sempre paga (spec §5.3); fora dele, data
 * depois de hoje é pendente.
 */
export function lancamentoDoAssistente(
  args: Record<string, unknown>, ctx: ContextoDoRegistro,
): { ok: true; linha: Record<string, unknown> } | { ok: false; erro: string } {
  try {
    const despesa = ctx.tipo === 'despesa';
    const descricao = textoDoArgumento(args.descricao, 'a descrição', 200, true);
    const valor = valorDoArgumento(args.valor);
    const data = dataDoArgumento(args.data, ctx.hoje) as DataISO;
    const nomeDaConta = textoDoArgumento(args.conta, 'a conta', 120);
    const forma = textoDoArgumento(args.forma_pagamento, 'a forma de pagamento', 40);
    let conta: { id: string; tipo: TipoConta } | null = null;
    if (nomeDaConta) {
      const achada = contaPeloNome(nomeDaConta, ctx.contas);
      // `=== false`: o tsconfig do front (strict desligado) não estreita a união com `!achada.ok`.
      if (achada.ok === false) return achada;
      conta = achada;
    } else if (despesa && forma === 'cartao_credito' && ctx.contas.length) {
      // Sem nenhuma conta lida (banco ainda sem contas_financeiras), grava como antes.
      const cartao = cartaoSemNome(ctx.contas);
      if (cartao.ok === false) return cartao;
      conta = cartao;
    }
    const pendente = conta?.tipo !== 'cartao_credito' && data > ctx.hoje;
    const linha: Record<string, unknown> = {
      user_id: ctx.userId,
      dashboard_id: ctx.dashboardId,
      descricao,
      valor,
      ...categoriaParaGravar(textoDoArgumento(args.categoria, 'a categoria', 60), ctx.modo, ctx.tipo, ctx.personalizadas),
      data,
      status: pendente ? 'pendente' : 'paga',
      forma_pagamento: forma ?? formaPagamentoPadrao(conta),
      origem: 'assistente',
    };
    if (conta) linha.conta_id = conta.id;
    const contraparte = textoDoArgumento(
      despesa ? args.fornecedor : args.cliente, despesa ? 'o fornecedor' : 'o cliente', 120,
    );
    if (contraparte) linha[despesa ? 'fornecedor' : 'cliente'] = contraparte;
    return { ok: true, linha };
  } catch (erro) {
    if (erro instanceof ArgumentoInvalido) return { ok: false, erro: erro.message };
    throw erro;
  }
}

// ---------------------------------------------------------------- consultas (query_financial_data)

export const TIPOS_CONSULTA = [
  'saldo', 'contas', 'a_pagar_receber', 'receitas', 'despesas', 'lucro', 'por_categoria', 'impostos', 'metas',
  'todas_transacoes', 'por_periodo',
] as const;
export type TipoConsulta = (typeof TIPOS_CONSULTA)[number];

export const PERIODOS_CONSULTA = [
  'hoje', 'ontem', 'esta_semana', 'este_mes', 'mes_passado', 'ultimos_30_dias', 'ultimos_90_dias',
  'este_ano', 'ano_passado', 'tudo',
] as const;

/**
 * Intervalo de cada período das consultas, em datas de Brasília; sem período (ou desconhecido), este mês. "Este mês"
 * é o mês inteiro, como no Início e no resumo: a compra no cartão com data depois de hoje já é paga e conta no
 * "sobrou no mês", e os pendentes do mês aparecem separados. Os outros períodos seguem os filtros da plataforma.
 */
export function intervaloDaConsulta(periodo: string | undefined, hoje: DataISO): Intervalo {
  if (periodo === 'tudo') return { inicio: '2000-01-01', fim: hoje };
  const conhecido = (PERIODOS_CONSULTA as readonly string[]).includes(periodo ?? '') ? periodo as string : 'este_mes';
  if (conhecido === 'este_mes') return { inicio: inicioDoMes(hoje), fim: fimDoMes(hoje) };
  return intervaloDoFiltro(conhecido.replace(/_/g, '-'), hoje);
}

const MAXIMO_PENDENCIAS = 10;
const MAXIMO_ULTIMAS = 10;
const MAXIMO_LISTADOS = 20;

function item(l: LancamentoParaIA, modo: TipoPerfil, hoje?: DataISO) {
  return {
    id: l.id,
    tipo: l.tipo,
    data: l.data,
    descricao: l.descricao ?? '',
    categoria: nomeDaCategoria(modo, l.tipo, l.categoria, l.categoria_personalizada),
    valor: l.valor,
    status: l.status,
    ...(hoje ? { vencida: l.data < hoje } : {}),
    ...(l.vinculo_id ? { retirada_do_socio: true } : {}),
  };
}

const maisRecentes = (a: LancamentoParaIA, b: LancamentoParaIA) => b.data.localeCompare(a.data) || (b.id ?? 0) - (a.id ?? 0);

/** Pagos e pendentes de cada tipo, em centavos; a lista já vem filtrada pelo período. */
function totaisPorSituacao(ls: LancamentoParaIA[]) {
  const soma = (tipo: TipoLancamento) => {
    let pagas = 0;
    let pendentes = 0;
    let quantidade = 0;
    for (const l of ls) {
      if (l.tipo !== tipo) continue;
      quantidade++;
      if (l.status === 'paga') pagas += paraCentavos(l.valor);
      else pendentes += paraCentavos(l.valor);
    }
    return { pagas: deCentavos(pagas), pendentes: deCentavos(pendentes), quantidade };
  };
  return { receitas: soma('receita'), despesas: soma('despesa') };
}

/** Slug ou nome exibido (catálogo ou personalizada), sem acento nem caixa. */
function daCategoria(l: LancamentoParaIA, modo: TipoPerfil, alvo: string): boolean {
  return l.categoria === alvo
    || normalizarNome(nomeDaCategoria(modo, l.tipo, l.categoria, l.categoria_personalizada)) === alvo;
}

function saldoEContas(d: DadosParaIA) {
  const r = resumoParaIA(d);
  return {
    saldo_disponivel: r.saldoDisponivel,
    contas: r.contas,
    cartoes: r.cartoes,
    faturas_abertas: r.faturasAbertas,
    observacao: 'O saldo disponível soma as contas ativas, sem cartões: a compra no cartão entra na fatura.',
  };
}

/** Pessoal: o resultado pago pela data. Empresarial: a soma do lucro da DRE das competências do período. */
function lucroDoPeriodo(d: DadosParaIA, { inicio, fim }: Intervalo) {
  if (d.modo === 'personal') {
    const r = resultadoDoPeriodo(d.lancamentos, inicio, fim);
    return { base: 'Só o que foi pago, pela data.', receitas_pagas: r.receitas, despesas_pagas: r.despesas, resultado: r.resultado };
  }
  // Competências do período; antes da mais antiga com lançamento não há o que somar ("tudo" começa em 2000).
  const ultima = inicioDoMes(fim);
  const maisAntiga = d.lancamentos.reduce((m, l) => (competenciaDe(l) < m ? competenciaDe(l) : m), ultima);
  const pedida = inicioDoMes(inicio);
  const primeira = pedida > maisAntiga ? pedida : maisAntiga;
  const [anoP, mesP] = primeira.split('-').map(Number);
  const [anoU, mesU] = ultima.split('-').map(Number);
  const meses = dreDosMeses(d.lancamentos, ultima, (anoU - anoP) * 12 + mesU - mesP + 1, d.personalizadas);
  let receita = 0;
  let lucro = 0;
  for (const m of meses) {
    receita += paraCentavos(m.valores.receita_bruta);
    lucro += paraCentavos(m.valores.lucro_liquido);
  }
  return {
    base: 'DRE por competência, com pagos e pendentes.',
    competencias: `${pedida.slice(0, 7)} a ${ultima.slice(0, 7)}`,
    receita_bruta: deCentavos(receita),
    lucro_liquido: deCentavos(lucro),
    margem: formatarPercentual(percentualDaReceita(deCentavos(lucro), deCentavos(receita))),
  };
}

function impostosDoPeriodo(d: DadosParaIA, intervalo: Intervalo) {
  const slug = d.modo === 'business' ? 'impostos' : 'impostos-taxas';
  const ls = d.lancamentos
    .filter((l) => l.tipo === 'despesa' && l.categoria === slug && dataNoIntervalo(l.data, intervalo))
    .sort((a, b) => a.data.localeCompare(b.data));
  const { despesas } = totaisPorSituacao(ls);
  return {
    categoria: nomeDaCategoria(d.modo, 'despesa', slug),
    total_pago: despesas.pagas,
    total_pendente: despesas.pendentes,
    quantidade: despesas.quantidade,
    lancamentos: ls.slice(0, MAXIMO_LISTADOS).map((l) => item(l, d.modo)),
  };
}

/**
 * Resposta de query_financial_data a partir dos dados do perfil (dadosParaIA). Saldo, contas, a pagar/receber e
 * metas valem para hoje; o resto, para o intervalo. A categoria filtra receitas, despesas, por_categoria e listagens.
 */
export function respostaDaConsulta(
  tipo: TipoConsulta, d: DadosParaIA, intervalo: Intervalo, categoria?: string | null,
): Record<string, unknown> {
  const periodo = `${intervalo.inicio} a ${intervalo.fim}`;
  if (tipo === 'saldo' || tipo === 'contas') return saldoEContas(d);
  if (tipo === 'a_pagar_receber') {
    const proximas = d.lancamentos.filter((l) => l.status === 'pendente')
      .sort((a, b) => a.data.localeCompare(b.data)).slice(0, MAXIMO_PENDENCIAS);
    return { ...aPagarAReceber(d.lancamentos, d.hoje), proximas: proximas.map((l) => item(l, d.modo, d.hoje)) };
  }
  if (tipo === 'metas') {
    return {
      metas: d.objetivos.map((o) => ({
        ...o,
        progresso: formatarPercentual(progressoDoObjetivo(o) / 100),
        situacao: situacaoDoObjetivo(o, d.hoje),
        sugestao_mensal: sugestaoMensal(o, d.hoje),
      })),
    };
  }
  if (tipo === 'lucro') return { periodo, ...lucroDoPeriodo(d, intervalo) };
  if (tipo === 'impostos') return { periodo, ...impostosDoPeriodo(d, intervalo) };

  const alvo = normalizarNome(categoria ?? '');
  const ls = d.lancamentos
    .filter((l) => dataNoIntervalo(l.data, intervalo) && (!alvo || daCategoria(l, d.modo, alvo)))
    .sort(maisRecentes);
  if (tipo === 'por_categoria') {
    const gastos = gastosPorCategoria(ls, intervalo.inicio, intervalo.fim);
    return {
      periodo,
      total_pago: totaisPorSituacao(ls).despesas.pagas,
      categorias: gastos.map((g) => ({
        nome: nomeDaCategoria(d.modo, 'despesa', g.categoria, g.categoria_personalizada),
        valor: g.valor,
        percentual: formatarPercentual(g.percentual / 100),
      })),
    };
  }
  const totais = { periodo, ...totaisPorSituacao(ls) };
  if (tipo === 'receitas' || tipo === 'despesas') return totais;
  const receitas = ls.filter((l) => l.tipo === 'receita');
  const despesas = ls.filter((l) => l.tipo === 'despesa');
  const contagem = { num_receitas: receitas.length, num_despesas: despesas.length };
  if (tipo === 'todas_transacoes') {
    return {
      ...totais,
      ...contagem,
      lista_receitas: receitas.slice(0, MAXIMO_LISTADOS).map((l) => item(l, d.modo)),
      lista_despesas: despesas.slice(0, MAXIMO_LISTADOS).map((l) => item(l, d.modo)),
    };
  }
  return {
    ...totais,
    ...contagem,
    ultimas_receitas: receitas.slice(0, MAXIMO_ULTIMAS).map((l) => item(l, d.modo)),
    ultimas_despesas: despesas.slice(0, MAXIMO_ULTIMAS).map((l) => item(l, d.modo)),
  };
}
