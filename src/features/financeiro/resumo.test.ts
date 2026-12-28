import { describe, expect, it } from 'vitest';
import type { ContaFinanceira, Transferencia } from '@/shared/lib/tabelasNovas';
import type { Lancamento } from './modelo';
import { calcularResumo, faturasAbertas } from './resumo';

const conta = (p: Partial<ContaFinanceira> & Pick<ContaFinanceira, 'id' | 'tipo'>): ContaFinanceira => ({
  user_id: 'u', dashboard_id: 'd', nome: p.id, saldo_inicial: 0, data_saldo_inicial: null, principal: false, arquivada: false,
  cor: null, icone: null, limite: null, dia_fechamento: null, dia_vencimento: null, conta_pagamento_id: null, ...p,
});
const lanc = (p: Partial<Lancamento> & Pick<Lancamento, 'tipo' | 'valor' | 'data'>): Lancamento => ({
  id: 1, descricao: 'x', categoria: 'outros', categoriaPersonalizada: null, dataPagamento: null, competencia: null,
  status: 'paga', contaId: null, contraparte: null, formaPagamento: 'pix', origem: 'app', parcela: null, recorrente: false,
  tipoRecorrencia: null, statusRecorrencia: null, dashboardId: 'd', ...p,
});
const transf = (p: Partial<Transferencia> & Pick<Transferencia, 'conta_origem_id' | 'conta_destino_id' | 'valor' | 'data'>): Transferencia => ({
  id: 't', dashboard_id: 'd', descricao: null, tipo: 'transferencia', ...p,
});

const HOJE = '2026-12-17';
const principal = conta({ id: 'p', tipo: 'corrente', principal: true, saldo_inicial: 1000 });
const cartao = conta({ id: 'c', tipo: 'cartao_credito', limite: 5000, dia_fechamento: 10, dia_vencimento: 17 });

describe('calcularResumo', () => {
  it('lançamento sem conta cai na principal e pendente não mexe no saldo', () => {
    const r = calcularResumo([principal], [
      lanc({ tipo: 'receita', valor: 500, data: '2026-12-01' }),
      lanc({ tipo: 'despesa', valor: 200, data: '2026-12-02', contaId: 'p' }),
      lanc({ tipo: 'despesa', valor: 999, data: '2026-12-03', status: 'pendente' }),
    ], [], HOJE);
    expect(r.saldos.get('p')).toBe(1300);
    expect(r.disponivel).toBe(1300);
  });

  it('o disponível ignora cartão e conta arquivada', () => {
    const arquivada = conta({ id: 'a', tipo: 'poupanca', saldo_inicial: 400, arquivada: true });
    const r = calcularResumo([principal, arquivada, cartao], [], [], HOJE);
    expect(r.disponivel).toBe(1000);
    expect(r.saldos.has('c')).toBe(false);
  });

  it('resume o cartão: compra do mês anterior na fatura fechada, a de hoje na atual, pagamento abate a fechada', () => {
    const r = calcularResumo([principal, cartao], [
      lanc({ tipo: 'despesa', valor: 600, data: '2026-11-20', contaId: 'c' }),
      lanc({ tipo: 'despesa', valor: 260, data: HOJE, contaId: 'c' }),
    ], [transf({ conta_origem_id: 'p', conta_destino_id: 'c', valor: 200, data: '2026-12-15', tipo: 'pagamento_fatura' })], HOJE);
    const resumo = r.resumos.get('c');
    expect(resumo?.fechada.valor).toBe(400);
    expect(resumo?.atual.valor).toBe(260);
    // O pagamento sai da conta que pagou.
    expect(r.saldos.get('p')).toBe(800);
  });

  it('cartão sem fechamento e vencimento fica sem resumo', () => {
    const r = calcularResumo([conta({ id: 'c2', tipo: 'cartao_credito' })], [], [], HOJE);
    expect(r.resumos.get('c2')).toBeNull();
  });

  it('marca como "com movimento" contas de lançamentos e as duas pontas das transferências', () => {
    const r = calcularResumo([principal, cartao], [lanc({ tipo: 'despesa', valor: 1, data: HOJE, contaId: 'c' })],
      [transf({ conta_origem_id: 'p', conta_destino_id: 'x', valor: 1, data: HOJE })], HOJE);
    expect([...r.comMovimento].sort()).toEqual(['c', 'p', 'x']);
  });
});

describe('faturasAbertas', () => {
  it('soma fechada + atual dos cartões ativos e ignora cartão arquivado ou sem resumo', () => {
    const outro = conta({ id: 'o', tipo: 'cartao_credito', dia_fechamento: 5, dia_vencimento: 12, arquivada: true });
    const semDias = conta({ id: 's', tipo: 'cartao_credito' });
    const r = calcularResumo([principal, cartao, outro, semDias], [
      lanc({ tipo: 'despesa', valor: 600, data: '2026-11-20', contaId: 'c' }),
      lanc({ tipo: 'despesa', valor: 260.1, data: HOJE, contaId: 'c' }),
      lanc({ tipo: 'despesa', valor: 90, data: HOJE, contaId: 'o' }),
    ], [], HOJE);
    expect(faturasAbertas([principal, cartao, outro, semDias], r.resumos)).toBe(860.1);
  });

  it('estorno que deixa a fatura negativa não abate as outras', () => {
    const r = calcularResumo([cartao], [lanc({ tipo: 'receita', valor: 50, data: HOJE, contaId: 'c' })], [], HOJE);
    expect(faturasAbertas([cartao], r.resumos)).toBe(0);
  });
});
