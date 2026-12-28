import { describe, expect, it } from 'vitest';
import {
  deLinhaDespesa, deLinhaReceita, formaPagamentoPadrao, paraLancamentoCartao, paraLancamentoDre, paraLinha, paraRegra, paraRegraCategorizada, statusNaConta,
  type Lancamento, type NovoLancamento,
} from './modelo';

const linhaReceita = {
  id: 7, descricao: 'Consultoria', valor: '35.90', categoria: 'servicos', categoria_personalizada: null,
  data: '2026-12-10', data_pagamento: null, competencia: '2026-12-01', status: 'pendente', conta_id: 'c1',
  cliente: 'Maria', forma_pagamento: 'pix', origem: 'whatsapp', parcela_numero: null, parcela_total: null,
  grupo_parcelamento: null, recorrente: null, tipo_recorrencia: null, status_recorrencia: null, dashboard_id: 'd1',
};

describe('deLinhaReceita / deLinhaDespesa', () => {
  it('mapeia cliente para contraparte e converte o valor em texto para número', () => {
    const l = deLinhaReceita(linhaReceita);
    expect(l).toMatchObject({
      id: 7, tipo: 'receita', valor: 35.9, contraparte: 'Maria', contaId: 'c1', competencia: '2026-12-01',
      dataPagamento: null, origem: 'whatsapp', parcela: null, recorrente: false, dashboardId: 'd1', status: 'pendente',
    });
  });

  it('monta a parcela quando há grupo e usa fornecedor na despesa', () => {
    const l = deLinhaDespesa({
      ...linhaReceita, cliente: undefined, fornecedor: 'Loja', parcela_numero: 2, parcela_total: 5,
      grupo_parcelamento: 'g1', status: 'paga', data_pagamento: '2026-12-11', recorrente: true,
      tipo_recorrencia: 'mensal', status_recorrencia: 'pendente',
    });
    expect(l).toMatchObject({
      tipo: 'despesa', contraparte: 'Loja', parcela: { numero: 2, total: 5, grupo: 'g1' }, dataPagamento: '2026-12-11',
      recorrente: true, tipoRecorrencia: 'mensal', statusRecorrencia: 'pendente',
    });
  });
});

describe('colunas do modo empresarial', () => {
  it('mapeia contato, vínculo, membro da folha, próxima data e dia âncora', () => {
    const l = deLinhaDespesa({
      ...linhaReceita, contato_id: 'ct1', vinculo_id: 'v1', equipe_membro_id: 'm1', proxima_data: '2027-01-05',
      configuracao_recorrencia: { dia_ancora: 5 },
    });
    expect(l).toMatchObject({
      contatoId: 'ct1', vinculoId: 'v1', equipeMembroId: 'm1', proximaData: '2027-01-05', diaAncora: 5,
    });
  });

  it('linha sem essas colunas (antes da migração) vira null', () => {
    expect(deLinhaReceita(linhaReceita)).toMatchObject({
      contatoId: null, vinculoId: null, equipeMembroId: null, proximaData: null, diaAncora: null,
    });
    expect(deLinhaReceita({ ...linhaReceita, configuracao_recorrencia: {} }).diaAncora).toBeNull();
  });
});

const novo: NovoLancamento = {
  tipo: 'despesa', descricao: 'Mercado', valor: 50, categoria: 'alimentacao', categoriaPersonalizada: null,
  data: '2026-12-10', competencia: null, status: 'paga', contaId: 'c1', contraparte: 'Mercado X',
  formaPagamento: 'pix', recorrente: false, tipoRecorrencia: null, statusRecorrencia: null, dashboardId: 'd1',
};

describe('paraLinha', () => {
  it('grava fornecedor (e não cliente) na despesa, sem id, origem nem colunas nulas desconhecidas', () => {
    const linha = paraLinha(novo);
    expect(linha).toMatchObject({ fornecedor: 'Mercado X', forma_pagamento: 'pix', conta_id: 'c1', dashboard_id: 'd1' });
    expect(linha).not.toHaveProperty('cliente');
    expect(linha).not.toHaveProperty('id');
    expect(linha).not.toHaveProperty('origem');
    expect(linha).not.toHaveProperty('competencia');
    expect(linha).not.toHaveProperty('status_recorrencia');
    expect(linha).not.toHaveProperty('parcelas');
  });

  it('grava cliente na receita e status_recorrencia só se recorrente', () => {
    expect(paraLinha({ ...novo, tipo: 'receita' })).toMatchObject({ cliente: 'Mercado X' });
    const recorrente = paraLinha({ ...novo, recorrente: true, tipoRecorrencia: 'mensal', statusRecorrencia: 'pendente' });
    expect(recorrente).toMatchObject({ recorrente: true, tipo_recorrencia: 'mensal', status_recorrencia: 'pendente' });
  });

  it('envia proxima_data só quando informada (null encerra a recorrência)', () => {
    expect(paraLinha(novo)).not.toHaveProperty('proxima_data');
    expect(paraLinha({ ...novo, recorrente: true, tipoRecorrencia: 'mensal', statusRecorrencia: 'paga', proximaData: '2027-01-10' }))
      .toMatchObject({ proxima_data: '2027-01-10' });
    expect(paraLinha({ ...novo, proximaData: null })).toMatchObject({ proxima_data: null });
  });

  it('envia contato_id só quando informado (null limpa; o banco religa pelo nome)', () => {
    expect(paraLinha(novo)).not.toHaveProperty('contato_id');
    expect(paraLinha({ ...novo, contatoId: 'c1' })).toMatchObject({ contato_id: 'c1' });
    expect(paraLinha({ ...novo, contatoId: null })).toMatchObject({ contato_id: null });
  });

  it('omite a conta quando não foi escolhida (o gatilho usa a principal)', () => {
    expect(paraLinha({ ...novo, contaId: null })).not.toHaveProperty('conta_id');
  });
});

describe('formaPagamentoPadrao', () => {
  it('cartão, dinheiro e o resto', () => {
    expect(formaPagamentoPadrao({ tipo: 'cartao_credito' })).toBe('cartao_credito');
    expect(formaPagamentoPadrao({ tipo: 'dinheiro' })).toBe('dinheiro');
    expect(formaPagamentoPadrao({ tipo: 'corrente' })).toBe('pix');
    expect(formaPagamentoPadrao(null)).toBe('pix');
  });
});

describe('statusNaConta', () => {
  it('no cartão é sempre paga (spec §5.3); fora dele, vale o escolhido', () => {
    expect(statusNaConta({ tipo: 'cartao_credito' }, 'pendente')).toBe('paga');
    expect(statusNaConta({ tipo: 'cartao_credito' }, 'paga')).toBe('paga');
    expect(statusNaConta({ tipo: 'corrente' }, 'pendente')).toBe('pendente');
    expect(statusNaConta({ tipo: 'dinheiro' }, 'paga')).toBe('paga');
    expect(statusNaConta(null, 'pendente')).toBe('pendente');
  });
});

describe('paraRegra / paraLancamentoCartao', () => {
  const l: Lancamento = {
    ...novo, contatoId: null, vinculoId: null, equipeMembroId: null, proximaData: null, diaAncora: null, id: 3, dataPagamento: '2026-12-11', origem: 'app', competencia: '2026-12-01',
    parcela: { numero: 1, total: 3, grupo: 'g' },
  };
  it('leva dataPagamento e contaId para as colunas', () => {
    expect(paraRegra(l)).toEqual({
      tipo: 'despesa', valor: 50, status: 'paga', data: '2026-12-10', data_pagamento: '2026-12-11',
      competencia: '2026-12-01', conta_id: 'c1',
    });
  });
  it('leva a parcela para o cartão', () => {
    expect(paraLancamentoCartao(l)).toEqual({
      tipo: 'despesa', valor: 50, data: '2026-12-10', competencia: '2026-12-01', parcela_total: 3,
    });
    expect(paraLancamentoCartao({ ...l, parcela: null }).parcela_total).toBeNull();
  });
});

describe('paraRegraCategorizada', () => {
  const linha = { ...linhaReceita, fornecedor: 'Pet Shop', categoria: 'outros', valor: '89.90' };

  it('acrescenta o slug e a personalizada à entrada da regra', () => {
    const l = deLinhaDespesa({ ...linha, categoria_personalizada: 'Pets' });
    expect(paraRegraCategorizada(l)).toEqual({ ...paraRegra(l), categoria: 'outros', categoria_personalizada: 'Pets' });
    expect(paraRegraCategorizada(l).valor).toBe(89.9);
  });

  it('sem personalizada, fica null', () => {
    expect(paraRegraCategorizada(deLinhaDespesa(linha)).categoria_personalizada).toBeNull();
  });
});

describe('paraLancamentoDre', () => {
  it('leva categoria, personalizada, contraparte e id à entrada da DRE', () => {
    const l = deLinhaDespesa({ ...linhaReceita, fornecedor: 'Pet Shop', categoria: 'outros', categoria_personalizada: 'Pets' });
    expect(paraLancamentoDre(l)).toEqual({
      ...paraRegra(l), id: 7, categoria: 'outros', categoria_personalizada: 'Pets', contraparte: 'Pet Shop',
    });
  });
});
