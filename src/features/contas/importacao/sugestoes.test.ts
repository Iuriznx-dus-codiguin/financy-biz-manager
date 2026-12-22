import { describe, expect, it } from 'vitest';
import type { Lancamento } from '@/features/financeiro/modelo';
import { historicoDeCategorias, idsPossiveisDuplicados, sugerirParaTransacao, sugestaoValida } from './sugestoes';

const lanc = (extra: Partial<Lancamento>): Lancamento => ({
  id: 1, tipo: 'despesa', descricao: 'Uber trip 1', valor: 20, categoria: 'transporte', categoriaPersonalizada: null,
  data: '2026-12-10', dataPagamento: '2026-12-10', competencia: null, status: 'paga', contaId: 'c1', contraparte: null,
  formaPagamento: 'pix', origem: null, parcela: null, recorrente: false, tipoRecorrencia: null, statusRecorrencia: null,
  dashboardId: 'd1', ...extra,
});

describe('historicoDeCategorias e sugestões', () => {
  const historico = historicoDeCategorias([
    lanc({ id: 1 }),
    lanc({ id: 2, descricao: 'Bico', tipo: 'receita', categoria: 'transporte' }), // slug que não é de receita: fora
    lanc({ id: 3, descricao: 'Coisa', categoria: 'outros' }), // sem informação: fora
    lanc({ id: 4, descricao: 'Feira', categoria: 'alimentacao', categoriaPersonalizada: 'Hortifruti' }), // personalizada: fora
  ], 'personal');

  it('só entram lançamentos com categoria do catálogo do perfil e do mesmo tipo', () => {
    expect(historico.despesa).toEqual([{ descricao: 'Uber trip 1', categoria: 'transporte' }]);
    expect(historico.receita).toEqual([]);
  });

  it('a sugestão usa o histórico do tipo do valor (despesa para negativo, receita para positivo)', () => {
    expect(sugerirParaTransacao('UBER *TRIP 99', -20, historico)).toBe('transporte');
    expect(sugerirParaTransacao('UBER *TRIP 99', 20, historico)).toBeNull();
  });

  it('sugestão fora do catálogo do tipo é descartada', () => {
    expect(sugestaoValida('transporte', -1, 'personal')).toBe('transporte');
    expect(sugestaoValida('transporte', 1, 'personal')).toBeNull();
    expect(sugestaoValida(null, -1, 'personal')).toBeNull();
  });
});

describe('idsPossiveisDuplicados', () => {
  it('marca só a transação com lançamento do mesmo valor, tipo e conta a até 2 dias', () => {
    const lancamentos = [lanc({ valor: 35.9, data: '2026-12-10', contaId: 'c1' }), lanc({ id: 2, valor: 50, tipo: 'receita', contaId: 'c1' })];
    const ids = idsPossiveisDuplicados([
      { id: 'a', data: '2026-12-11', valor: -35.9, conta_id: 'c1' },
      { id: 'b', data: '2026-12-11', valor: 35.9, conta_id: 'c1' }, // sinal trocado
      { id: 'c', data: '2026-12-14', valor: -35.9, conta_id: 'c1' }, // longe demais
      { id: 'd', data: '2026-12-10', valor: -35.9, conta_id: 'c2' }, // outra conta
      { id: 'e', data: '2026-12-10', valor: 50, conta_id: 'c1' },
    ], lancamentos, 'principal');
    expect([...ids].sort()).toEqual(['a', 'e']);
  });
});
