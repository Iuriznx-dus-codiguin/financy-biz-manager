import { describe, expect, it } from 'vitest';
import {
  chaveDaCategoria,
  gastosDoMesAnterior,
  gastosDoMesPorCategoria,
  type LancamentoCategorizado,
  nivelDoOrcamento,
  orcadoRealizado,
  type OrcamentoRegra,
  resumoDoOrcamento,
  sugestaoPelaMedia,
} from './orcamento';

const MES = '2026-12-01';

const despesa = (
  categoria: string,
  valor: number,
  data: string,
  extra: Partial<LancamentoCategorizado> = {},
): LancamentoCategorizado => ({ tipo: 'despesa', status: 'paga', categoria, valor, data, ...extra });

const orcamento = (categoria: string, valor_mensal: number, categoria_personalizada = ''): OrcamentoRegra => ({
  categoria,
  categoria_personalizada,
  valor_mensal,
});

const ORCAMENTOS = [orcamento('mercado', 600), orcamento('lazer', 100), orcamento('transporte', 200)];

const HISTORICO = [
  despesa('mercado', 300, '2026-09-10'),
  despesa('mercado', 330, '2026-10-10'),
  despesa('mercado', 360, '2026-11-10'),
  despesa('lazer', 100, '2026-11-20'),
  despesa('mercado', 999, '2026-12-02'),
];

describe('chaveDaCategoria', () => {
  it('usa o nome da personalizada quando houver; vazia ou nula vale o slug', () => {
    expect(chaveDaCategoria('outros', 'Pets')).toBe('p:Pets');
    expect(chaveDaCategoria('outros', '')).toBe('s:outros');
    expect(chaveDaCategoria('outros', null)).toBe('s:outros');
    expect(chaveDaCategoria('mercado')).toBe('s:mercado');
  });
});

describe('gastosDoMesPorCategoria', () => {
  it('gasto conta pagas e pendentes pela data', () => {
    const gastos = gastosDoMesPorCategoria([
      despesa('mercado', 300, '2026-12-05'),
      despesa('mercado', 200, '2026-12-28', { status: 'pendente' }),
      despesa('mercado', 999, '2026-11-30'),
      despesa('salario', 5000, '2026-12-05', { tipo: 'receita' }),
    ], MES);
    expect([...gastos]).toEqual([['s:mercado', 500]]);
  });

  it('personalizada separada de outros', () => {
    const gastos = gastosDoMesPorCategoria([
      despesa('outros', 80, '2026-12-03', { categoria_personalizada: 'Pets' }),
      despesa('outros', 20, '2026-12-04'),
    ], MES);
    expect(gastos.get('p:Pets')).toBe(80);
    expect(gastos.get('s:outros')).toBe(20);
  });

  it('parcelas no mês da data', () => {
    const parcelas = ['2026-11-29', '2026-12-29', '2027-01-29'].map((data) => despesa('casa', 100, data));
    expect(gastosDoMesPorCategoria(parcelas, MES).get('s:casa')).toBe(100);
  });
});

describe('resumoDoOrcamento', () => {
  it('resumo', () => {
    const resumo = resumoDoOrcamento(ORCAMENTOS, [
      despesa('mercado', 500, '2026-12-05'),
      despesa('lazer', 120, '2026-12-06'),
      despesa('transporte', 50, '2026-12-07'),
      despesa('saude', 70, '2026-12-08'),
    ], MES);
    expect(resumo.itens.map((i) => [i.categoria, i.percentual, i.nivel, i.restante])).toEqual([
      ['lazer', 120, 'estourado', -20],
      ['mercado', 83, 'atencao', 100],
      ['transporte', 25, 'ok', 150],
    ]);
    expect(resumo.itens[0]).toMatchObject({ chave: 's:lazer', categoria_personalizada: '', orcado: 100, gasto: 120 });
    expect(resumo).toMatchObject({ mes: MES, orcado: 900, gasto: 670, percentual: 74, foraDoOrcamento: 70 });
    expect(resumo.pior?.categoria).toBe('lazer');
  });

  it('sem orçamentos não há pior item e todo gasto fica fora', () => {
    const resumo = resumoDoOrcamento([], [despesa('saude', 70, '2026-12-08')], MES);
    expect(resumo).toMatchObject({ itens: [], orcado: 0, gasto: 0, percentual: 0, pior: null, foraDoOrcamento: 70 });
  });

  it('personalizada orçada não recebe o gasto de outros', () => {
    const resumo = resumoDoOrcamento([orcamento('outros', 100, 'Pets')], [
      despesa('outros', 80, '2026-12-03', { categoria_personalizada: 'Pets' }),
      despesa('outros', 20, '2026-12-04'),
    ], MES);
    expect(resumo).toMatchObject({ gasto: 80, foraDoOrcamento: 20 });
    expect(resumo.itens[0]).toMatchObject({ chave: 'p:Pets', categoria: 'outros', categoria_personalizada: 'Pets' });
  });
});

describe('nivelDoOrcamento', () => {
  it('limites do nível', () => {
    expect(nivelDoOrcamento(79.99, 100)).toBe('ok');
    expect(nivelDoOrcamento(80, 100)).toBe('atencao');
    expect(nivelDoOrcamento(99.99, 100)).toBe('atencao');
    expect(nivelDoOrcamento(100, 100)).toBe('estourado');
    // 0,70 + 0,10 = 0,7999999999999999 em ponto flutuante: ainda assim são 80% de 1.
    expect(nivelDoOrcamento(0.7 + 0.1, 1)).toBe('atencao');
  });

  it('soma 0,10 + 0,20 sem erro de ponto flutuante', () => {
    const resumo = resumoDoOrcamento(
      [orcamento('lazer', 0.3)],
      [despesa('lazer', 0.1, '2026-12-01'), despesa('lazer', 0.2, '2026-12-31')],
      MES,
    );
    expect(resumo.itens[0]).toMatchObject({ gasto: 0.3, restante: 0, percentual: 100, nivel: 'estourado' });
  });
});

describe('sugestões de limite', () => {
  it('sugestão pela média', () => {
    expect(sugestaoPelaMedia(HISTORICO, MES)).toEqual([
      { categoria: 'mercado', categoria_personalizada: '', valor_mensal: 330 },
      { categoria: 'lazer', categoria_personalizada: '', valor_mensal: 34 },
    ]);
  });

  it('respeita a quantidade de meses informada', () => {
    expect(sugestaoPelaMedia(HISTORICO, MES, 2).map((s) => s.valor_mensal)).toEqual([345, 50]);
  });

  it('gastos do mês anterior', () => {
    const sugestoes = gastosDoMesAnterior([
      despesa('outros', 10, '2026-11-02', { categoria_personalizada: 'Pets' }),
      despesa('mercado', 360.4, '2026-11-30'),
      despesa('lazer', 0, '2026-11-15'),
      despesa('saude', 50, '2026-10-31'),
    ], MES);
    expect(sugestoes).toEqual([
      { categoria: 'mercado', categoria_personalizada: '', valor_mensal: 361 },
      { categoria: 'outros', categoria_personalizada: 'Pets', valor_mensal: 10 },
    ]);
  });
});

describe('orcadoRealizado', () => {
  it('orçado × realizado em outubro e novembro', () => {
    const ls = [...HISTORICO, despesa('saude', 70, '2026-11-08')];
    expect(orcadoRealizado(ORCAMENTOS, ls, ['2026-10-01', '2026-11-01'])).toEqual([
      { mes: '2026-10-01', orcado: 900, realizado: 330 },
      { mes: '2026-11-01', orcado: 900, realizado: 460 },
    ]);
  });
});
