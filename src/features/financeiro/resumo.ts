// Cálculos compartilhados por Início e Contas e cartões: saldo de cada conta, saldo disponível e resumo dos cartões.
// Tudo vem das regras únicas (`financeiro.ts`, `cartao.ts`); aqui só se junta lançamentos, contas e transferências.
import { deCentavos, paraCentavos } from '@/shared/lib/dinheiro';
import { resumoDoCartao, type ResumoCartao } from '@/shared/lib/cartao';
import { saldoDaConta, saldoDisponivel, type LancamentoRegra } from '@/shared/lib/financeiro';
import type { ContaFinanceira, Transferencia } from '@/shared/lib/tabelasNovas';
import { ehCartao } from '@/features/contas/tipos';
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
  const principalId = contas.find((c) => c.principal)?.id ?? null;
  const saldos = new Map(contas.filter((c) => !ehCartao(c)).map((c) => [c.id, saldoDaConta(c, regras, transferencias, hoje, principalId)]));
  const resumos = new Map(contas.filter(ehCartao).map((c) => {
    if (c.dia_fechamento == null || c.dia_vencimento == null) return [c.id, null] as const;
    const doCartao = lancamentos.filter((l) => l.contaId === c.id).map(paraLancamentoCartao);
    const pagamentos = transferencias.filter((t) => t.conta_destino_id === c.id).map((t) => ({ valor: t.valor, data: t.data }));
    return [c.id, resumoDoCartao({ ...c, dia_fechamento: c.dia_fechamento, dia_vencimento: c.dia_vencimento }, doCartao, pagamentos, hoje)] as const;
  }));
  const comMovimento = new Set<string>();
  for (const l of lancamentos) if (l.contaId) comMovimento.add(l.contaId);
  for (const t of transferencias) { comMovimento.add(t.conta_origem_id); comMovimento.add(t.conta_destino_id); }
  return { regras, disponivel: saldoDisponivel(contas, regras, transferencias, hoje), saldos, resumos, comMovimento };
}

/** Soma das faturas fechada e atual dos cartões ativos (valores nunca negativos: estorno não vira crédito). */
export function faturasAbertas(contas: ContaFinanceira[], resumos: Map<string, ResumoCartao | null>): number {
  let centavos = 0;
  for (const c of contas) {
    if (c.arquivada || !ehCartao(c)) continue;
    const r = resumos.get(c.id);
    if (!r) continue;
    centavos += paraCentavos(Math.max(0, r.fechada.valor)) + paraCentavos(Math.max(0, r.atual.valor));
  }
  return deCentavos(centavos);
}
