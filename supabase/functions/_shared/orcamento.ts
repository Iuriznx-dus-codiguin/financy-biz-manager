// Orçamento mensal por categoria, spec §10. Pura e testada em orcamento.test.ts; o front a reexporta em
// src/shared/lib/orcamento.ts. Gasto = despesas pagas e pendentes com `data` no mês. Transferências (inclusive
// pagamento de fatura e aporte a objetivo) não são lançamentos, então nunca entram.
// Todo cálculo em centavos inteiros; o retorno é em reais.
import { deCentavos, paraCentavos } from './dinheiro.ts';
import { type DataISO, fimDoMes, inicioDoMes, somarMeses } from './datas.ts';
import type { LancamentoRegra } from './financeiro.ts';

export interface LancamentoCategorizado extends LancamentoRegra {
  categoria: string;
  categoria_personalizada?: string | null;
}

/** '' em categoria_personalizada = sem personalizada (mesma convenção da tabela orcamentos). */
export interface OrcamentoRegra {
  categoria: string;
  categoria_personalizada: string;
  valor_mensal: number;
}

export type NivelOrcamento = 'ok' | 'atencao' | 'estourado';

export interface ItemOrcamento {
  chave: string;
  categoria: string;
  categoria_personalizada: string;
  orcado: number;
  gasto: number;
  /** Negativo quando o gasto passa do orçado. */
  restante: number;
  /** Inteiro, arredondado para baixo. */
  percentual: number;
  nivel: NivelOrcamento;
}

export interface ResumoOrcamento {
  mes: string;
  /** Em ordem decrescente de percentual. */
  itens: ItemOrcamento[];
  orcado: number;
  gasto: number;
  percentual: number;
  pior: ItemOrcamento | null;
  /** Gasto do mês nas categorias sem orçamento. */
  foraDoOrcamento: number;
}

export interface SugestaoOrcamento {
  categoria: string;
  categoria_personalizada: string;
  valor_mensal: number;
}

const PREFIXO_PERSONALIZADA = 'p:';
const PREFIXO_SLUG = 's:';
const PERCENTUAL_DE_ATENCAO = 80;

/** 'p:<nome>' quando há categoria personalizada; senão 's:<slug>'. */
export function chaveDaCategoria(categoria: string, personalizada?: string | null): string {
  return personalizada ? `${PREFIXO_PERSONALIZADA}${personalizada}` : `${PREFIXO_SLUG}${categoria}`;
}

/** Caminho inverso da chave, como o formulário grava: personalizada vai em `outros` + nome. */
function categoriaDaChave(chave: string): { categoria: string; categoria_personalizada: string } {
  return chave.startsWith(PREFIXO_PERSONALIZADA)
    ? { categoria: 'outros', categoria_personalizada: chave.slice(PREFIXO_PERSONALIZADA.length) }
    : { categoria: chave.slice(PREFIXO_SLUG.length), categoria_personalizada: '' };
}

function percentualInteiro(gasto: number, orcado: number): number {
  return orcado > 0 ? Math.floor((gasto * 100) / orcado) : 0;
}

function nivelEmCentavos(gasto: number, orcado: number): NivelOrcamento {
  if (gasto >= orcado) return 'estourado';
  return gasto * 100 >= orcado * PERCENTUAL_DE_ATENCAO ? 'atencao' : 'ok';
}

export function nivelDoOrcamento(gasto: number, orcado: number): NivelOrcamento {
  return nivelEmCentavos(paraCentavos(gasto), paraCentavos(orcado));
}

/** Despesas (pagas e pendentes) com `data` no mês, em centavos por chave de categoria. */
function centavosDoMes(ls: LancamentoCategorizado[], mes: DataISO): Map<string, number> {
  const inicio = inicioDoMes(mes);
  const fim = fimDoMes(mes);
  const totais = new Map<string, number>();
  for (const l of ls) {
    if (l.tipo !== 'despesa' || l.data < inicio || l.data > fim) continue;
    const chave = chaveDaCategoria(l.categoria, l.categoria_personalizada);
    totais.set(chave, (totais.get(chave) ?? 0) + paraCentavos(l.valor));
  }
  return totais;
}

export function gastosDoMesPorCategoria(ls: LancamentoCategorizado[], mes: string): Map<string, number> {
  return new Map([...centavosDoMes(ls, mes)].map(([chave, centavos]) => [chave, deCentavos(centavos)]));
}

export function resumoDoOrcamento(
  orcamentos: OrcamentoRegra[],
  ls: LancamentoCategorizado[],
  mes: string,
): ResumoOrcamento {
  const gastos = centavosDoMes(ls, mes);
  let orcadoTotal = 0;
  let gastoTotal = 0;
  const itens = orcamentos.map((o): ItemOrcamento => {
    const chave = chaveDaCategoria(o.categoria, o.categoria_personalizada);
    const orcado = paraCentavos(o.valor_mensal);
    const gasto = gastos.get(chave) ?? 0;
    orcadoTotal += orcado;
    gastoTotal += gasto;
    return {
      chave,
      categoria: o.categoria,
      categoria_personalizada: o.categoria_personalizada,
      orcado: deCentavos(orcado),
      gasto: deCentavos(gasto),
      restante: deCentavos(orcado - gasto),
      percentual: percentualInteiro(gasto, orcado),
      nivel: nivelEmCentavos(gasto, orcado),
    };
  });
  itens.sort((a, b) => b.percentual - a.percentual);

  const orcadas = new Set(itens.map((i) => i.chave));
  let fora = 0;
  for (const [chave, centavos] of gastos) {
    if (!orcadas.has(chave)) fora += centavos;
  }

  return {
    mes,
    itens,
    orcado: deCentavos(orcadoTotal),
    gasto: deCentavos(gastoTotal),
    percentual: percentualInteiro(gastoTotal, orcadoTotal),
    pior: itens[0] ?? null,
    foraDoOrcamento: deCentavos(fora),
  };
}

/** Totais de `meses` meses divididos por `meses`, arredondados para cima em reais inteiros; só valores > 0. */
function sugestoes(totais: Map<string, number>, meses: number): SugestaoOrcamento[] {
  return [...totais]
    .map(([chave, centavos]) => ({ ...categoriaDaChave(chave), valor_mensal: Math.ceil(centavos / (meses * 100)) }))
    .filter((s) => s.valor_mensal > 0)
    .sort((a, b) => b.valor_mensal - a.valor_mensal);
}

/** Média dos `meses` meses cheios antes de `mes`; mês sem gasto conta como zero. */
export function sugestaoPelaMedia(ls: LancamentoCategorizado[], mes: string, meses = 3): SugestaoOrcamento[] {
  const totais = new Map<string, number>();
  for (let atras = 1; atras <= meses; atras++) {
    for (const [chave, centavos] of centavosDoMes(ls, somarMeses(inicioDoMes(mes), -atras))) {
      totais.set(chave, (totais.get(chave) ?? 0) + centavos);
    }
  }
  return sugestoes(totais, meses);
}

export function gastosDoMesAnterior(ls: LancamentoCategorizado[], mes: string): SugestaoOrcamento[] {
  return sugestaoPelaMedia(ls, mes, 1);
}

/** Por mês: o total orçado e o gasto do mês nas categorias que têm orçamento. */
export function orcadoRealizado(
  orcamentos: OrcamentoRegra[],
  ls: LancamentoCategorizado[],
  meses: string[],
): { mes: string; orcado: number; realizado: number }[] {
  return meses.map((mes) => {
    const { orcado, gasto } = resumoDoOrcamento(orcamentos, ls, mes);
    return { mes, orcado, realizado: gasto };
  });
}
