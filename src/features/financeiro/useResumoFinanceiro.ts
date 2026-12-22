// Contas, transferências e lançamentos do perfil atual já resumidos (saldos, faturas). Usado por Início e Contas e cartões;
// as duas telas compartilham o cache do React Query (mesmas chaves).
import { useMemo } from 'react';
import { useContas, useTransferencias } from '@/features/contas/useContas';
import { useLancamentos } from '@/features/lancamentos/useLancamentos';
import { hojeISO } from '@/shared/lib/datas';
import type { ContaFinanceira, Transferencia } from '@/shared/lib/tabelasNovas';
import type { Lancamento } from './modelo';
import { calcularResumo, type ResumoFinanceiro } from './resumo';

// Saldo e cartões precisam de todo o histórico (parcelas futuras ocupam o limite), então a leitura não tem período.
export const TODO_PERIODO = { inicio: '1900-01-01', fim: '2999-12-31' };

export interface UsoDoResumoFinanceiro extends ResumoFinanceiro {
  hoje: string;
  contas: ContaFinanceira[];
  transferencias: Transferencia[];
  lancamentos: Lancamento[];
  carregando: boolean;
  erro: Error | null;
  tentarNovamente: () => void;
}

export function useResumoFinanceiro(): UsoDoResumoFinanceiro {
  const contasQ = useContas();
  const transfQ = useTransferencias();
  const lancQ = useLancamentos(TODO_PERIODO);
  const contas = useMemo(() => contasQ.data ?? [], [contasQ.data]);
  const transferencias = useMemo(() => transfQ.data ?? [], [transfQ.data]);
  const lancamentos = useMemo(() => lancQ.data ?? [], [lancQ.data]);
  const hoje = hojeISO();
  const calculos = useMemo(() => calcularResumo(contas, lancamentos, transferencias, hoje), [contas, lancamentos, transferencias, hoje]);

  return {
    ...calculos,
    hoje,
    contas,
    transferencias,
    lancamentos,
    carregando: contasQ.isLoading || transfQ.isLoading || lancQ.isLoading,
    erro: contasQ.error ?? transfQ.error ?? lancQ.error,
    tentarNovamente: () => { void contasQ.refetch(); void transfQ.refetch(); void lancQ.refetch(); },
  };
}
