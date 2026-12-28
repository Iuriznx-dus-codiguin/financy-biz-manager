// O que dos lançamentos entra na projeção de saldo, além das faturas de cartão.
import { paraRegra, type Lancamento } from '@/features/financeiro/modelo';
import type { ContaRegra, LancamentoRegra } from '@/shared/lib/financeiro';
import type { RecorrenciaProjecao } from '@/shared/lib/fluxoCaixa';

const recorrenciaDe = (l: Lancamento): RecorrenciaProjecao | null =>
  l.recorrente && l.proximaData && l.tipoRecorrencia
    ? { tipo: l.tipo, valor: l.valor, proximaData: l.proximaData, tipoRecorrencia: l.tipoRecorrencia, diaAncora: l.diaAncora }
    : null;

/**
 * Pendentes e modelos de recorrência das contas de `saldoDisponivel` (nem arquivadas, nem cartão — o do cartão entra
 * pelas faturas). Lançamento sem conta é da principal.
 */
export function movimentosDaProjecao(
  contas: ContaRegra[],
  lancamentos: Lancamento[],
): { pendentes: LancamentoRegra[]; recorrencias: RecorrenciaProjecao[] } {
  const principalId = contas.find((c) => c.principal)?.id ?? null;
  const doSaldo = new Set(contas.filter((c) => !c.arquivada && c.tipo !== 'cartao_credito').map((c) => c.id));
  const considerados = lancamentos.filter((l) => doSaldo.has(l.contaId ?? principalId ?? ''));
  return {
    pendentes: considerados.filter((l) => l.status === 'pendente').map(paraRegra),
    recorrencias: considerados.map(recorrenciaDe).filter((r): r is RecorrenciaProjecao => r !== null),
  };
}
