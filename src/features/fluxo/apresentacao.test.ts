import { describe, expect, it } from 'vitest';
import type { ContaRegra, LancamentoRegra, TransferenciaRegra } from '@/shared/lib/financeiro';
import { fluxoRealizado, projetarSaldo } from '@/shared/lib/fluxoCaixa';
import { linhasComMovimento, montarAbaProjecao, montarAbasFluxo, resumoDaProjecao, semanasDaProjecao } from './apresentacao';

// Os mesmos exemplos de supabase/functions/_shared/fluxoCaixa.test.ts.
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
const diario = fluxoRealizado(contas, lancamentos, transferencias, dezembro, 'dia');
const mensal = fluxoRealizado(contas, lancamentos, transferencias, dezembro, 'mes');

const projecao = (saidaEm?: string) => projetarSaldo({
  saldoInicial: 100,
  hoje: '2026-12-24',
  dias: 30,
  pendentes: saidaEm ? [l('despesa', 300, saidaEm, { status: 'pendente' })] : [],
  faturas: [],
  recorrencias: [],
});

describe('linhasComMovimento', () => {
  it('deixa só os dias com realizado ou previsto (transferência interna não é movimento no total)', () => {
    expect(linhasComMovimento(diario).map((x) => x.inicio.slice(8))).toEqual(['05', '06', '10', '12', '15', '20']);
  });
});

describe('montarAbasFluxo', () => {
  const cabecalho = ['Período', 'Saldo inicial', 'Entradas', 'Saídas', 'Saldo final', 'Entradas previstas', 'Saídas previstas'];

  it('monta a aba do diário com a data de cada dia e os valores em número', () => {
    const [aba] = montarAbasFluxo('Todas as contas', linhasComMovimento(diario), 'dia');
    expect(aba.name).toBe('Fluxo de caixa');
    expect(aba.aoa![0]).toEqual(cabecalho);
    expect(aba.aoa![1]).toEqual(['05/12/2026', 1500, 2000, 0, 3500, 0, 0]);
    expect(aba.aoa!.slice(-2)).toEqual([[], ['Todas as contas']]);
    expect(aba.aoa).toHaveLength(1 + 6 + 2);
  });

  it('usa o nome do mês no mensal', () => {
    const [aba] = montarAbasFluxo('Todas as contas', mensal, 'mes');
    expect(aba.aoa![1]).toEqual(['dezembro de 2026', 1500, 2400, 450, 3450, 800, 600]);
  });
});

describe('montarAbaProjecao', () => {
  it('tem uma linha por dia, depois do cabeçalho', () => {
    const [aba] = montarAbaProjecao(projecao('2026-12-28'));
    expect(aba.name).toBe('Projeção');
    expect(aba.aoa![0]).toEqual(['Data', 'Entradas', 'Saídas', 'Saldo']);
    expect(aba.aoa).toHaveLength(32);
    expect(aba.aoa![5]).toEqual(['28/12/2026', 0, 300, -200]);
  });
});

describe('resumoDaProjecao', () => {
  it('avisa o primeiro dia negativo', () => {
    expect(resumoDaProjecao(projecao('2026-12-28'), 30)).toBe('O caixa fica negativo em 28/12/2026.');
  });

  it('avisa quando o saldo segue positivo', () => {
    expect(resumoDaProjecao(projecao(), 30)).toBe('O saldo previsto fica positivo nos próximos 30 dias.');
  });
});

describe('semanasDaProjecao', () => {
  it('fecha as semanas no domingo e a última no fim da janela', () => {
    const semanas = semanasDaProjecao(projecao('2026-12-28'));
    expect(semanas.map((s) => s.data)).toEqual(['2026-12-27', '2027-01-03', '2027-01-10', '2027-01-17', '2027-01-23']);
    expect(semanas[1]).toEqual({ data: '2027-01-03', entradas: 0, saidas: 300, saldo: -200 });
  });
});
