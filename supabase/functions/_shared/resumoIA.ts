// Resumo financeiro que o assistente e o "Resumo do mês" recebem: os mesmos números das telas, calculados pelas
// regras únicas. Aqui nenhuma conta nova é feita, só a escolha do que entra e o texto. Testado em resumoIA.test.ts.
import { type CategoriaPersonalizada, nomeDaCategoria, type TipoPerfil } from './categorias.ts';
import { type DataISO, fimDoMes, formatarDataBR, inicioDoMes } from './datas.ts';
import { formatarBRL } from './dinheiro.ts';
import { type LancamentoDre, montarDre, percentualDaReceita } from './dre.ts';
import { aPagarAReceber, type Faixas, resultadoDoPeriodo, type TransferenciaRegra } from './financeiro.ts';
import { progressoDoObjetivo, type SituacaoObjetivo, situacaoDoObjetivo, sugestaoMensal } from './objetivos.ts';
import { type OrcamentoRegra, resumoDoOrcamento } from './orcamento.ts';
import { gastosPorCategoria } from './relatorios.ts';
import { type ContaComCartao, resumoDeContas } from './resumoDeContas.ts';

export interface ContaParaIA extends ContaComCartao { nome: string }
export interface LancamentoParaIA extends LancamentoDre { descricao?: string | null; parcela_total?: number | null }
export interface ObjetivoParaIA { titulo: string; valor_meta: number; valor_atual: number; prazo: string }

export interface DadosParaIA {
  modo: TipoPerfil;
  hoje: DataISO;
  mes: DataISO;
  contas: ContaParaIA[];
  transferencias: TransferenciaRegra[];
  lancamentos: LancamentoParaIA[];
  personalizadas: CategoriaPersonalizada[];
  orcamentos: OrcamentoRegra[];
  objetivos: ObjetivoParaIA[];
  /** true quando alguma tabela ou coluna nova ainda não existe no banco. */
  parcial: boolean;
}

export interface ResumoParaIA {
  modo: TipoPerfil;
  mes: DataISO;
  hoje: DataISO;
  parcial: boolean;
  saldoDisponivel: number;
  contas: { nome: string; saldo: number }[];
  cartoes: { nome: string; faturaAtual: number; faturaFechada: number; vencimentoAtual: DataISO }[];
  faturasAbertas: number;
  receber: Faixas;
  pagar: Faixas;
  resultadoPago: { receitas: number; despesas: number; resultado: number };
  gastosPorCategoria: { nome: string; valor: number; percentual: number }[];
  dre: { receitaBruta: number; lucroLiquido: number; margem: number | null; naoClassificado: number } | null;
  orcamento: { orcado: number; gasto: number; estourados: string[]; emAtencao: string[] } | null;
  objetivos: { titulo: string; progresso: number; situacao: SituacaoObjetivo; sugestaoMensal: number | null }[];
}

const MAXIMO_DE_CATEGORIAS = 8;

function dreDoMes(d: DadosParaIA, mes: DataISO): ResumoParaIA['dre'] {
  if (d.modo !== 'business') return null;
  const { valores } = montarDre(d.lancamentos, mes, d.personalizadas);
  return {
    receitaBruta: valores.receita_bruta,
    lucroLiquido: valores.lucro_liquido,
    margem: percentualDaReceita(valores.lucro_liquido, valores.receita_bruta),
    naoClassificado: valores.nao_classificado,
  };
}

function orcamentoDoMes(d: DadosParaIA, mes: DataISO): ResumoParaIA['orcamento'] {
  if (d.modo !== 'personal' || d.orcamentos.length === 0) return null;
  const { orcado, gasto, itens } = resumoDoOrcamento(d.orcamentos, d.lancamentos, mes);
  const nomes = (nivel: 'estourado' | 'atencao') => itens
    .filter((i) => i.nivel === nivel)
    .map((i) => nomeDaCategoria(d.modo, 'despesa', i.categoria, i.categoria_personalizada));
  return { orcado, gasto, estourados: nomes('estourado'), emAtencao: nomes('atencao') };
}

export function resumoParaIA(d: DadosParaIA): ResumoParaIA {
  const mes = inicioDoMes(d.mes);
  const { disponivel, saldos, resumos, faturasAbertas } = resumoDeContas(d.contas, d.lancamentos, d.transferencias, d.hoje);
  const ativas = d.contas.filter((c) => !c.arquivada);
  const { receber, pagar } = aPagarAReceber(d.lancamentos, d.hoje);

  return {
    modo: d.modo,
    mes,
    hoje: d.hoje,
    parcial: d.parcial,
    saldoDisponivel: disponivel,
    contas: ativas
      .filter((c) => c.tipo !== 'cartao_credito')
      .map((c) => ({ nome: c.nome, saldo: saldos.get(c.id) ?? 0 })),
    cartoes: ativas.flatMap((c) => {
      const r = resumos.get(c.id);
      if (!r) return [];
      return [{ nome: c.nome, faturaAtual: r.atual.valor, faturaFechada: r.fechada.valor, vencimentoAtual: r.atual.vencimento }];
    }),
    faturasAbertas,
    receber,
    pagar,
    resultadoPago: resultadoDoPeriodo(d.lancamentos, mes, fimDoMes(mes)),
    gastosPorCategoria: gastosPorCategoria(d.lancamentos, mes, fimDoMes(mes))
      .slice(0, MAXIMO_DE_CATEGORIAS)
      .map((g) => ({
        nome: nomeDaCategoria(d.modo, 'despesa', g.categoria, g.categoria_personalizada),
        valor: g.valor,
        percentual: g.percentual,
      })),
    dre: dreDoMes(d, mes),
    orcamento: orcamentoDoMes(d, mes),
    objetivos: d.modo !== 'personal' ? [] : d.objetivos.map((o) => ({
      titulo: o.titulo,
      progresso: progressoDoObjetivo(o),
      situacao: situacaoDoObjetivo(o, d.hoje),
      sugestaoMensal: sugestaoMensal(o, d.hoje),
    })),
  };
}

const PERCENTUAL = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Fração em percentual com 1 casa, como nas telas; sem base vira `—`. */
function formatarFracao(v: number | null): string {
  // Arredonda antes para não escrever "-0,0%".
  return v === null || !Number.isFinite(v) ? '—' : PERCENTUAL.format(Math.round(v * 1000) / 1000 || 0);
}

const ROTULO_SITUACAO: Record<SituacaoObjetivo, string> = {
  em_andamento: 'em andamento',
  concluido: 'concluído',
  atrasado: 'atrasado',
};

export function textoDoResumoParaIA(r: ResumoParaIA): string {
  const empresarial = r.modo === 'business';
  const [ano, mes] = r.mes.split('-');
  const prazo = (f: Faixas) => `${formatarBRL(f.proximos30)} (vencidos: ${formatarBRL(f.vencidos)})`;

  const linhas = [
    `Perfil: ${empresarial ? 'empresarial' : 'pessoal'}. Mês de referência: ${mes}/${ano}. Hoje: ${formatarDataBR(r.hoje)}.`,
  ];
  if (r.parcial) linhas.push('Atenção: Alguns dados novos ainda não estão disponíveis; os números podem estar incompletos.');

  linhas.push(`${empresarial ? 'Saldo em caixa' : 'Saldo em contas'}: ${formatarBRL(r.saldoDisponivel)}`);
  for (const c of r.contas) linhas.push(`Conta ${c.nome}: ${formatarBRL(c.saldo)}`);
  linhas.push(`Faturas abertas: ${formatarBRL(r.faturasAbertas)}`);
  for (const c of r.cartoes) {
    linhas.push(
      `Cartão ${c.nome}: fatura atual ${formatarBRL(c.faturaAtual)} (vence em ${formatarDataBR(c.vencimentoAtual)}), `
      + `fatura fechada ${formatarBRL(c.faturaFechada)}`,
    );
  }

  if (r.dre) {
    linhas.push(`Receita bruta (DRE): ${formatarBRL(r.dre.receitaBruta)}`);
    linhas.push(`Lucro do mês (DRE): ${formatarBRL(r.dre.lucroLiquido)} (${formatarFracao(r.dre.margem)} da receita)`);
    linhas.push(`Não classificado (DRE): ${formatarBRL(r.dre.naoClassificado)}`);
  } else {
    const { receitas, despesas, resultado } = r.resultadoPago;
    linhas.push(`Sobrou no mês: ${formatarBRL(resultado)} (entradas pagas ${formatarBRL(receitas)}, gastos pagos ${formatarBRL(despesas)})`);
  }
  linhas.push(`A receber em 30 dias: ${prazo(r.receber)}`);
  linhas.push(`A pagar em 30 dias: ${prazo(r.pagar)}`);

  const gastos = r.gastosPorCategoria
    .map((g) => `${g.nome} ${formatarBRL(g.valor)} (${formatarFracao(g.percentual / 100)})`)
    .join('; ');
  linhas.push(`Gastos por categoria (pagos no mês): ${gastos || '—'}`);

  if (r.orcamento) {
    linhas.push(`Orçamento do mês: gasto ${formatarBRL(r.orcamento.gasto)} de ${formatarBRL(r.orcamento.orcado)}`);
    linhas.push(`Orçamentos estourados: ${r.orcamento.estourados.join(', ') || '—'}`);
    linhas.push(`Orçamentos em atenção: ${r.orcamento.emAtencao.join(', ') || '—'}`);
  }
  for (const o of r.objetivos) {
    linhas.push(
      `Objetivo ${o.titulo}: ${formatarFracao(o.progresso / 100)}, ${ROTULO_SITUACAO[o.situacao]}, `
      + `guardar por mês ${o.sugestaoMensal === null ? '—' : formatarBRL(o.sugestaoMensal)}`,
    );
  }
  return linhas.join('\n');
}
