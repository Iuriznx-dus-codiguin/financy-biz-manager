// Regra financeira única (spec §5.2): resultado, saldos e contas a pagar/receber.
// Pura e testada em financeiro.test.ts; o front a reexporta em src/shared/lib/financeiro.ts.
// Todo cálculo em centavos inteiros; o retorno é em reais.
import { deCentavos, paraCentavos } from './dinheiro.ts';
import { type DataISO, somarDias } from './datas.ts';

export type TipoConta = 'corrente' | 'poupanca' | 'dinheiro' | 'investimento' | 'cartao_credito';

export interface LancamentoRegra {
  tipo: 'receita' | 'despesa';
  valor: number;
  status: 'paga' | 'pendente';
  data: string;
  data_pagamento?: string | null;
  competencia?: string | null;
  conta_id?: string | null;
}

export interface ContaRegra {
  id: string;
  tipo: TipoConta;
  saldo_inicial: number;
  data_saldo_inicial?: string | null;
  principal?: boolean;
  arquivada?: boolean;
}

export interface TransferenciaRegra {
  conta_origem_id: string;
  conta_destino_id: string;
  valor: number;
  data: string;
}

export interface Faixas {
  vencidos: number;
  proximos7: number;
  proximos30: number;
  depois: number;
  total: number;
}

/** Data em que o dinheiro se move: `data_pagamento`, ou `data` quando não há. */
export function dataEfetiva(l: LancamentoRegra): string {
  return l.data_pagamento || l.data;
}

/** Receitas pagas − despesas pagas com data efetiva em [inicio, fim]. Pendentes não entram. */
export function resultadoDoPeriodo(
  ls: LancamentoRegra[],
  inicio: DataISO,
  fim: DataISO,
): { receitas: number; despesas: number; resultado: number } {
  let receitas = 0;
  let despesas = 0;
  for (const l of ls) {
    if (l.status !== 'paga') continue;
    const d = dataEfetiva(l);
    if (d < inicio || d > fim) continue;
    if (l.tipo === 'receita') receitas += paraCentavos(l.valor);
    else despesas += paraCentavos(l.valor);
  }
  return { receitas: deCentavos(receitas), despesas: deCentavos(despesas), resultado: deCentavos(receitas - despesas) };
}

/**
 * Saldo da conta em `ate`: saldo inicial + receitas pagas − despesas pagas + transferências recebidas − enviadas,
 * só com data efetiva em [data_saldo_inicial, ate]. Lançamento sem conta conta para `contaPrincipalId`.
 */
export function saldoDaConta(
  conta: ContaRegra,
  ls: LancamentoRegra[],
  ts: TransferenciaRegra[],
  ate: DataISO,
  contaPrincipalId?: string | null,
): number {
  const desde = conta.data_saldo_inicial || null;
  const vale = (d: string) => d <= ate && (desde === null || d >= desde);
  let saldo = paraCentavos(conta.saldo_inicial);
  for (const l of ls) {
    if (l.status !== 'paga') continue;
    const dono = l.conta_id ?? contaPrincipalId ?? null;
    if (dono !== conta.id || !vale(dataEfetiva(l))) continue;
    saldo += l.tipo === 'receita' ? paraCentavos(l.valor) : -paraCentavos(l.valor);
  }
  for (const t of ts) {
    if (!vale(t.data)) continue;
    if (t.conta_destino_id === conta.id) saldo += paraCentavos(t.valor);
    if (t.conta_origem_id === conta.id) saldo -= paraCentavos(t.valor);
  }
  return deCentavos(saldo);
}

/** Soma dos saldos das contas não arquivadas que não são cartão. */
export function saldoDisponivel(
  contas: ContaRegra[],
  ls: LancamentoRegra[],
  ts: TransferenciaRegra[],
  ate: DataISO,
): number {
  const principalId = contas.find((c) => c.principal)?.id ?? null;
  let total = 0;
  for (const c of contas) {
    if (c.arquivada || c.tipo === 'cartao_credito') continue;
    total += paraCentavos(saldoDaConta(c, ls, ts, ate, principalId));
  }
  return deCentavos(total);
}

/** Pendentes por vencimento (`data`): receitas em `receber`, despesas em `pagar`. */
export function aPagarAReceber(ls: LancamentoRegra[], hoje: DataISO): { receber: Faixas; pagar: Faixas } {
  const limite7 = somarDias(hoje, 7);
  const limite30 = somarDias(hoje, 30);
  const zerado = () => ({ vencidos: 0, proximos7: 0, proximos30: 0, depois: 0 });
  const acc = { receber: zerado(), pagar: zerado() };
  for (const l of ls) {
    if (l.status !== 'pendente') continue;
    const faixa = l.tipo === 'receita' ? acc.receber : acc.pagar;
    const c = paraCentavos(l.valor);
    if (l.data < hoje) faixa.vencidos += c;
    else if (l.data > limite30) faixa.depois += c;
    else {
      faixa.proximos30 += c;
      if (l.data <= limite7) faixa.proximos7 += c;
    }
  }
  const fechar = (f: ReturnType<typeof zerado>): Faixas => ({
    vencidos: deCentavos(f.vencidos),
    proximos7: deCentavos(f.proximos7),
    proximos30: deCentavos(f.proximos30),
    depois: deCentavos(f.depois),
    total: deCentavos(f.vencidos + f.proximos30 + f.depois),
  });
  return { receber: fechar(acc.receber), pagar: fechar(acc.pagar) };
}
