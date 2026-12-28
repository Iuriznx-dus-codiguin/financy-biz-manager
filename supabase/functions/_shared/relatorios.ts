// Agregações dos relatórios: gastos por categoria e evolução mensal. Pura e testada em relatorios.test.ts; o front
// a reexporta em src/shared/lib/relatorios.ts.
// Só lançamentos pagos, pela `data`: a mesma regra do resultado do período (spec §5.2).
// Todo cálculo em centavos inteiros; o retorno é em reais.
import { deCentavos, paraCentavos } from './dinheiro.ts';
import { type DataISO, fimDoMes, inicioDoMes, somarMeses } from './datas.ts';
import { type LancamentoRegra, resultadoDoPeriodo } from './financeiro.ts';
import { chaveDaCategoria, type LancamentoCategorizado } from './orcamento.ts';

export interface GastoCategoria {
  chave: string;
  categoria: string;
  categoria_personalizada: string | null;
  valor: number;
  /** Sobre o total do intervalo, com uma casa decimal. */
  percentual: number;
}

export interface MesEvolucao {
  /** Dia 1 do mês (AAAA-MM-01). */
  mes: string;
  receitas: number;
  despesas: number;
  resultado: number;
}

/** Despesas pagas com `data` em [inicio, fim], por categoria, da maior para a menor. */
export function gastosPorCategoria(ls: LancamentoCategorizado[], inicio: DataISO, fim: DataISO): GastoCategoria[] {
  const grupos = new Map<string, { categoria: string; categoria_personalizada: string | null; centavos: number }>();
  let total = 0;
  for (const l of ls) {
    if (l.tipo !== 'despesa' || l.status !== 'paga' || l.data < inicio || l.data > fim) continue;
    const chave = chaveDaCategoria(l.categoria, l.categoria_personalizada);
    const grupo = grupos.get(chave) ?? {
      categoria: l.categoria,
      categoria_personalizada: l.categoria_personalizada || null,
      centavos: 0,
    };
    const centavos = paraCentavos(l.valor);
    grupo.centavos += centavos;
    total += centavos;
    grupos.set(chave, grupo);
  }
  if (total === 0) return [];
  return [...grupos]
    .sort(([, a], [, b]) => b.centavos - a.centavos)
    .map(([chave, { centavos, ...categoria }]) => ({
      chave,
      ...categoria,
      valor: deCentavos(centavos),
      percentual: Math.round((centavos * 1000) / total) / 10,
    }));
}

/** Os `meses` meses que terminam no mês de `ultimoMes`, em ordem cronológica; mês sem lançamento vem zerado. */
export function evolucaoMensal(ls: LancamentoRegra[], ultimoMes: DataISO, meses: number): MesEvolucao[] {
  const ultimo = inicioDoMes(ultimoMes);
  return Array.from({ length: meses }, (_, i) => {
    const mes = somarMeses(ultimo, i - meses + 1);
    return { mes, ...resultadoDoPeriodo(ls, mes, fimDoMes(mes)) };
  });
}
