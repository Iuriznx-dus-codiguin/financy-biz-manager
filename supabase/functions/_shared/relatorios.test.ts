import { describe, expect, it } from 'vitest';
import type { LancamentoCategorizado } from './orcamento.ts';
import { evolucaoMensal, gastosPorCategoria } from './relatorios.ts';

const l = (parcial: Partial<LancamentoCategorizado>): LancamentoCategorizado => ({
  tipo: 'despesa',
  valor: 0,
  status: 'paga',
  data: '2026-12-10',
  categoria: 'mercado',
  ...parcial,
});

describe('relatórios', () => {
  it('gastos por categoria só pagos', () => {
    const ls = [
      l({ categoria: 'lazer', valor: 100 }),
      l({ valor: 300 }),
      l({ valor: 200, status: 'pendente' }),
      l({ tipo: 'receita', categoria: 'salario', valor: 5000 }),
      l({ valor: 999, data: '2026-11-30' }),
    ];
    expect(gastosPorCategoria(ls, '2026-12-01', '2026-12-31')).toEqual([
      { chave: 's:mercado', categoria: 'mercado', categoria_personalizada: null, valor: 300, percentual: 75 },
      { chave: 's:lazer', categoria: 'lazer', categoria_personalizada: null, valor: 100, percentual: 25 },
    ]);
  });

  it('categoria personalizada não se mistura com o slug; percentual com uma casa', () => {
    const ls = [
      l({ categoria: 'outros', categoria_personalizada: 'Pets', valor: 0.2 }),
      l({ categoria: 'outros', categoria_personalizada: '', valor: 0.1 }),
    ];
    expect(gastosPorCategoria(ls, '2026-12-01', '2026-12-31')).toEqual([
      { chave: 'p:Pets', categoria: 'outros', categoria_personalizada: 'Pets', valor: 0.2, percentual: 66.7 },
      { chave: 's:outros', categoria: 'outros', categoria_personalizada: null, valor: 0.1, percentual: 33.3 },
    ]);
  });

  it('sem gasto, lista vazia', () => {
    expect(gastosPorCategoria([], '2026-12-01', '2026-12-31')).toEqual([]);
    expect(gastosPorCategoria([l({ valor: 0 })], '2026-12-01', '2026-12-31')).toEqual([]);
  });

  it('evolução', () => {
    const ls = [
      l({ tipo: 'receita', valor: 1000, data: '2026-07-01' }),
      l({ valor: 400, data: '2026-07-31' }),
      l({ valor: 50, data: '2026-08-15' }),
      l({ valor: 10, data: '2026-10-05' }),
      l({ valor: 20, data: '2026-11-05' }),
      l({ tipo: 'receita', valor: 0.3, data: '2026-12-31' }),
      l({ valor: 0.1, data: '2026-12-01' }),
      l({ valor: 700, data: '2026-12-02', status: 'pendente' }),
      l({ valor: 999, data: '2026-06-30' }),
    ];
    expect(evolucaoMensal(ls, '2026-12-22', 6)).toEqual([
      { mes: '2026-07-01', receitas: 1000, despesas: 400, resultado: 600 },
      { mes: '2026-08-01', receitas: 0, despesas: 50, resultado: -50 },
      { mes: '2026-09-01', receitas: 0, despesas: 0, resultado: 0 },
      { mes: '2026-10-01', receitas: 0, despesas: 10, resultado: -10 },
      { mes: '2026-11-01', receitas: 0, despesas: 20, resultado: -20 },
      { mes: '2026-12-01', receitas: 0.3, despesas: 0.1, resultado: 0.2 },
    ]);
  });
});
