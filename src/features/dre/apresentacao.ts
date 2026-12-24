// Textos e tabelas da DRE gerencial: o que a tela e as exportações mostram.
import type { Lancamento } from '@/features/financeiro/modelo';
import { nomeDoMes } from '@/features/orcamento/apresentacao';
import {
  gruposPermitidos, grupoPadrao, type GrupoDre, type TipoLancamento,
} from '@/shared/lib/categorias';
import { formatarBRL } from '@/shared/lib/dinheiro';
import { ORDEM_DRE, percentualDaReceita, variacao, type DreMes, type LinhaDre } from '@/shared/lib/dre';
import { exportarTabelasPdf, type SecaoPdf } from '@/shared/lib/exportarPdf';
import type { PerfilFiscal } from '@/shared/lib/fiscal';
import type { SheetSpec } from '@/shared/lib/spreadsheetIO';

export type Regime = PerfilFiscal['regime'];

export interface LinhaTabelaDre {
  linha: LinhaDre;
  rotulo: string;
  /** Um por coluna mostrada, do mês mais antigo ao escolhido. */
  valores: number[];
  /** Análise vertical do mês escolhido. */
  percentual: number | null;
  /** Do mês escolhido contra o anterior. */
  variacao: number | null;
  /** Linha que abre o detalhe dos lançamentos; null nas calculadas. */
  grupo: GrupoDre | null;
  destaque: boolean;
}

/** `despesas_fixas` é só a base do ponto de equilíbrio: não aparece na tabela. */
const ROTULOS: Partial<Record<LinhaDre, string>> = {
  receita_bruta: '(+) Receita bruta',
  impostos_vendas: '(−) Impostos sobre vendas',
  receita_liquida: '(=) Receita líquida',
  custos_variaveis: '(−) Custos variáveis',
  margem_contribuicao: '(=) Margem de contribuição',
  pessoal: '(−) Pessoal',
  pro_labore: '(−) Pró-labore',
  ocupacao: '(−) Ocupação',
  administrativas: '(−) Administrativas',
  marketing: '(−) Marketing',
  resultado_operacional: '(=) Resultado operacional',
  financeiro: '(±) Resultado financeiro',
  irpj_csll: '(−) IRPJ/CSLL',
  nao_classificado: '(±) Não classificado',
  lucro_liquido: '(=) Lucro líquido',
};

const CALCULADAS: ReadonlySet<LinhaDre> = new Set<LinhaDre>([
  'receita_liquida', 'margem_contribuicao', 'resultado_operacional', 'lucro_liquido',
]);

export const ROTULO_ABAIXO = 'Abaixo da linha (não entra no lucro)';
const ROTULO_ENTRADAS = 'Entradas (empréstimos, aportes)';
const ROTULO_SAIDAS = 'Saídas (distribuição de lucros, investimentos, empréstimos pagos)';

/**
 * Linhas da tabela para os meses calculados (o último é o escolhido). `colunas` é quantos deles aparecem: em
 * "Só o mês" o anterior entra só para a variação.
 */
export function linhasDaTabela(meses: DreMes[], regime: Regime | null, colunas = meses.length): LinhaTabelaDre[] {
  const atual = meses[meses.length - 1];
  const anterior = meses[meses.length - 2];
  const mostrados = meses.slice(-colunas);
  return ORDEM_DRE.flatMap((linha) => {
    const rotulo = ROTULOS[linha];
    if (!rotulo) return [];
    const valores = mostrados.map((m) => m.valores[linha]);
    const zerada = valores.every((v) => v === 0);
    if (linha === 'irpj_csll' && zerada && regime !== 'presumido' && regime !== 'real') return [];
    if (linha === 'nao_classificado' && zerada) return [];
    const calculada = CALCULADAS.has(linha);
    return [{
      linha,
      rotulo,
      valores,
      percentual: percentualDaReceita(atual.valores[linha], atual.valores.receita_bruta),
      variacao: anterior ? variacao(atual.valores[linha], anterior.valores[linha]) : null,
      grupo: calculada ? null : (linha as GrupoDre),
      destaque: calculada,
    }];
  });
}

export function linhasAbaixoDaLinha(meses: DreMes[], colunas = meses.length) {
  const mostrados = meses.slice(-colunas);
  return [
    { tipo: 'receita' as TipoLancamento, rotulo: ROTULO_ENTRADAS, valores: mostrados.map((m) => m.abaixoDaLinha.entradas) },
    { tipo: 'despesa' as TipoLancamento, rotulo: ROTULO_SAIDAS, valores: mostrados.map((m) => m.abaixoDaLinha.saidas) },
  ];
}

const PERCENTUAL = new Intl.NumberFormat('pt-BR', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Fração já na casa que será exibida, sem -0. */
const arredondada = (v: number) => Math.round(v * 1000) / 1000 || 0;

export function formatarPercentual(v: number | null): string {
  return v === null || !Number.isFinite(v) ? '—' : PERCENTUAL.format(arredondada(v));
}

export function formatarVariacao(v: number | null): string {
  const texto = formatarPercentual(v);
  return texto !== '—' && arredondada(v as number) > 0 ? `+${texto}` : texto;
}

/** "dez/26", para caber uma coluna por mês. */
export const mesCurto = (competencia: string) => `${nomeDoMes(competencia, false).slice(0, 3)}/${competencia.slice(2, 4)}`;

/** Títulos das colunas de valor: "Valor" quando só o mês escolhido aparece. */
export const colunasDeValor = (meses: DreMes[], colunas = meses.length) =>
  (colunas === 1 ? ['Valor'] : meses.slice(-colunas).map((m) => mesCurto(m.competencia)));

const ANALISE = ['% da receita', 'Variação vs. mês anterior'];

export function montarAbasDre(
  perfil: string, meses: DreMes[], regime: Regime | null, colunas = meses.length,
): SheetSpec[] {
  const mostrados = meses.slice(-colunas);
  const periodo = mostrados.length === 1
    ? nomeDoMes(mostrados[0].competencia)
    : `${nomeDoMes(mostrados[0].competencia)} a ${nomeDoMes(mostrados[mostrados.length - 1].competencia)}`;
  return [{
    name: 'DRE',
    aoa: [
      ['Linha', ...colunasDeValor(meses, colunas), ...ANALISE],
      ...linhasDaTabela(meses, regime, colunas).map((l) => [
        l.rotulo, ...l.valores, formatarPercentual(l.percentual), formatarVariacao(l.variacao),
      ]),
      [],
      [ROTULO_ABAIXO],
      ...linhasAbaixoDaLinha(meses, colunas).map((l) => [l.rotulo, ...l.valores]),
      [],
      [`Perfil: ${perfil} · ${periodo}`],
    ],
  }];
}

/** A fonte padrão do jsPDF não tem o sinal de menos tipográfico. */
const paraPdf = (texto: string) => texto.replace(/−/g, '-');

/** Colunas de número por tabela: o A4 em retrato não comporta 12 meses lado a lado. */
const COLUNAS_POR_BLOCO = 5;

export function montarSecoesDre(meses: DreMes[], regime: Regime | null, colunas = meses.length): SecaoPdf[] {
  const linhas = linhasDaTabela(meses, regime, colunas);
  const abaixo = linhasAbaixoDaLinha(meses, colunas);
  const titulos = [...colunasDeValor(meses, colunas), '% da receita', 'Variação'];
  const celulas = linhas.map((l) => [
    ...l.valores.map(formatarBRL), formatarPercentual(l.percentual), formatarVariacao(l.variacao),
  ]);
  const celulasAbaixo = abaixo.map((l) => l.valores.map(formatarBRL));
  const inicios = Array.from({ length: Math.ceil(titulos.length / COLUNAS_POR_BLOCO) }, (_, i) => i * COLUNAS_POR_BLOCO);
  const blocos = inicios.map((de) => ({
    cabecalho: ['Linha', ...titulos.slice(de, de + COLUNAS_POR_BLOCO)],
    linhas: linhas.map((l, i) => [paraPdf(l.rotulo), ...celulas[i].slice(de, de + COLUNAS_POR_BLOCO)]),
    destaque: linhas.flatMap((l, i) => (l.destaque ? [i] : [])),
  }));
  const titulosDosMeses = colunasDeValor(meses, colunas);
  const blocosAbaixo = inicios.filter((de) => de < titulosDosMeses.length).map((de) => ({
    titulo: de === 0 ? ROTULO_ABAIXO : undefined,
    cabecalho: ['Linha', ...titulosDosMeses.slice(de, de + COLUNAS_POR_BLOCO)],
    linhas: abaixo.map((l, i) => [l.rotulo, ...celulasAbaixo[i].slice(de, de + COLUNAS_POR_BLOCO)]),
  }));
  return [...blocos, ...blocosAbaixo];
}

export async function exportarDrePdf(
  perfil: string, meses: DreMes[], regime: Regime | null, colunas = meses.length,
): Promise<void> {
  const { competencia } = meses[meses.length - 1];
  const comparacao = colunas === 1 ? '' : `\nComparação de ${colunas} meses`;
  await exportarTabelasPdf(
    `dre-${competencia.slice(0, 7)}.pdf`, 'DRE gerencial - Financy',
    `Perfil: ${perfil}\nMês: ${nomeDoMes(competencia)}${comparacao}`, montarSecoesDre(meses, regime, colunas),
  );
}

export function situacaoDoLancamento(l: Pick<Lancamento, 'tipo' | 'status'>): string {
  if (l.status === 'pendente') return 'Pendente';
  return l.tipo === 'receita' ? 'Recebida' : 'Paga';
}

/** Grupo da DRE de uma categoria ao trocar o tipo: o banco recusa o que o tipo não permite. */
export function grupoAoTrocarTipo(grupo: GrupoDre, tipo: TipoLancamento | 'ambos'): GrupoDre {
  return gruposPermitidos(tipo).includes(grupo) ? grupo : grupoPadrao(tipo);
}
