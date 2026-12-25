// Alertas por regra (sem IA), spec §9.3. Fase 1: contas vencidas, contas vencendo e fatura fechando.
// Fase 2: orçamento em 80% e estourado.
// Pura e testada em alertas.test.ts; o front a reexporta em src/shared/lib/alertas.ts.
// Fase 3 (empresarial): saldo projetado, teto do MEI e Fator R.
import { faturaDaReferencia } from './cartao.ts';
import { paraCentavos, deCentavos, formatarBRL, formatarNumeroBR, formatarPercentual } from './dinheiro.ts';
import { type DataISO, diferencaEmDias, formatarDataBR, inicioDoMes, somarDias, somarMeses } from './datas.ts';
import type { LancamentoRegra } from './financeiro.ts';
import type { FaixaTetoMei } from './fiscal.ts';
import type { ItemOrcamento, ResumoOrcamento } from './orcamento.ts';

export type TipoAlerta =
  | 'contas_vencidas' | 'vencendo_3_dias' | 'fatura_fechando' | 'orcamento_atencao' | 'orcamento_estourado'
  | 'saldo_projetado_negativo' | 'teto_mei' | 'fator_r';

export interface Alerta {
  tipo: TipoAlerta;
  titulo: string;
  detalhe: string;
  quantidade: number;
  /**
   * Em reais: soma das contas do alerta; no orçamento, o excesso (estourado) ou o que resta (atenção);
   * 0 no alerta de fatura (o valor da fatura aparece no cartão); no saldo projetado, o menor saldo; no
   * Fator R, o que falta por mês; 0 no teto do MEI.
   */
  valor: number;
  /** Rota do app onde o usuário resolve o alerta (Lançamentos em todo o período: a conta pode ser de outro mês). */
  rota: string;
}

export interface ContextoDeAlertas {
  hoje: DataISO;
  /** Lançamentos pendentes; os pagos que vierem por engano são ignorados. */
  pendentes: LancamentoRegra[];
  cartoes: { nome: string; dia_fechamento: number; dia_vencimento: number }[];
}

/** Janela de "vence em até N dias" (hoje incluso). Lançamentos usa a mesma na situação `proximos_3_dias`. */
export const JANELA_EM_DIAS = 3;

/** Próximo fechamento do cartão em `hoje` ou depois (o do mês, ou o do mês seguinte se já passou). */
function proximoFechamento(hoje: DataISO, diaFechamento: number, diaVencimento: number): DataISO {
  const doMes = faturaDaReferencia(hoje, diaFechamento, diaVencimento).fechamento;
  if (doMes >= hoje) return doMes;
  return faturaDaReferencia(somarMeses(inicioDoMes(hoje), 1), diaFechamento, diaVencimento).fechamento;
}

function quando(dias: number): string {
  if (dias === 0) return 'hoje';
  if (dias === 1) return 'amanhã';
  return `em ${dias} dias`;
}

export function alertasBasicos(ctx: ContextoDeAlertas): Alerta[] {
  const alertas: Alerta[] = [];
  const limite = somarDias(ctx.hoje, JANELA_EM_DIAS);
  const pendentes = ctx.pendentes.filter((l) => l.status === 'pendente');

  const resumir = (lista: LancamentoRegra[]) => ({
    quantidade: lista.length,
    valor: deCentavos(lista.reduce((s, l) => s + paraCentavos(l.valor), 0)),
  });

  const vencidas = resumir(pendentes.filter((l) => l.data < ctx.hoje));
  if (vencidas.quantidade > 0) {
    alertas.push({
      tipo: 'contas_vencidas',
      titulo: `${vencidas.quantidade} ${vencidas.quantidade === 1 ? 'conta vencida' : 'contas vencidas'}`,
      detalhe: formatarBRL(vencidas.valor),
      ...vencidas,
      rota: '/lancamentos?situacao=vencida&periodo=todos',
    });
  }

  const vencendo = resumir(pendentes.filter((l) => l.data >= ctx.hoje && l.data <= limite));
  if (vencendo.quantidade > 0) {
    alertas.push({
      tipo: 'vencendo_3_dias',
      titulo: `${vencendo.quantidade} ${vencendo.quantidade === 1 ? 'conta vence' : 'contas vencem'} em até ${JANELA_EM_DIAS} dias`,
      detalhe: formatarBRL(vencendo.valor),
      ...vencendo,
      rota: '/lancamentos?situacao=proximos_3_dias&periodo=todos',
    });
  }

  const fechando = ctx.cartoes
    .map((c) => ({ nome: c.nome, dias: diferencaEmDias(ctx.hoje, proximoFechamento(ctx.hoje, c.dia_fechamento, c.dia_vencimento)) }))
    .filter((c) => c.dias <= JANELA_EM_DIAS);
  if (fechando.length === 1) {
    alertas.push({
      tipo: 'fatura_fechando',
      titulo: `Fatura do ${fechando[0].nome} fecha ${quando(fechando[0].dias)}`,
      detalhe: 'Compras feitas a partir do fechamento vão para a fatura seguinte.',
      quantidade: 1,
      valor: 0,
      rota: '/contas',
    });
  } else if (fechando.length > 1) {
    alertas.push({
      tipo: 'fatura_fechando',
      titulo: `${fechando.length} faturas fecham em até ${JANELA_EM_DIAS} dias`,
      detalhe: fechando.map((c) => c.nome).join(', '),
      quantidade: fechando.length,
      valor: 0,
      rota: '/contas',
    });
  }

  return alertas;
}

const NOMES_NO_DETALHE = 3;

/** "Lazer 120%, Mercado 105% e mais 2". */
function listarCategorias(itens: ItemOrcamento[], nomeDe: (item: ItemOrcamento) => string): string {
  const nomes = itens.slice(0, NOMES_NO_DETALHE).map((i) => `${nomeDe(i)} ${i.percentual}%`).join(', ');
  const resto = itens.length - NOMES_NO_DETALHE;
  return resto > 0 ? `${nomes} e mais ${resto}` : nomes;
}

/** Fim do título: no limite exato ninguém "passou"; misturando os dois casos, "chegou a 100%". */
function verboDoEstouro(itens: ItemOrcamento[]): string {
  const um = itens.length === 1;
  if (itens.every((i) => i.restante === 0)) return `${um ? 'atingiu' : 'atingiram'} o orçamento`;
  if (itens.every((i) => i.restante < 0)) return `${um ? 'passou' : 'passaram'} do orçamento`;
  return `${um ? 'chegou' : 'chegaram'} a 100% do orçamento`;
}

/** No máximo um alerta de categorias estouradas e um de categorias em 80% ou mais. */
export function alertasDeOrcamento(resumo: ResumoOrcamento, nomeDe: (item: ItemOrcamento) => string): Alerta[] {
  const alertas: Alerta[] = [];
  const somar = (itens: ItemOrcamento[], valorDe: (item: ItemOrcamento) => number) =>
    deCentavos(itens.reduce((s, i) => s + paraCentavos(valorDe(i)), 0));

  const estourados = resumo.itens.filter((i) => i.nivel === 'estourado');
  if (estourados.length > 0) {
    const n = estourados.length;
    alertas.push({
      tipo: 'orcamento_estourado',
      titulo: `${n} ${n === 1 ? 'categoria' : 'categorias'} ${verboDoEstouro(estourados)}`,
      detalhe: listarCategorias(estourados, nomeDe),
      quantidade: n,
      valor: somar(estourados, (i) => -i.restante),
      rota: '/orcamento',
    });
  }

  const emAtencao = resumo.itens.filter((i) => i.nivel === 'atencao');
  if (emAtencao.length > 0) {
    const n = emAtencao.length;
    alertas.push({
      tipo: 'orcamento_atencao',
      titulo: `${n} ${n === 1 ? 'categoria chegou' : 'categorias chegaram'} a 80% do orçamento`,
      detalhe: listarCategorias(emAtencao, nomeDe),
      quantidade: n,
      valor: somar(emAtencao, (i) => i.restante),
      rota: '/orcamento',
    });
  }

  return alertas;
}

export interface ContextoEmpresarial {
  /** null quando não há como calcular (dados ou parâmetro ausentes): sem alerta. */
  projecao30: { primeiroNegativo: DataISO | null; menorSaldo: number } | null;
  /** `tolerancia` é a do parâmetro mei_teto (fração): acima dela o desenquadramento é retroativo. */
  tetoMei: { percentual: number; faixa: FaixaTetoMei; tolerancia: number } | null;
  fatorR: { fator: number | null; meta: number; faltaPorMes: number } | null;
}

/** Tolerância (fração) do teto do MEI em percentual, com 1 casa e sem ",0": mesmo texto na tela e no alerta. */
export function formatarTolerancia(tolerancia: number): string {
  return formatarPercentual(tolerancia).replace(',0%', '%');
}

const TITULO_DO_TETO: Record<Exclude<FaixaTetoMei, 'ok'>, (tolerancia: number) => string> = {
  atencao: () => 'Faturamento perto do teto do MEI',
  excedido: () => 'Teto do MEI ultrapassado',
  retroativo: (tolerancia) => `Teto do MEI ultrapassado em mais de ${formatarTolerancia(tolerancia)}`,
};

/** Percentual de uma fração, truncado: 27,99% não aparece como 28,0% num aviso de "abaixo de 28%". */
function percentualTruncado(fracao: number, casas: number): string {
  const escala = 10 ** casas;
  return formatarNumeroBR(Math.floor(Number((fracao * 100 * escala).toFixed(6))) / escala, casas);
}

export function alertasEmpresariais(ctx: ContextoEmpresarial): Alerta[] {
  const alertas: Alerta[] = [];
  const { projecao30, tetoMei, fatorR } = ctx;

  if (projecao30?.primeiroNegativo) {
    const dia = formatarDataBR(projecao30.primeiroNegativo).slice(0, 5);
    alertas.push({
      tipo: 'saldo_projetado_negativo',
      titulo: 'Saldo previsto negativo',
      detalhe: `O caixa fica negativo em ${dia}. Menor saldo: ${formatarBRL(projecao30.menorSaldo)}.`,
      quantidade: 1,
      valor: projecao30.menorSaldo,
      rota: '/fluxo-caixa',
    });
  }

  if (tetoMei && tetoMei.faixa !== 'ok') {
    alertas.push({
      tipo: 'teto_mei',
      titulo: TITULO_DO_TETO[tetoMei.faixa](tetoMei.tolerancia),
      detalhe: `Você já faturou ${percentualTruncado(tetoMei.percentual, 0)}% do teto do ano.`,
      quantidade: 1,
      valor: 0,
      rota: '/impostos',
    });
  }

  if (fatorR && fatorR.fator !== null && fatorR.fator < fatorR.meta) {
    const meta = (fatorR.meta * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    alertas.push({
      tipo: 'fator_r',
      titulo: `Fator R abaixo de ${meta}%`,
      detalhe: `Hoje em ${percentualTruncado(fatorR.fator, 1)}%. Faltam cerca de ${formatarBRL(fatorR.faltaPorMes)} `
        + 'por mês de pró-labore ou folha.',
      quantidade: 1,
      valor: fatorR.faltaPorMes,
      rota: '/impostos',
    });
  }

  return alertas;
}
