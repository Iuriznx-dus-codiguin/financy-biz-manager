import { describe, expect, it } from 'vitest';
import { inicialDeFallback, rascunhoParaFormulario } from './rascunhoParaFormulario';

describe('rascunhoParaFormulario', () => {
  it('mapeia os campos preenchidos', () => {
    expect(rascunhoParaFormulario({
      tipo: 'despesa', valor: 300, descricao: 'Tênis', categoria: 'compras', data: '2026-12-17',
      status: 'paga', contaId: 'c2', parcelas: 3, contraparte: 'Loja',
    })).toEqual({
      tipo: 'despesa', valor: 300, descricao: 'Tênis', categoria: 'compras', data: '2026-12-17',
      status: 'paga', contaId: 'c2', parcelas: 3, contraparte: 'Loja',
    });
  });

  it('omite o que a IA não identificou', () => {
    const r = rascunhoParaFormulario({
      tipo: 'receita', valor: null, descricao: '', categoria: null, data: '2026-12-17',
      status: 'pendente', contaId: null, parcelas: null, contraparte: null,
    });
    expect(r).toEqual({ tipo: 'receita', descricao: '', data: '2026-12-17', status: 'pendente' });
  });
});

describe('inicialDeFallback', () => {
  it('leva o texto digitado para a descrição', () => {
    expect(inicialDeFallback('  almoço 35 ')).toEqual({ descricao: 'almoço 35' });
    expect(inicialDeFallback('x'.repeat(200)).descricao).toHaveLength(120);
  });
  it('sem texto (só foto) abre o formulário vazio', () => {
    expect(inicialDeFallback('  ')).toEqual({});
  });
});
