import { describe, expect, it } from 'vitest';
import { faturasAVencer, fluxoRealizado, projetarSaldo, type RecorrenciaProjecao } from './fluxoCaixa.ts';
import {
  type ContaRegra, type LancamentoRegra, saldoDisponivel, type TransferenciaRegra,
} from './financeiro.ts';
import type { LancamentoCartao } from './cartao.ts';

const contas: ContaRegra[] = [
  { id: 'c1', tipo: 'corrente', saldo_inicial: 1000, data_saldo_inicial: '2026-11-30', principal: true },
  { id: 'c2', tipo: 'poupanca', saldo_inicial: 500 },
  { id: 'k', tipo: 'cartao_credito', saldo_inicial: 0 },
];

const l = (
  tipo: 'receita' | 'despesa', valor: number, data: string, extra: Partial<LancamentoRegra> = {},
): LancamentoRegra => ({ tipo, valor, data, status: 'paga', conta_id: 'c1', ...extra });

const lancamentos: LancamentoRegra[] = [
  l('receita', 2000, '2026-12-05'),
  l('despesa', 300, '2026-12-05', { data_pagamento: '2026-12-06' }),
  l('receita', 400, '2026-12-10', { conta_id: null }),
  l('despesa', 150, '2026-12-08', { conta_id: 'k' }),
  l('receita', 800, '2026-12-20', { status: 'pendente' }),
  l('despesa', 600, '2026-12-15', { status: 'pendente' }),
  l('despesa', 999, '2026-11-20'),
];

const transferencias: TransferenciaRegra[] = [
  { conta_origem_id: 'c1', conta_destino_id: 'c2', valor: 200, data: '2026-12-07' },
  { conta_origem_id: 'c1', conta_destino_id: 'k', valor: 150, data: '2026-12-12' },
];

const dezembro = { inicio: '2026-12-01', fim: '2026-12-31' };

describe('fluxoRealizado', () => {
  it('mensal no total', () => {
    const linhas = fluxoRealizado(contas, lancamentos, transferencias, dezembro, 'mes');
    expect(linhas).toEqual([{
      inicio: '2026-12-01', fim: '2026-12-31',
      saldoInicial: 1500, entradas: 2400, saidas: 450, saldoFinal: 3450,
      entradasPrevistas: 800, saidasPrevistas: 600,
    }]);
    expect(linhas[0].saldoFinal).toBe(saldoDisponivel(contas, lancamentos, transferencias, '2026-12-31'));
  });

  it('diário', () => {
    const linhas = fluxoRealizado(contas, lancamentos, transferencias, dezembro, 'dia');
    expect(linhas).toHaveLength(31);
    expect(linhas[5]).toMatchObject({ inicio: '2026-12-06', fim: '2026-12-06', saidas: 300, entradas: 0 });
    expect(linhas[4]).toMatchObject({ inicio: '2026-12-05', entradas: 2000, saidas: 0 });
    expect(linhas[14]).toMatchObject({ saidasPrevistas: 600, entradasPrevistas: 0 });
    for (const x of linhas) {
      expect(x.saldoInicial + x.entradas - x.saidas).toBe(x.saldoFinal);
      expect(x.saldoFinal).toBe(saldoDisponivel(contas, lancamentos, transferencias, x.fim));
    }
  });

  it('por conta', () => {
    const [c2] = fluxoRealizado(contas, lancamentos, transferencias, dezembro, 'mes', 'c2');
    expect(c2).toMatchObject({ saldoInicial: 500, entradas: 200, saidas: 0, saldoFinal: 700 });
    const [c1] = fluxoRealizado(contas, lancamentos, transferencias, dezembro, 'mes', 'c1');
    expect(c1.saidas).toBe(650);
  });

  it('conta arquivada fica de fora e a transferência para ela é saída', () => {
    const arquivada = contas.map((c) => (c.id === 'c2' ? { ...c, arquivada: true } : c));
    const [x] = fluxoRealizado(arquivada, lancamentos, transferencias, dezembro, 'mes');
    expect(x).toMatchObject({ saldoInicial: 1000, entradas: 2400, saidas: 650, saldoFinal: 2750 });
  });

  it('transferência anterior ao saldo inicial de um dos lados mantém a invariante', () => {
    const tardia = contas.map((c) => (c.id === 'c2' ? { ...c, data_saldo_inicial: '2026-12-10' } : c));
    const [x] = fluxoRealizado(tardia, lancamentos, transferencias, dezembro, 'mes');
    // Os 200 de 07/12 já estão no saldo inicial de c2: saem de c1 e não entram de novo.
    expect(x).toMatchObject({ saldoInicial: 1500, entradas: 2400, saidas: 650, saldoFinal: 3250 });
    expect(x.saldoFinal).toBe(saldoDisponivel(tardia, lancamentos, transferencias, '2026-12-31'));
  });
});

const hoje = '2026-12-24';
const pendente = (tipo: 'receita' | 'despesa', valor: number, data: string) =>
  l(tipo, valor, data, { status: 'pendente' });

describe('projetarSaldo', () => {
  const recorrencias: RecorrenciaProjecao[] = [
    { tipo: 'receita', valor: 1000, proximaData: '2027-01-15', tipoRecorrencia: 'mensal' },
  ];
  const projecao = projetarSaldo({
    saldoInicial: 1000,
    hoje,
    dias: 30,
    pendentes: [
      pendente('receita', 500, '2026-12-20'),
      pendente('despesa', 300, '2026-12-28'),
      pendente('despesa', 2000, '2027-01-10'),
      pendente('despesa', 50, '2027-02-10'),
      l('despesa', 70, '2026-12-28'),
    ],
    faturas: [{ vencimento: '2027-01-05', valor: 400 }],
    recorrencias,
  });
  const saldoEm = (data: string) => projecao.dias.find((d) => d.data === data)?.saldo;

  it('acumula pendentes, faturas e recorrências dia a dia', () => {
    expect(projecao.saldoInicial).toBe(1000);
    expect(projecao.dias).toHaveLength(31);
    expect(projecao.dias[0]).toEqual({ data: hoje, entradas: 500, saidas: 0, saldo: 1500 });
    expect(saldoEm('2026-12-28')).toBe(1200);
    expect(saldoEm('2027-01-05')).toBe(800);
    expect(saldoEm('2027-01-10')).toBe(-1200);
    expect(saldoEm('2027-01-15')).toBe(-200);
    expect(saldoEm('2027-01-23')).toBe(-200);
    expect(projecao.primeiroNegativo).toBe('2027-01-10');
    expect(projecao.menorSaldo).toEqual({ data: '2027-01-10', valor: -1200 });
  });

  it('projeção sem negativo', () => {
    const p = projetarSaldo({ saldoInicial: 100, hoje, dias: 30, pendentes: [], faturas: [], recorrencias: [] });
    expect(p.primeiroNegativo).toBeNull();
    expect(p.menorSaldo).toEqual({ data: hoje, valor: 100 });
  });

  it('ocorrência atrasada de recorrência entra em hoje', () => {
    const p = projetarSaldo({
      saldoInicial: 0, hoje, dias: 30, pendentes: [], faturas: [],
      recorrencias: [
        { tipo: 'despesa', valor: 10, proximaData: '2026-11-30', tipoRecorrencia: 'mensal', diaAncora: 31 },
      ],
    });
    // 30/11 (atrasada, hoje) e 31/12 (dia-âncora).
    expect(p.dias[0].saidas).toBe(10);
    expect(p.dias.find((d) => d.data === '2026-12-31')?.saidas).toBe(10);
    expect(p.menorSaldo).toEqual({ data: '2026-12-31', valor: -20 });
  });
});

describe('faturasAVencer', () => {
  const cartao = { dia_fechamento: 1, dia_vencimento: 10 };
  const compra = (valor: number, data: string, extra: Partial<LancamentoCartao> = {}): LancamentoCartao =>
    ({ tipo: 'despesa', valor, data, ...extra });
  const compras: LancamentoCartao[] = [
    compra(300, '2026-11-15'),
    compra(500, '2026-12-15'),
    ...['2027-01-01', '2027-02-01', '2027-03-01'].map((competencia) =>
      compra(100, '2026-12-15', { competencia, parcela_total: 3 })),
  ];

  it('abate os pagamentos das mais antigas e devolve o saldo por vencimento', () => {
    expect(faturasAVencer(cartao, compras, [{ valor: 300, data: '2026-12-09' }], hoje, '2027-03-24')).toEqual([
      { vencimento: '2027-01-10', valor: 600 },
      { vencimento: '2027-02-10', valor: 100 },
      { vencimento: '2027-03-10', valor: 100 },
    ]);
  });

  it('fatura vencida e não paga sai com vencimento hoje', () => {
    const faturas = faturasAVencer(cartao, compras, [], hoje, '2027-03-24');
    expect(faturas[0]).toEqual({ vencimento: hoje, valor: 300 });
    expect(faturas).toHaveLength(4);
  });

  it('respeita o limite da janela, ignora pagamento futuro e leva o crédito de estorno adiante', () => {
    const comEstorno: LancamentoCartao[] = [
      compra(300, '2026-11-15'),
      { tipo: 'receita', valor: 50, data: '2026-12-15' },
      compra(100, '2026-12-15', { competencia: '2027-02-01', parcela_total: 2 }),
    ];
    expect(faturasAVencer(cartao, comEstorno, [{ valor: 300, data: '2026-12-30' }], hoje, '2027-02-10')).toEqual([
      { vencimento: hoje, valor: 300 },
      { vencimento: '2027-02-10', valor: 50 },
    ]);
    expect(faturasAVencer(cartao, comEstorno, [], hoje, '2027-02-09')).toEqual([{ vencimento: hoje, valor: 300 }]);
  });
});
