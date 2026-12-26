import { describe, expect, it } from 'vitest';
import {
  aPagarAReceber,
  dataEfetiva,
  resultadoDoPeriodo,
  saldoDaConta,
  saldoDisponivel,
  type ContaRegra,
  type LancamentoRegra,
  type TransferenciaRegra,
} from './financeiro';

const l = (p: Partial<LancamentoRegra> & Pick<LancamentoRegra, 'tipo' | 'valor' | 'data'>): LancamentoRegra => ({
  status: 'paga',
  ...p,
});

describe('dataEfetiva', () => {
  it('usa a data de pagamento quando existe', () => {
    expect(dataEfetiva(l({ tipo: 'despesa', valor: 1, data: '2026-12-01', data_pagamento: '2026-12-05' }))).toBe('2026-12-05');
    expect(dataEfetiva(l({ tipo: 'despesa', valor: 1, data: '2026-12-01', data_pagamento: null }))).toBe('2026-12-01');
  });
});

describe('resultadoDoPeriodo', () => {
  it('ignora pendentes e outros meses', () => {
    const ls = [
      l({ tipo: 'receita', valor: 1000, data: '2026-12-12' }),
      l({ tipo: 'receita', valor: 500, data: '2026-12-20', status: 'pendente' }),
      l({ tipo: 'despesa', valor: 0.1, data: '2026-12-10' }),
      l({ tipo: 'despesa', valor: 0.2, data: '2026-12-10' }),
      l({ tipo: 'despesa', valor: 300, data: '2026-11-30' }),
    ];
    expect(resultadoDoPeriodo(ls, '2026-12-01', '2026-12-31')).toEqual({ receitas: 1000, despesas: 0.3, resultado: 999.7 });
  });

  it('paga em outro mês conta no mês do pagamento', () => {
    const ls = [l({ tipo: 'despesa', valor: 80, data: '2027-01-03', competencia: '2026-12-01' })];
    expect(resultadoDoPeriodo(ls, '2026-12-01', '2026-12-31').despesas).toBe(0);
    expect(resultadoDoPeriodo(ls, '2027-01-01', '2027-01-31').despesas).toBe(80);
  });
});

describe('resultado pela data, saldo pela data efetiva', () => {
  const paga = l({ tipo: 'despesa', valor: 40, data: '2026-12-10', data_pagamento: '2027-01-05', conta_id: 'c1' });
  const conta: ContaRegra = { id: 'c1', tipo: 'corrente', saldo_inicial: 100 };

  it('o resultado usa a data do lançamento', () => {
    expect(resultadoDoPeriodo([paga], '2026-12-01', '2026-12-31').despesas).toBe(40);
    expect(resultadoDoPeriodo([paga], '2027-01-01', '2027-01-31').despesas).toBe(0);
  });

  it('o saldo usa a data efetiva (pagamento)', () => {
    expect(saldoDaConta(conta, [paga], [], '2026-12-31')).toBe(100);
    expect(saldoDaConta(conta, [paga], [], '2027-01-05')).toBe(60);
  });
});

describe('saldoDaConta', () => {
  const conta: ContaRegra = { id: 'c1', tipo: 'corrente', saldo_inicial: 100, data_saldo_inicial: '2026-12-01' };
  const ts: TransferenciaRegra[] = [
    { conta_origem_id: 'c2', conta_destino_id: 'c1', valor: 20, data: '2026-12-08' },
    { conta_origem_id: 'c1', conta_destino_id: 'c2', valor: 5, data: '2026-12-09' },
  ];
  const ls = [
    l({ tipo: 'receita', valor: 50, data: '2026-12-05', conta_id: 'c1' }),
    l({ tipo: 'despesa', valor: 30, data: '2026-12-06', conta_id: 'c1' }),
    l({ tipo: 'despesa', valor: 999, data: '2026-11-30', conta_id: 'c1' }),
    l({ tipo: 'despesa', valor: 40, data: '2026-12-18', conta_id: 'c1' }),
    l({ tipo: 'despesa', valor: 7, data: '2026-12-07', conta_id: 'c1', status: 'pendente' }),
  ];

  it('soma saldo inicial, lançamentos pagos e transferências até a data', () => {
    expect(saldoDaConta(conta, ls, ts, '2026-12-17')).toBe(135);
  });

  it('sem conta vai para a principal', () => {
    const semConta = [l({ tipo: 'receita', valor: 10, data: '2026-12-10', conta_id: null })];
    expect(saldoDaConta(conta, semConta, [], '2026-12-17', 'c1')).toBe(110);
    expect(saldoDaConta({ ...conta, id: 'c2' }, semConta, [], '2026-12-17', 'c1')).toBe(100);
    expect(saldoDaConta(conta, semConta, [], '2026-12-17')).toBe(100);
  });
});

describe('saldoDisponivel', () => {
  it('exclui cartão e arquivadas e usa a principal para lançamentos sem conta', () => {
    const contas: ContaRegra[] = [
      { id: 'a', tipo: 'corrente', saldo_inicial: 100, principal: true },
      { id: 'b', tipo: 'poupanca', saldo_inicial: 50 },
      { id: 'c', tipo: 'cartao_credito', saldo_inicial: 1000 },
      { id: 'd', tipo: 'dinheiro', saldo_inicial: 70, arquivada: true },
    ];
    const ls = [l({ tipo: 'despesa', valor: 25, data: '2026-12-10', conta_id: null })];
    expect(saldoDisponivel(contas, ls, [], '2026-12-17')).toBe(125);
  });
});

describe('aPagarAReceber', () => {
  it('separa em faixas por vencimento', () => {
    const p = (data: string, valor: number, tipo: 'receita' | 'despesa' = 'despesa') =>
      l({ tipo, valor, data, status: 'pendente' });
    const ls = [
      p('2026-12-10', 100),
      p('2026-12-17', 10),
      p('2026-12-24', 20),
      p('2027-01-10', 30),
      p('2027-02-20', 40),
      l({ tipo: 'despesa', valor: 5, data: '2026-12-12' }),
      p('2026-12-20', 200, 'receita'),
    ];
    const { pagar, receber } = aPagarAReceber(ls, '2026-12-17');
    expect(pagar).toEqual({ vencidos: 100, proximos7: 30, proximos30: 60, depois: 40, total: 200 });
    expect(receber).toEqual({ vencidos: 0, proximos7: 200, proximos30: 200, depois: 0, total: 200 });
  });
});
