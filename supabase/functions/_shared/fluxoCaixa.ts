// Fluxo de caixa: realizado e previsto por dia ou mês, projeção de saldo e faturas de cartão a vencer.
// Pura e testada em fluxoCaixa.test.ts; o front a reexporta em src/shared/lib/fluxoCaixa.ts.
// Todo cálculo em centavos inteiros; o retorno é em reais.
import { centavosPorReferencia, type DiasDoCartao, faturaDaReferencia, type LancamentoCartao } from './cartao.ts';
import { type DataISO, fimDoMes, inicioDoMes, somarDias } from './datas.ts';
import { deCentavos, paraCentavos } from './dinheiro.ts';
import {
  type ContaRegra, dataEfetiva, type LancamentoRegra, saldoDaConta, type TransferenciaRegra,
} from './financeiro.ts';
import { ocorrenciasAte } from './recorrencia.ts';

export type Granularidade = 'dia' | 'mes';

export interface LinhaFluxo {
  /** O dia, ou o dia 1 e o último dia do mês. */
  inicio: DataISO;
  fim: DataISO;
  saldoInicial: number;
  entradas: number;
  saidas: number;
  saldoFinal: number;
  entradasPrevistas: number;
  saidasPrevistas: number;
}

/**
 * Uma linha por dia ou por mês do período. Sem `contaId`, considera as contas não arquivadas que não são cartão
 * (o conjunto de `saldoDisponivel`). O realizado conta os mesmos movimentos que `saldoDaConta`; transferência
 * entre duas contas do conjunto se anula. O previsto são os pendentes, pela `data`.
 */
export function fluxoRealizado(
  contas: ContaRegra[],
  ls: LancamentoRegra[],
  ts: TransferenciaRegra[],
  periodo: { inicio: DataISO; fim: DataISO },
  granularidade: Granularidade,
  contaId?: string | null,
): LinhaFluxo[] {
  const principalId = contas.find((c) => c.principal)?.id ?? null;
  const consideradas = new Map(
    contas
      .filter((c) => (contaId ? c.id === contaId : !c.arquivada && c.tipo !== 'cartao_credito'))
      .map((c) => [c.id, c]),
  );

  const porDia = granularidade === 'dia';
  const inicio = porDia ? periodo.inicio : inicioDoMes(periodo.inicio);
  const fim = porDia ? periodo.fim : fimDoMes(periodo.fim);
  const chave = (data: DataISO) => (porDia ? data : inicioDoMes(data));

  const linhas = new Map<DataISO, { fim: DataISO; e: number; s: number; ep: number; sp: number }>();
  for (let d = inicio; d <= fim;) {
    const ultimo = porDia ? d : fimDoMes(d);
    linhas.set(d, { fim: ultimo, e: 0, s: 0, ep: 0, sp: 0 });
    d = somarDias(ultimo, 1);
  }

  // O movimento só vale para a conta se não for anterior ao saldo inicial dela (como em `saldoDaConta`).
  const vale = (id: string | null, data: DataISO) => {
    const conta = id === null ? undefined : consideradas.get(id);
    return !!conta && (!conta.data_saldo_inicial || data >= conta.data_saldo_inicial);
  };
  const linhaDe = (data: DataISO) => (data >= inicio && data <= fim ? linhas.get(chave(data)) : undefined);

  for (const l of ls) {
    const dono = l.conta_id ?? principalId;
    const c = paraCentavos(l.valor);
    if (l.status === 'paga') {
      const data = dataEfetiva(l);
      const linha = linhaDe(data);
      if (!linha || !vale(dono, data)) continue;
      if (l.tipo === 'receita') linha.e += c;
      else linha.s += c;
    } else {
      const linha = linhaDe(l.data);
      if (!linha || dono === null || !consideradas.has(dono)) continue;
      if (l.tipo === 'receita') linha.ep += c;
      else linha.sp += c;
    }
  }

  for (const t of ts) {
    const linha = linhaDe(t.data);
    if (!linha) continue;
    const entra = vale(t.conta_destino_id, t.data);
    const sai = vale(t.conta_origem_id, t.data);
    // Os dois lados contando, o total não muda. Só um (o outro fora do conjunto, ou com o movimento já no
    // saldo inicial), o total muda e a linha precisa mostrar.
    if (entra === sai) continue;
    if (entra) linha.e += paraCentavos(t.valor);
    else linha.s += paraCentavos(t.valor);
  }

  const vespera = somarDias(inicio, -1);
  let saldo = 0;
  for (const conta of consideradas.values()) {
    saldo += paraCentavos(saldoDaConta(conta, ls, ts, vespera, principalId));
  }

  return [...linhas].map(([inicioDaLinha, x]) => {
    const saldoInicial = saldo;
    saldo += x.e - x.s;
    return {
      inicio: inicioDaLinha,
      fim: x.fim,
      saldoInicial: deCentavos(saldoInicial),
      entradas: deCentavos(x.e),
      saidas: deCentavos(x.s),
      saldoFinal: deCentavos(saldo),
      entradasPrevistas: deCentavos(x.ep),
      saidasPrevistas: deCentavos(x.sp),
    };
  });
}

export interface RecorrenciaProjecao {
  tipo: 'receita' | 'despesa';
  valor: number;
  proximaData: DataISO;
  tipoRecorrencia: string;
  diaAncora?: number | null;
}

export interface DiaProjecao {
  data: DataISO;
  entradas: number;
  saidas: number;
  saldo: number;
}

export interface Projecao {
  saldoInicial: number;
  dias: DiaProjecao[];
  primeiroNegativo: DataISO | null;
  menorSaldo: { data: DataISO; valor: number };
}

/**
 * Saldo dia a dia de `hoje` a `hoje + dias`: pendentes, faturas a vencer e ocorrências futuras das recorrências.
 * O que está vencido entra em hoje. Quem chama passa só os pendentes que mexem no saldo (compra no cartão já
 * está na fatura).
 */
export function projetarSaldo(e: {
  saldoInicial: number;
  hoje: DataISO;
  dias: number;
  pendentes: LancamentoRegra[];
  faturas: { vencimento: DataISO; valor: number }[];
  recorrencias: RecorrenciaProjecao[];
}): Projecao {
  const limite = somarDias(e.hoje, e.dias);
  const porDia = new Map<DataISO, { entradas: number; saidas: number }>();
  for (let i = 0; i <= e.dias; i++) porDia.set(somarDias(e.hoje, i), { entradas: 0, saidas: 0 });

  const lancar = (data: DataISO, tipo: 'receita' | 'despesa', valor: number) => {
    const dia = porDia.get(data < e.hoje ? e.hoje : data);
    if (!dia) return;
    if (tipo === 'receita') dia.entradas += paraCentavos(valor);
    else dia.saidas += paraCentavos(valor);
  };

  for (const l of e.pendentes) {
    if (l.status === 'pendente') lancar(l.data, l.tipo, l.valor);
  }
  for (const f of e.faturas) lancar(f.vencimento, 'despesa', f.valor);
  for (const r of e.recorrencias) {
    for (const data of ocorrenciasAte(r.proximaData, r.tipoRecorrencia, limite, r.diaAncora ?? undefined)) {
      lancar(data, r.tipo, r.valor);
    }
  }

  // "+ 0" evita devolver -0.
  const saldoInicial = paraCentavos(e.saldoInicial) + 0;
  let saldo = saldoInicial;
  let primeiroNegativo: DataISO | null = null;
  let menor = { data: e.hoje, centavos: Infinity };
  const dias = [...porDia].map(([data, x]) => {
    saldo += x.entradas - x.saidas;
    if (saldo < 0) primeiroNegativo ??= data;
    if (saldo < menor.centavos) menor = { data, centavos: saldo };
    return { data, entradas: deCentavos(x.entradas), saidas: deCentavos(x.saidas), saldo: deCentavos(saldo) };
  });

  return {
    saldoInicial: deCentavos(saldoInicial),
    dias,
    primeiroNegativo,
    menorSaldo: { data: menor.data, valor: deCentavos(menor.centavos) },
  };
}

/**
 * Faturas com saldo a pagar e vencimento até `ate`; a vencida e não paga sai com vencimento `hoje`. Pagamentos
 * (até hoje) abatem primeiro as mais antigas, como em `resumoDoCartao`; estorno que sobra numa fatura vira
 * crédito para as seguintes.
 */
export function faturasAVencer(
  cartao: DiasDoCartao,
  ls: LancamentoCartao[],
  pagamentos: { valor: number; data: DataISO }[],
  hoje: DataISO,
  ate: DataISO,
): { vencimento: DataISO; valor: number }[] {
  let credito = pagamentos.filter((p) => p.data <= hoje).reduce((s, p) => s + paraCentavos(p.valor), 0);
  const faturas: { vencimento: DataISO; valor: number }[] = [];
  const emOrdem = [...centavosPorReferencia(cartao, ls)].sort(([a], [b]) => a.localeCompare(b));
  for (const [referencia, valor] of emOrdem) {
    const abatido = Math.min(credito, Math.max(0, valor));
    credito -= abatido;
    if (valor <= 0) {
      credito -= valor;
      continue;
    }
    const { vencimento } = faturaDaReferencia(referencia, cartao.dia_fechamento, cartao.dia_vencimento);
    if (valor === abatido || vencimento > ate) continue;
    faturas.push({ vencimento: vencimento < hoje ? hoje : vencimento, valor: deCentavos(valor - abatido) });
  }
  return faturas;
}
