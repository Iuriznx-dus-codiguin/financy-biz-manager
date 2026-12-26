// DRE gerencial por competência, spec §8.4. Pura e testada em dre.test.ts; o front a reexporta em
// src/shared/lib/dre.ts. Entram lançamentos pagos e pendentes; transferências não são lançamentos, então nunca
// entram. Todo cálculo em centavos inteiros; o retorno é em reais.
import { type CategoriaPersonalizada, type GrupoDre, grupoDreDe } from './categorias.ts';
import { type DataISO, inicioDoMes, somarMeses } from './datas.ts';
import { deCentavos, paraCentavos } from './dinheiro.ts';
import type { LancamentoCategorizado } from './orcamento.ts';

export interface LancamentoDre extends LancamentoCategorizado {
  id?: number;
  contraparte?: string | null;
}

export type LinhaDre =
  | 'receita_bruta' | 'impostos_vendas' | 'receita_liquida' | 'custos_variaveis' | 'margem_contribuicao'
  | 'pessoal' | 'pro_labore' | 'ocupacao' | 'administrativas' | 'marketing' | 'despesas_fixas'
  | 'resultado_operacional' | 'financeiro' | 'irpj_csll' | 'nao_classificado' | 'lucro_liquido';

export interface DreMes {
  /** AAAA-MM-01. */
  competencia: string;
  /** Em reais. Nos grupos de custo e despesa o valor positivo é gasto. */
  valores: Record<LinhaDre, number>;
  /** Fora do lucro: empréstimos, aportes, distribuição de lucros, investimentos. */
  abaixoDaLinha: { entradas: number; saidas: number };
  /** Lançamentos considerados. */
  quantidade: number;
}

/** Ordem das linhas na tabela da DRE. */
export const ORDEM_DRE: readonly LinhaDre[] = [
  'receita_bruta', 'impostos_vendas', 'receita_liquida', 'custos_variaveis', 'margem_contribuicao',
  'pessoal', 'pro_labore', 'ocupacao', 'administrativas', 'marketing', 'despesas_fixas',
  'resultado_operacional', 'financeiro', 'irpj_csll', 'nao_classificado', 'lucro_liquido',
];

/** Grupos em que a receita soma; nos demais quem soma é a despesa. */
const GRUPOS_DE_ENTRADA: ReadonlySet<GrupoDre> = new Set<GrupoDre>([
  'receita_bruta', 'financeiro', 'nao_classificado',
]);

/** Troca -0 por 0. */
const semZeroNegativo = (x: number): number => (x === 0 ? 0 : x);

export function competenciaDe(l: { data: string; competencia?: string | null }): string {
  return inicioDoMes(l.competencia || l.data);
}

/** Grupo da DRE do lançamento (também usado pelas regras fiscais). */
export function grupoDoLancamento(l: LancamentoDre, personalizadas?: CategoriaPersonalizada[]): GrupoDre {
  return grupoDreDe(l.tipo, l.categoria, l.categoria_personalizada, personalizadas);
}

export function montarDre(
  ls: LancamentoDre[], competencia: string, personalizadas?: CategoriaPersonalizada[],
): DreMes {
  const mes = inicioDoMes(competencia);
  const grupos: Record<Exclude<GrupoDre, 'abaixo_da_linha'>, number> = {
    receita_bruta: 0, impostos_vendas: 0, custos_variaveis: 0, pessoal: 0, pro_labore: 0, ocupacao: 0,
    administrativas: 0, marketing: 0, financeiro: 0, irpj_csll: 0, nao_classificado: 0,
  };
  let entradas = 0;
  let saidas = 0;
  let quantidade = 0;

  for (const l of ls) {
    if (competenciaDe(l) !== mes) continue;
    quantidade++;
    const grupo = grupoDoLancamento(l, personalizadas);
    const centavos = paraCentavos(l.valor);
    if (grupo === 'abaixo_da_linha') {
      if (l.tipo === 'receita') entradas += centavos;
      else saidas += centavos;
      continue;
    }
    const soma = (l.tipo === 'receita') === GRUPOS_DE_ENTRADA.has(grupo);
    grupos[grupo] += soma ? centavos : -centavos;
  }

  const receitaLiquida = grupos.receita_bruta - grupos.impostos_vendas;
  const margem = receitaLiquida - grupos.custos_variaveis;
  const fixas = grupos.pessoal + grupos.pro_labore + grupos.ocupacao + grupos.administrativas + grupos.marketing;
  const operacional = margem - fixas;
  const lucro = operacional + grupos.financeiro - grupos.irpj_csll + grupos.nao_classificado;

  const centavos: Record<LinhaDre, number> = {
    ...grupos,
    receita_liquida: receitaLiquida,
    margem_contribuicao: margem,
    despesas_fixas: fixas,
    resultado_operacional: operacional,
    lucro_liquido: lucro,
  };
  const valores = Object.fromEntries(
    ORDEM_DRE.map((linha) => [linha, semZeroNegativo(deCentavos(centavos[linha]))]),
  ) as Record<LinhaDre, number>;

  return {
    competencia: mes,
    valores,
    abaixoDaLinha: {
      entradas: semZeroNegativo(deCentavos(entradas)),
      saidas: semZeroNegativo(deCentavos(saidas)),
    },
    quantidade,
  };
}

/** As `meses` competências que terminam em `ultimaCompetencia`, da mais antiga à mais recente. */
export function dreDosMeses(
  ls: LancamentoDre[], ultimaCompetencia: string, meses: number, personalizadas?: CategoriaPersonalizada[],
): DreMes[] {
  const ultima: DataISO = inicioDoMes(ultimaCompetencia);
  return Array.from({ length: meses }, (_, i) => montarDre(ls, somarMeses(ultima, i + 1 - meses), personalizadas));
}

/** Fração da receita bruta; null sem receita. */
export function percentualDaReceita(valor: number, receitaBruta: number): number | null {
  const receita = paraCentavos(receitaBruta);
  return receita > 0 ? semZeroNegativo(paraCentavos(valor) / receita) : null;
}

/** (atual − anterior) / |anterior|; null quando não há base de comparação. */
export function variacao(atual: number, anterior: number): number | null {
  const base = paraCentavos(anterior);
  return base === 0 ? null : semZeroNegativo((paraCentavos(atual) - base) / Math.abs(base));
}

/** Receita que paga as despesas fixas; null sem receita ou com margem de contribuição não positiva. */
export function pontoDeEquilibrio(d: DreMes): number | null {
  const receita = paraCentavos(d.valores.receita_bruta);
  const margem = paraCentavos(d.valores.margem_contribuicao);
  if (receita <= 0 || margem <= 0) return null;
  const fixas = paraCentavos(d.valores.despesas_fixas);
  return semZeroNegativo(deCentavos(Math.round((fixas * receita) / margem)));
}

/** Lançamentos que formam uma linha de grupo da DRE na competência. */
export function lancamentosDaLinha<T extends LancamentoDre>(
  ls: T[], competencia: string, grupo: GrupoDre, personalizadas?: CategoriaPersonalizada[],
): T[] {
  const mes = inicioDoMes(competencia);
  return ls.filter((l) => competenciaDe(l) === mes && grupoDoLancamento(l, personalizadas) === grupo);
}
