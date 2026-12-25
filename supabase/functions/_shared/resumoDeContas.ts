// Saldo de cada conta, saldo disponível e resumo dos cartões: a mesma conta para as telas e para a IA.
// Pura e testada em resumoDeContas.test.ts; o front a reexporta em src/shared/lib/resumoDeContas.ts.
import { type LancamentoCartao, type ResumoCartao, resumoDoCartao } from './cartao.ts';
import { type DataISO } from './datas.ts';
import { deCentavos, paraCentavos } from './dinheiro.ts';
import { type ContaRegra, type LancamentoRegra, saldoDaConta, saldoDisponivel, type TransferenciaRegra } from './financeiro.ts';

export type ContaComCartao = ContaRegra & {
  limite?: number | null;
  dia_fechamento?: number | null;
  dia_vencimento?: number | null;
};

export type LancamentoDeConta = LancamentoRegra & { parcela_total?: number | null };

export interface ResumoDeContas {
  /** Saldo das contas ativas, sem cartões. */
  disponivel: number;
  /** Saldo por conta (só contas que não são cartão). */
  saldos: Map<string, number>;
  /** Fatura atual/fechada por cartão; `null` enquanto o cartão não tem fechamento e vencimento. */
  resumos: Map<string, ResumoCartao | null>;
  faturasAbertas: number;
}

/** Soma das faturas fechada e atual dos cartões ativos (valores nunca negativos: estorno não vira crédito). */
export function somarFaturasAbertas(
  contas: Pick<ContaComCartao, 'id' | 'tipo' | 'arquivada'>[],
  resumos: Map<string, ResumoCartao | null>,
): number {
  let centavos = 0;
  for (const c of contas) {
    if (c.arquivada || c.tipo !== 'cartao_credito') continue;
    const r = resumos.get(c.id);
    if (!r) continue;
    centavos += paraCentavos(Math.max(0, r.fechada.valor)) + paraCentavos(Math.max(0, r.atual.valor));
  }
  return deCentavos(centavos);
}

export function resumoDeContas(
  contas: ContaComCartao[],
  lancamentos: LancamentoDeConta[],
  transferencias: TransferenciaRegra[],
  hoje: DataISO,
): ResumoDeContas {
  const principalId = contas.find((c) => c.principal)?.id ?? null;
  const saldos = new Map<string, number>();
  const resumos = new Map<string, ResumoCartao | null>();
  for (const c of contas) {
    if (c.tipo !== 'cartao_credito') {
      saldos.set(c.id, saldoDaConta(c, lancamentos, transferencias, hoje, principalId));
      continue;
    }
    const { dia_fechamento, dia_vencimento } = c;
    if (dia_fechamento == null || dia_vencimento == null) {
      resumos.set(c.id, null);
      continue;
    }
    const doCartao: LancamentoCartao[] = lancamentos.filter((l) => l.conta_id === c.id);
    const pagamentos = transferencias.filter((t) => t.conta_destino_id === c.id);
    resumos.set(c.id, resumoDoCartao(
      { dia_fechamento, dia_vencimento, limite: c.limite ?? null }, doCartao, pagamentos, hoje,
    ));
  }
  return {
    disponivel: saldoDisponivel(contas, lancamentos, transferencias, hoje),
    saldos,
    resumos,
    faturasAbertas: somarFaturasAbertas(contas, resumos),
  };
}
