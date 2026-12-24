// Cartão de crédito (spec §5.3): fatura de referência, parcelas e resumo.
// Pura e testada em cartao.test.ts; o front a reexporta em src/shared/lib/cartao.ts.
// A mesma regra é espelhada em SQL (fatura_da_compra, criar_compra_parcelada) com os mesmos exemplos.
import { deCentavos, paraCentavos } from './dinheiro.ts';
import { type DataISO, inicioDoMes, somarMeses, ultimoDiaDoMes } from './datas.ts';

export interface Fatura {
  /** Dia 1 do mês da fatura (AAAA-MM-01). */
  referencia: DataISO;
  fechamento: DataISO;
  vencimento: DataISO;
}

export interface DiasDoCartao {
  dia_fechamento: number;
  dia_vencimento: number;
}

function partes(data: DataISO): [number, number, number] {
  const [a, m, d] = data.split('-').map(Number);
  return [a, m, d];
}

function noMes(referencia: DataISO, meses: number, dia: number): DataISO {
  return somarMeses(inicioDoMes(referencia), meses, dia);
}

/** Fatura de uma referência (dia 1 do mês): fechamento e vencimento, limitados ao fim do mês. */
export function faturaDaReferencia(referencia: DataISO, diaFechamento: number, diaVencimento: number): Fatura {
  const ref = inicioDoMes(referencia);
  return {
    referencia: ref,
    fechamento: noMes(ref, 0, diaFechamento),
    vencimento: noMes(ref, diaVencimento > diaFechamento ? 0 : 1, diaVencimento),
  };
}

/** Fatura em que cai uma compra: antes do fechamento do mês, na do mês; no dia do fechamento ou depois, na seguinte. */
export function faturaDaCompra(dataCompra: DataISO, diaFechamento: number, diaVencimento: number): Fatura {
  const [ano, mes, dia] = partes(dataCompra);
  const fechamentoDoMes = Math.min(diaFechamento, ultimoDiaDoMes(ano, mes));
  const referencia = somarMeses(inicioDoMes(dataCompra), dia < fechamentoDoMes ? 0 : 1);
  return faturaDaReferencia(referencia, diaFechamento, diaVencimento);
}

export interface Parcela {
  numero: number;
  total: number;
  valor: number;
  data: DataISO;
  /** Referência da fatura (AAAA-MM-01). */
  competencia: DataISO;
  vencimento: DataISO;
}

/** Divide a compra em parcelas; o resto dos centavos vai na primeira. */
export function planoDeParcelas(
  compra: { valor: number; data: DataISO; parcelas: number },
  cartao: DiasDoCartao,
): Parcela[] {
  const { parcelas } = compra;
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > 48) {
    throw new RangeError('parcelas deve ser um inteiro entre 1 e 48');
  }
  const total = paraCentavos(compra.valor);
  if (!(total > 0)) throw new RangeError('valor deve ser maior que zero');

  const base = Math.floor(total / parcelas);
  const resto = total - base * parcelas;
  const diaDaCompra = partes(compra.data)[2];
  const referenciaInicial = faturaDaCompra(compra.data, cartao.dia_fechamento, cartao.dia_vencimento).referencia;

  return Array.from({ length: parcelas }, (_, i) => {
    // A referência avança mês a mês a partir da compra, sem recalcular pela data da parcela (não pula fatura).
    const referencia = somarMeses(referenciaInicial, i);
    return {
      numero: i + 1,
      total: parcelas,
      valor: deCentavos(i === 0 ? base + resto : base),
      data: somarMeses(compra.data, i, diaDaCompra),
      competencia: referencia,
      vencimento: faturaDaReferencia(referencia, cartao.dia_fechamento, cartao.dia_vencimento).vencimento,
    };
  });
}

export interface LancamentoCartao {
  tipo: 'receita' | 'despesa';
  valor: number;
  data: DataISO;
  competencia?: DataISO | null;
  parcela_total?: number | null;
}

/** Referência da fatura de um lançamento: a competência se veio da RPC de parcelas; senão, pela data. */
export function referenciaDoLancamento(l: LancamentoCartao, cartao: DiasDoCartao): DataISO {
  if (l.parcela_total && l.competencia) return inicioDoMes(l.competencia);
  return faturaDaCompra(l.data, cartao.dia_fechamento, cartao.dia_vencimento).referencia;
}

/** Valor de cada fatura, em centavos, por referência: despesas somam e estornos (receitas) subtraem. */
export function centavosPorReferencia(cartao: DiasDoCartao, lancamentos: LancamentoCartao[]): Map<DataISO, number> {
  const porReferencia = new Map<DataISO, number>();
  for (const l of lancamentos) {
    const ref = referenciaDoLancamento(l, cartao);
    const c = paraCentavos(l.valor);
    porReferencia.set(ref, (porReferencia.get(ref) ?? 0) + (l.tipo === 'despesa' ? c : -c));
  }
  return porReferencia;
}

export interface ResumoCartao {
  atual: Fatura & { valor: number };
  fechada: Fatura & { valor: number };
  limiteUsado: number;
  limiteDisponivel: number | null;
}

/**
 * Fatura atual = a de uma compra feita hoje; fechada = a do mês anterior. Pagamentos (até hoje) abatem
 * primeiro as faturas mais antigas. Parcelas futuras ocupam o limite. Estornos (receitas) reduzem a fatura.
 */
export function resumoDoCartao(
  cartao: DiasDoCartao & { limite: number | null },
  lancamentos: LancamentoCartao[],
  pagamentos: { valor: number; data: DataISO }[],
  hoje: DataISO,
): ResumoCartao {
  const porReferencia = centavosPorReferencia(cartao, lancamentos);
  const pagos = pagamentos.filter((p) => p.data <= hoje).reduce((s, p) => s + paraCentavos(p.valor), 0);
  const devidoAte = (ref: DataISO) =>
    [...porReferencia].reduce((s, [r, v]) => (r <= ref ? s + v : s), 0);

  const atualFatura = faturaDaCompra(hoje, cartao.dia_fechamento, cartao.dia_vencimento);
  const fechadaFatura = faturaDaReferencia(
    somarMeses(atualFatura.referencia, -1), cartao.dia_fechamento, cartao.dia_vencimento,
  );
  const fechada = Math.max(0, devidoAte(fechadaFatura.referencia) - pagos);
  const atual = Math.max(0, devidoAte(atualFatura.referencia) - pagos) - fechada;
  const totalDevido = [...porReferencia.values()].reduce((s, v) => s + v, 0);
  const limiteUsado = Math.max(0, totalDevido - pagos);

  return {
    atual: { ...atualFatura, valor: deCentavos(atual) },
    fechada: { ...fechadaFatura, valor: deCentavos(fechada) },
    limiteUsado: deCentavos(limiteUsado),
    limiteDisponivel: cartao.limite == null ? null : deCentavos(paraCentavos(cartao.limite) - limiteUsado),
  };
}
