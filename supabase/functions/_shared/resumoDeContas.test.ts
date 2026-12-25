import { describe, expect, it } from 'vitest';
import type { TransferenciaRegra } from './financeiro.ts';
import { type ContaComCartao, type LancamentoDeConta, resumoDeContas } from './resumoDeContas.ts';

const conta = (p: Partial<ContaComCartao> & Pick<ContaComCartao, 'id' | 'tipo'>): ContaComCartao => ({
  saldo_inicial: 0, data_saldo_inicial: null, principal: false, arquivada: false,
  limite: null, dia_fechamento: null, dia_vencimento: null, ...p,
});
const lanc = (p: Partial<LancamentoDeConta> & Pick<LancamentoDeConta, 'tipo' | 'valor' | 'data'>): LancamentoDeConta => ({
  status: 'paga', conta_id: null, data_pagamento: null, competencia: null, parcela_total: null, ...p,
});
const transf = (conta_origem_id: string, conta_destino_id: string, valor: number, data: string): TransferenciaRegra => ({
  conta_origem_id, conta_destino_id, valor, data,
});

const HOJE = '2026-12-17';
const principal = conta({ id: 'p', tipo: 'corrente', principal: true, saldo_inicial: 1000 });
const cartao = conta({ id: 'c', tipo: 'cartao_credito', limite: 5000, dia_fechamento: 10, dia_vencimento: 17 });

describe('resumoDeContas', () => {
  it('lançamento sem conta cai na principal e pendente não mexe no saldo', () => {
    const r = resumoDeContas([principal], [
      lanc({ tipo: 'receita', valor: 500, data: '2026-12-01' }),
      lanc({ tipo: 'despesa', valor: 200, data: '2026-12-02', conta_id: 'p' }),
      lanc({ tipo: 'despesa', valor: 999, data: '2026-12-03', status: 'pendente' }),
    ], [], HOJE);
    expect(r.saldos.get('p')).toBe(1300);
    expect(r.disponivel).toBe(1300);
  });

  it('o disponível ignora cartão e conta arquivada', () => {
    const arquivada = conta({ id: 'a', tipo: 'poupanca', saldo_inicial: 400, arquivada: true });
    const r = resumoDeContas([principal, arquivada, cartao], [], [], HOJE);
    expect(r.disponivel).toBe(1000);
    expect(r.saldos.has('c')).toBe(false);
  });

  it('resume o cartão: compra do mês anterior na fatura fechada, a de hoje na atual, pagamento abate a fechada', () => {
    const r = resumoDeContas([principal, cartao], [
      lanc({ tipo: 'despesa', valor: 600, data: '2026-11-20', conta_id: 'c' }),
      lanc({ tipo: 'despesa', valor: 260, data: HOJE, conta_id: 'c' }),
    ], [transf('p', 'c', 200, '2026-12-15')], HOJE);
    expect(r.resumos.get('c')?.fechada.valor).toBe(400);
    expect(r.resumos.get('c')?.atual.valor).toBe(260);
    expect(r.saldos.get('p')).toBe(800);
    expect(r.faturasAbertas).toBe(660);
  });

  it('cartão sem fechamento e vencimento fica sem resumo', () => {
    const r = resumoDeContas([conta({ id: 'c2', tipo: 'cartao_credito' })], [], [], HOJE);
    expect(r.resumos.get('c2')).toBeNull();
    expect(r.faturasAbertas).toBe(0);
  });

  it('faturasAbertas soma fechada + atual e ignora cartão arquivado ou sem fechamento', () => {
    const arquivado = conta({ id: 'o', tipo: 'cartao_credito', dia_fechamento: 5, dia_vencimento: 12, arquivada: true });
    const semDias = conta({ id: 's', tipo: 'cartao_credito' });
    const r = resumoDeContas([principal, cartao, arquivado, semDias], [
      lanc({ tipo: 'despesa', valor: 600, data: '2026-11-20', conta_id: 'c' }),
      lanc({ tipo: 'despesa', valor: 260.1, data: HOJE, conta_id: 'c' }),
      lanc({ tipo: 'despesa', valor: 90, data: HOJE, conta_id: 'o' }),
      lanc({ tipo: 'despesa', valor: 70, data: HOJE, conta_id: 's' }),
    ], [], HOJE);
    expect(r.faturasAbertas).toBe(860.1);
  });

  it('estorno maior que as compras não vira crédito', () => {
    const outro = conta({ id: 'e', tipo: 'cartao_credito', dia_fechamento: 10, dia_vencimento: 17 });
    const r = resumoDeContas([cartao, outro], [
      lanc({ tipo: 'receita', valor: 50, data: HOJE, conta_id: 'c' }),
      lanc({ tipo: 'despesa', valor: 30, data: HOJE, conta_id: 'e' }),
    ], [], HOJE);
    expect(r.faturasAbertas).toBe(30);
  });
});
