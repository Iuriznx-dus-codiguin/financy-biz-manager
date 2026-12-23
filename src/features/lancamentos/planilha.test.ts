import { describe, expect, it } from 'vitest';
import type { Lancamento } from '@/features/financeiro/modelo';
import { linhasParaExportar, lancamentosDaPlanilha } from './planilha';

describe('lancamentosDaPlanilha', () => {
  it('lê tipo, valor com vírgula e data brasileira; ignora linha sem descrição, valor ou tipo', () => {
    const { validos, ignoradas } = lancamentosDaPlanilha([
      { tipo: 'Entrada', data: '05/12/2026', descricao: 'Venda', valor: '1.500,50', cliente_fornecedor: 'Ana', status: 'pendente' },
      { tipo: 'gasto', data: '2026-12-06', descricao: 'Luz', valor: 120 },
      { tipo: 'despesa', descricao: '', valor: 10 },
      { tipo: 'despesa', descricao: 'Zerada', valor: 0 },
      { descricao: 'Sem tipo', valor: 10 },
    ], 'd1');
    expect(ignoradas).toBe(3);
    expect(validos).toHaveLength(2);
    expect(validos[0]).toMatchObject({ tipo: 'receita', valor: 1500.5, data: '2026-12-05', contraparte: 'Ana', status: 'pendente', dashboardId: 'd1' });
    expect(validos[1]).toMatchObject({ tipo: 'despesa', categoria: 'outros', status: 'paga', formaPagamento: 'pix', contaId: null });
  });

  it('planilha antiga sem coluna tipo usa o tipo padrão e as colunas cliente/fornecedor', () => {
    const { validos } = lancamentosDaPlanilha([{ descricao: 'Aluguel', valor: 900, fornecedor: 'Imob' }], 'd1', 'despesa');
    expect(validos[0]).toMatchObject({ tipo: 'despesa', contraparte: 'Imob' });
  });
});

describe('linhasParaExportar', () => {
  it('exporta a categoria personalizada quando houver', () => {
    const l = { tipo: 'despesa', data: '2026-12-01', descricao: 'Ração', categoria: 'outros', categoriaPersonalizada: 'Pets', contraparte: null, valor: 40, formaPagamento: 'pix', status: 'paga' } as Lancamento;
    expect(linhasParaExportar([l])[0]).toMatchObject({ categoria: 'Pets', cliente_fornecedor: '', valor: 40 });
  });
});

describe('ida e volta da categoria personalizada', () => {
  const catalogo = { perfil: 'personal' as const, personalizadas: [{ nome: 'Pets', tipo: 'despesa' as const }] };
  const base = { data: '2026-12-01', descricao: 'Ração', contraparte: null, valor: 40, formaPagamento: 'pix', status: 'paga' };

  it('o que foi exportado como personalizada volta como personalizada', () => {
    const l = { ...base, tipo: 'despesa', categoria: 'outros', categoriaPersonalizada: 'Pets' } as Lancamento;
    const { validos } = lancamentosDaPlanilha(linhasParaExportar([l]), 'd1', undefined, catalogo);
    expect(validos[0]).toMatchObject({ categoria: 'outros', categoriaPersonalizada: 'Pets' });
  });

  it('slug do catálogo, nome desconhecido e personalizada de outro tipo ficam como vieram', () => {
    const { validos } = lancamentosDaPlanilha([
      { tipo: 'despesa', descricao: 'a', valor: 1, categoria: 'lazer' },
      { tipo: 'despesa', descricao: 'b', valor: 1, categoria: 'Qualquer' },
      { tipo: 'receita', descricao: 'c', valor: 1, categoria: 'Pets' },
    ], 'd1', undefined, catalogo);
    expect(validos.map((v) => [v.categoria, v.categoriaPersonalizada]))
      .toEqual([['lazer', null], ['Qualquer', null], ['Pets', null]]);
  });
});
