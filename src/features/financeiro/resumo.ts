// Cálculos compartilhados por Início e Contas e cartões: saldo de cada conta, saldo disponível e resumo dos cartões.
// A conta em si é a de `resumoDeContas` (compartilhada com as functions); aqui só se adaptam os dados do front.
import type { ResumoCartao } from '@/shared/lib/cartao';
import type { LancamentoRegra } from '@/shared/lib/financeiro';
import { resumoDeContas, somarFaturasAbertas } from '@/shared/lib/resumoDeContas';
import type { ContaFinanceira, Transferencia } from '@/shared/lib/tabelasNovas';
import { paraLancamentoCartao, paraRegra, type Lancamento } from './modelo';

export interface ResumoFinanceiro {
  regras: LancamentoRegra[];
  /** Saldo das contas ativas, sem cartões. */
  disponivel: number;
  /** Saldo por conta (só contas que não são cartão). */
  saldos: Map<string, number>;
  /** Fatura atual/fechada por cartão; `null` enquanto o cartão não tem fechamento e vencimento. */
  resumos: Map<string, ResumoCartao | null>;
  /** Contas e cartões que já têm lançamento ou transferência (não podem ser excluídos, só arquivados). */
  comMovimento: Set<string>;
}

export function calcularResumo(
  contas: ContaFinanceira[],
  lancamentos: Lancamento[],
  transferencias: Transferencia[],
  hoje: string,
): ResumoFinanceiro {
  const regras = lancamentos.map(paraRegra);
  const { disponivel, saldos, resumos } = resumoDeContas(
    contas,
    lancamentos.map((l) => ({ ...paraRegra(l), ...paraLancamentoCartao(l) })),
    transferencias,
    hoje,
  );
  const comMovimento = new Set<string>();
  for (const l of lancamentos) if (l.contaId) comMovimento.add(l.contaId);
  for (const t of transferencias) { comMovimento.add(t.conta_origem_id); comMovimento.add(t.conta_destino_id); }
  return { regras, disponivel, saldos, resumos, comMovimento };
}

/** Soma das faturas fechada e atual dos cartões ativos (valores nunca negativos: estorno não vira crédito). */
export function faturasAbertas(contas: ContaFinanceira[], resumos: Map<string, ResumoCartao | null>): number {
  return somarFaturasAbertas(contas, resumos);
}
