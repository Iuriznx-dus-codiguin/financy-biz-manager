// Rótulos e regras de apresentação dos tipos de conta (tela Contas e cartões).
import type { TipoConta } from '@/shared/lib/financeiro';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';

export const ROTULO_TIPO_CONTA: Record<TipoConta, string> = {
  corrente: 'Conta corrente',
  poupanca: 'Poupança',
  dinheiro: 'Dinheiro',
  investimento: 'Investimento',
  cartao_credito: 'Cartão de crédito',
};

export const TIPOS_DE_CONTA = Object.keys(ROTULO_TIPO_CONTA) as TipoConta[];

export const ehCartao = (c: Pick<ContaFinanceira, 'tipo'>): boolean => c.tipo === 'cartao_credito';

/** Contas que podem pagar fatura ou enviar/receber transferência: não são cartão e não estão arquivadas. */
export const contasDePagamento = (contas: ContaFinanceira[]): ContaFinanceira[] =>
  contas.filter((c) => !ehCartao(c) && !c.arquivada);
