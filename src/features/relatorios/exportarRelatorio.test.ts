import { describe, expect, it } from 'vitest';
import { resumoDoOrcamento } from '@/shared/lib/orcamento';
import { montarAbas, type DadosRelatorio } from './exportarRelatorio';

const dados: DadosRelatorio = {
  perfil: 'Pessoal',
  mes: '2026-12-01',
  gastos: [
    { chave: 's:moradia', categoria: 'moradia', categoria_personalizada: null, valor: 450, percentual: 77.6 },
    { chave: 'p:Pets', categoria: 'outros', categoria_personalizada: 'Pets', valor: 130, percentual: 22.4 },
  ],
  evolucao: [
    { mes: '2026-11-01', receitas: 3200, despesas: 1180.5, resultado: 2019.5 },
    { mes: '2026-12-01', receitas: 0, despesas: 580, resultado: -580 },
  ],
  orcado: resumoDoOrcamento(
    [{ categoria: 'moradia', categoria_personalizada: '', valor_mensal: 1200 }],
    [{ tipo: 'despesa', valor: 450, status: 'paga', data: '2026-12-04', categoria: 'moradia' }],
    '2026-12-01',
  ),
};

describe('montarAbas', () => {
  const abas = montarAbas(dados);

  it('gera as três abas, na ordem', () => {
    expect(abas.map((a) => a.name)).toEqual(['Gastos por categoria', 'Entradas x gastos', 'Orçado x realizado']);
  });

  it('tem uma linha por categoria, com o nome para exibir e os valores em número', () => {
    expect(abas[0].aoa).toEqual([
      ['Categoria', 'Valor', 'Percentual (%)'],
      ['Moradia', 450, 77.6],
      ['Pets', 130, 22.4],
    ]);
  });

  it('tem uma linha por mês, com os valores em número', () => {
    expect(abas[1].aoa).toEqual([
      ['Mês', 'Entradas', 'Gastos', 'Sobrou'],
      ['novembro de 2026', 3200, 1180.5, 2019.5],
      ['dezembro de 2026', 0, 580, -580],
    ]);
  });

  it('tem uma linha por categoria com orçamento, com os valores em número', () => {
    expect(abas[2].aoa).toEqual([
      ['Categoria', 'Orçado', 'Realizado', 'Percentual (%)'],
      ['Moradia', 1200, 450, 37],
    ]);
  });
});

describe('montarAbas sem orçamento', () => {
  it('omite a aba de orçado quando não há limite (ou a leitura falhou)', () => {
    const abas = montarAbas({ ...dados, orcado: resumoDoOrcamento([], [], '2026-12-01') });
    expect(abas.map((a) => a.name)).toEqual(['Gastos por categoria', 'Entradas x gastos']);
  });
});
