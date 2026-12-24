import { describe, expect, it } from 'vitest';
import { deLinhaContato, deLinhaMembro } from './modelo';

describe('deLinhaContato', () => {
  it('mapeia o contato e deixa os campos vazios como null', () => {
    expect(deLinhaContato({
      id: 'ct1', nome: 'Maria Silva', nome_normalizado: 'maria silva', tipo: 'ambos', documento: '123',
      email: '', telefone: null,
    })).toEqual({
      id: 'ct1', nome: 'Maria Silva', tipo: 'ambos', documento: '123', email: null, telefone: null,
    });
  });
});

const linha = {
  id: 'm1', nome: 'João', salario: '2500.50', periodicidade: 'quinzenal', tipo: 'pro_labore', dia_pagamento: 20,
  status: 'ativo',
};

describe('deLinhaMembro', () => {
  it('salario vira valor e status ativo vira booleano', () => {
    expect(deLinhaMembro(linha)).toEqual({
      id: 'm1', nome: 'João', tipo: 'pro_labore', valor: 2500.5, periodicidade: 'quinzenal', diaPagamento: 20, ativo: true,
    });
  });

  it('sem tipo nem dia_pagamento (antes da migração): funcionário no dia 5; inativo', () => {
    const { tipo: _tipo, dia_pagamento: _dia, ...antiga } = linha;
    expect(deLinhaMembro({ ...antiga, status: 'inativo' })).toMatchObject({
      tipo: 'funcionario', diaPagamento: 5, ativo: false,
    });
  });

  it('periodicidade desconhecida vale mensal, como no banco', () => {
    expect(deLinhaMembro({ ...linha, periodicidade: 'anual' }).periodicidade).toBe('mensal');
  });
});
