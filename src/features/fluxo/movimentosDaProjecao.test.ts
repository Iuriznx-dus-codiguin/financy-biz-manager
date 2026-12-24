import { describe, expect, it } from 'vitest';
import type { Lancamento } from '@/features/financeiro/modelo';
import type { ContaRegra } from '@/shared/lib/financeiro';
import { movimentosDaProjecao } from './movimentosDaProjecao';

const contas: ContaRegra[] = [
  { id: 'c1', tipo: 'corrente', saldo_inicial: 0, principal: true },
  { id: 'velha', tipo: 'corrente', saldo_inicial: 0, arquivada: true },
  { id: 'k', tipo: 'cartao_credito', saldo_inicial: 0 },
];

const l = (valor: number, contaId: string | null, extra: Partial<Lancamento> = {}) => ({
  tipo: 'despesa', valor, contaId, status: 'pendente', data: '2026-12-28', dataPagamento: null, competencia: null,
  recorrente: false, proximaData: null, tipoRecorrencia: null, diaAncora: null, ...extra,
}) as Lancamento;

const modelo = (valor: number, contaId: string | null) =>
  l(valor, contaId, { status: 'paga', recorrente: true, proximaData: '2027-01-15', tipoRecorrencia: 'mensal', diaAncora: 15 });

describe('movimentosDaProjecao', () => {
  const { pendentes, recorrencias } = movimentosDaProjecao(contas, [
    l(10, 'c1'), l(20, null), l(30, 'velha'), l(40, 'k'), l(50, 'c1', { status: 'paga' }),
    modelo(100, 'c1'), modelo(200, null), modelo(300, 'velha'), modelo(400, 'k'),
  ]);

  it('só leva pendentes das contas do saldo disponível (sem conta é da principal)', () => {
    expect(pendentes.map((p) => p.valor)).toEqual([10, 20]);
  });

  it('só leva recorrências das mesmas contas', () => {
    expect(recorrencias.map((r) => r.valor)).toEqual([100, 200]);
    expect(recorrencias[0]).toEqual({ tipo: 'despesa', valor: 100, proximaData: '2027-01-15', tipoRecorrencia: 'mensal', diaAncora: 15 });
  });
});
