// Regras fiscais do empresarial (MEI, Simples, Fator R, reforma CBS/IBS, calendário e distribuição de lucros).
// Pura e testada em fiscal.test.ts; o front a reexporta em src/shared/lib/fiscal.ts.
// Nenhum valor fiscal fica aqui: tudo vem de parametros_fiscais, com vigência. Os resultados são estimativas.
import type { CategoriaPersonalizada, GrupoDre } from './categorias.ts';
import { normalizarNome } from './contatos.ts';
import { inicioDoMes, somarMeses } from './datas.ts';
import { deCentavos, paraCentavos } from './dinheiro.ts';
import { competenciaDe, grupoDoLancamento, type LancamentoDre } from './dre.ts';

export type Regime = 'mei' | 'simples' | 'presumido' | 'real';
export type AnexoSimples = 'I' | 'II' | 'III' | 'IV' | 'V';
export type AtividadeMei = 'comercio_industria' | 'servicos' | 'ambos';

export interface PerfilFiscal {
  regime: Regime;
  anexo_simples: AnexoSimples | null;
  atividade_mei: AtividadeMei | null;
  uf: string | null;
  inicio_atividade: string | null;
}

export interface ParametroFiscal {
  chave: string;
  vigencia_inicio: string;
  vigencia_fim: string | null;
  valor: unknown;
  fonte: string;
  provisorio: boolean;
}

export interface FaixaSimples {
  /** RBT12 máximo da faixa, em reais. */
  ate: number;
  /** Fração (0,06 = 6%). */
  aliquota: number;
  deducao: number;
}

export interface ObrigacaoParametro {
  chave: string;
  nome: string;
  periodicidade: 'mensal' | 'anual';
  dia: number;
  /** Só nas anuais (1 a 12). */
  mes?: number;
  /** false: declaração, que não vira conta a pagar. */
  pagamento: boolean;
}

export interface ValoresFiscais {
  mei_teto: { anual: number; tolerancia: number };
  das_mei: { inss: number; icms: number; iss: number };
  simples_anexos: Record<AnexoSimples, FaixaSimples[]>;
  fator_r: { meta: number };
  reforma_aliquotas: { cbs: number; ibs: number; marco: string };
  dividendos_retencao: { limite_mensal: number; aliquota: number };
  calendario_fiscal: Partial<Record<Regime, ObrigacaoParametro[]>>;
}

export type ChaveFiscal = keyof ValoresFiscais;

export interface ParametroUsado {
  fonte: string;
  vigencia_inicio: string;
  provisorio: boolean;
}

const REGIMES: readonly string[] = ['mei', 'simples', 'presumido', 'real'];
const ANEXOS: readonly AnexoSimples[] = ['I', 'II', 'III', 'IV', 'V'];

/** Troca -0 por 0. */
const semZeroNegativo = (x: number): number => (x === 0 ? 0 : x);
const reais = (centavos: number): number => semZeroNegativo(deCentavos(centavos));

// ---------------------------------------------------------------------------
// Parâmetros
// ---------------------------------------------------------------------------

type Objeto = Record<string, unknown>;

const ehObjeto = (v: unknown): v is Objeto => typeof v === 'object' && v !== null && !Array.isArray(v);
const ehNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ehTexto = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';
const inteiroEntre = (v: unknown, min: number, max: number): boolean =>
  ehNumero(v) && Number.isInteger(v) && v >= min && v <= max;
/** Alíquota de 0 (inclusive) a 100% (exclusive). */
const ehAliquota = (v: unknown): boolean => ehNumero(v) && v >= 0 && v < 1;

function motivoDosAnexos(v: Objeto): string | null {
  for (const anexo of ANEXOS) {
    const faixas = v[anexo];
    if (!Array.isArray(faixas) || faixas.length === 0) return `falta o anexo ${anexo}`;
    let anterior = 0;
    for (const f of faixas) {
      if (!ehObjeto(f)) return `faixa inválida no anexo ${anexo}`;
      if (!ehNumero(f.ate) || f.ate <= anterior) return `"ate" deve ser crescente no anexo ${anexo}`;
      if (!ehAliquota(f.aliquota)) return `"aliquota" deve ir de 0 a menos de 1 no anexo ${anexo}`;
      if (!ehNumero(f.deducao) || f.deducao < 0) return `"deducao" não pode ser negativa no anexo ${anexo}`;
      anterior = f.ate;
    }
  }
  return null;
}

function motivoDaObrigacao(o: unknown): string | null {
  if (!ehObjeto(o)) return 'obrigação inválida';
  if (!ehTexto(o.chave) || !ehTexto(o.nome)) return 'obrigação sem "chave" ou "nome"';
  if (o.periodicidade !== 'mensal' && o.periodicidade !== 'anual') return '"periodicidade" deve ser mensal ou anual';
  if (!inteiroEntre(o.dia, 1, 31)) return '"dia" deve ir de 1 a 31';
  if (o.periodicidade === 'anual' && !inteiroEntre(o.mes, 1, 12)) return '"mes" deve ir de 1 a 12 nas anuais';
  if (typeof o.pagamento !== 'boolean') return '"pagamento" deve ser verdadeiro ou falso';
  return null;
}

/** Motivo da recusa de cada chave, ou null quando o valor está na forma esperada. */
const MOTIVOS: Record<ChaveFiscal, (v: Objeto) => string | null> = {
  mei_teto: (v) => {
    if (!ehNumero(v.anual) || v.anual <= 0) return '"anual" deve ser maior que zero';
    if (!ehNumero(v.tolerancia) || v.tolerancia < 0 || v.tolerancia > 1) return '"tolerancia" deve ir de 0 a 1';
    return null;
  },
  das_mei: (v) => (['inss', 'icms', 'iss'].every((k) => ehNumero(v[k]) && (v[k] as number) >= 0)
    ? null
    : '"inss", "icms" e "iss" devem ser números a partir de zero'),
  simples_anexos: motivoDosAnexos,
  fator_r: (v) => (ehNumero(v.meta) && v.meta > 0 && v.meta < 1 ? null : '"meta" deve ficar entre 0 e 1'),
  reforma_aliquotas: (v) => {
    if (!ehAliquota(v.cbs) || !ehAliquota(v.ibs)) return '"cbs" e "ibs" devem ir de 0 a menos de 1';
    return typeof v.marco === 'string' ? null : '"marco" deve ser um texto';
  },
  dividendos_retencao: (v) => {
    if (!ehNumero(v.limite_mensal) || v.limite_mensal <= 0) return '"limite_mensal" deve ser maior que zero';
    return ehNumero(v.aliquota) && v.aliquota > 0 && v.aliquota < 1 ? null : '"aliquota" deve ficar entre 0 e 1';
  },
  calendario_fiscal: (v) => {
    for (const [regime, obrigacoes] of Object.entries(v)) {
      if (!REGIMES.includes(regime)) return `regime desconhecido "${regime}"`;
      if (!Array.isArray(obrigacoes)) return `as obrigações de "${regime}" devem ser uma lista`;
      for (const o of obrigacoes) {
        const motivo = motivoDaObrigacao(o);
        if (motivo) return motivo;
      }
    }
    return null;
  },
};

/** null = válido. Chave que o app não usa é aceita: o admin pode guardar outras. */
export function validarParametro(chave: string, valor: unknown): string | null {
  if (!Object.prototype.hasOwnProperty.call(MOTIVOS, chave)) return null;
  const motivo = ehObjeto(valor) ? MOTIVOS[chave as ChaveFiscal](valor) : 'deve ser um objeto';
  return motivo === null ? null : `Valor inválido para ${chave}: ${motivo}.`;
}

/** A linha da chave em vigor na data; havendo mais de uma, a de início mais recente. */
export function parametroVigente(lista: ParametroFiscal[], chave: string, data: string): ParametroFiscal | null {
  let vigente: ParametroFiscal | null = null;
  for (const p of lista) {
    if (p.chave !== chave || p.vigencia_inicio > data) continue;
    if (p.vigencia_fim && p.vigencia_fim < data) continue;
    if (!vigente || p.vigencia_inicio > vigente.vigencia_inicio) vigente = p;
  }
  return vigente;
}

/** null sem linha vigente ou com valor malformado: só a ferramenta que depende dele fica indisponível. */
export function valorDoParametro<K extends ChaveFiscal>(
  lista: ParametroFiscal[], chave: K, data: string,
): { valor: ValoresFiscais[K]; usado: ParametroUsado } | null {
  const p = parametroVigente(lista, chave, data);
  if (!p || validarParametro(chave, p.valor) !== null) return null;
  const { fonte, vigencia_inicio, provisorio } = p;
  return { valor: p.valor as ValoresFiscais[K], usado: { fonte, vigencia_inicio, provisorio } };
}

// ---------------------------------------------------------------------------
// Somas
// ---------------------------------------------------------------------------

const somarCentavos = (ls: LancamentoDre[]): number => ls.reduce((s, l) => s + paraCentavos(l.valor), 0);

/** As 12 competências que terminam em `ultimaCompetencia`, inclusive. */
function dozeCompetencias(ultimaCompetencia: string): (l: LancamentoDre) => boolean {
  const fim = inicioDoMes(ultimaCompetencia);
  const inicio = somarMeses(fim, -11);
  return (l) => {
    const competencia = competenciaDe(l);
    return competencia >= inicio && competencia <= fim;
  };
}

/** As 12 competências anteriores ao mês de referência (o mês não entra). */
const dozeAnteriores = (competencia: string) => dozeCompetencias(somarMeses(inicioDoMes(competencia), -1));

const ehReceitaBruta = (l: LancamentoDre, personalizadas?: CategoriaPersonalizada[]): boolean =>
  l.tipo === 'receita' && grupoDoLancamento(l, personalizadas) === 'receita_bruta';

function ehDespesaDosGrupos(
  l: LancamentoDre, grupos: ReadonlySet<GrupoDre>, personalizadas?: CategoriaPersonalizada[],
): boolean {
  return l.tipo === 'despesa' && grupos.has(grupoDoLancamento(l, personalizadas));
}

// ---------------------------------------------------------------------------
// MEI
// ---------------------------------------------------------------------------

export type FaixaTetoMei = 'ok' | 'atencao' | 'excedido' | 'retroativo';

/** Receitas brutas pagas, pela data, no ano-calendário. */
export function faturamentoBrutoNoAno(
  ls: LancamentoDre[], ano: number, personalizadas?: CategoriaPersonalizada[],
): number {
  const prefixo = `${ano}-`;
  return reais(somarCentavos(ls.filter(
    (l) => l.status === 'paga' && l.data.startsWith(prefixo) && ehReceitaBruta(l, personalizadas),
  )));
}

/** No ano de abertura o teto é proporcional aos meses de atividade (o mês de abertura conta). */
export function tetoMeiDoAno(
  teto: ValoresFiscais['mei_teto'], ano: number, inicioAtividade: string | null,
): number {
  if (!inicioAtividade || Number(inicioAtividade.slice(0, 4)) !== ano) return teto.anual;
  const meses = 12 - Number(inicioAtividade.slice(5, 7)) + 1;
  return reais(Math.round((paraCentavos(teto.anual) * meses) / 12));
}

export function situacaoTetoMei(
  faturamento: number, limite: number, tolerancia: number,
): { percentual: number; faixa: FaixaTetoMei } {
  const total = paraCentavos(faturamento);
  const teto = paraCentavos(limite);
  if (teto <= 0) return { percentual: 0, faixa: 'ok' };
  const percentual = semZeroNegativo(total / teto);
  const maximoTolerado = Math.round(Number((teto * (1 + tolerancia)).toFixed(6)));
  // Comparações em centavos inteiros: "total < 80% do teto" sem fração.
  if (total * 10 < teto * 8) return { percentual, faixa: 'ok' };
  if (total < teto) return { percentual, faixa: 'atencao' };
  return { percentual, faixa: total <= maximoTolerado ? 'excedido' : 'retroativo' };
}

export function dasMeiMensal(das: ValoresFiscais['das_mei'], atividade: AtividadeMei): number {
  const icms = atividade === 'servicos' ? 0 : paraCentavos(das.icms);
  const iss = atividade === 'comercio_industria' ? 0 : paraCentavos(das.iss);
  return reais(paraCentavos(das.inss) + icms + iss);
}

// ---------------------------------------------------------------------------
// Simples Nacional e Fator R
// ---------------------------------------------------------------------------

/** Receita bruta (paga e pendente) das 12 competências anteriores a `competencia`. */
export function rbt12(
  ls: LancamentoDre[], competencia: string, personalizadas?: CategoriaPersonalizada[],
): number {
  const naJanela = dozeAnteriores(competencia);
  return reais(somarCentavos(ls.filter((l) => naJanela(l) && ehReceitaBruta(l, personalizadas))));
}

/** null acima do limite do Simples. Sem receita (empresa nova), vale a nominal da 1ª faixa. */
export function aliquotaEfetivaSimples(
  faixas: FaixaSimples[], rbt12: number,
): { faixa: number; nominal: number; deducao: number; efetiva: number } | null {
  const indice = faixas.findIndex((f) => rbt12 <= f.ate);
  if (indice < 0) return null;
  const { aliquota: nominal, deducao } = faixas[indice];
  const efetiva = rbt12 > 0 ? (rbt12 * nominal - deducao) / rbt12 : nominal;
  return { faixa: indice + 1, nominal, deducao, efetiva: semZeroNegativo(efetiva) };
}

export function provisaoDas(receitaDoMes: number, efetiva: number): number {
  return reais(paraCentavos(receitaDoMes * efetiva));
}

export interface ResultadoFatorR {
  folha12: number;
  rbt12: number;
  /** null sem receita nos 12 meses. */
  fator: number | null;
  meta: number;
  atingido: boolean;
  faltaNoPeriodo: number;
  faltaPorMes: number;
}

const GRUPOS_DA_FOLHA: ReadonlySet<GrupoDre> = new Set<GrupoDre>(['pessoal', 'pro_labore']);

export function fatorR(
  ls: LancamentoDre[], competencia: string, meta: number, personalizadas?: CategoriaPersonalizada[],
): ResultadoFatorR {
  const naJanela = dozeAnteriores(competencia);
  const receita = rbt12(ls, competencia, personalizadas);
  const receitaC = paraCentavos(receita);
  const folhaC = somarCentavos(ls.filter(
    (l) => naJanela(l) && ehDespesaDosGrupos(l, GRUPOS_DA_FOLHA, personalizadas),
  ));
  const fator = receitaC > 0 ? semZeroNegativo(folhaC / receitaC) : null;
  const faltaC = Math.max(0, Math.round(Number((meta * receitaC).toFixed(6))) - folhaC);
  return {
    folha12: reais(folhaC),
    rbt12: receita,
    fator,
    meta,
    atingido: fator !== null && faltaC === 0,
    faltaNoPeriodo: reais(faltaC),
    faltaPorMes: reais(Math.round(faltaC / 12)),
  };
}

// ---------------------------------------------------------------------------
// Reforma tributária (CBS e IBS)
// ---------------------------------------------------------------------------

const GRUPOS_COM_CREDITO: ReadonlySet<GrupoDre> = new Set<GrupoDre>([
  'custos_variaveis', 'ocupacao', 'administrativas', 'marketing',
]);

/** Vendas (pagas e pendentes) e compras pagas com crédito, nas 12 competências até a escolhida. */
export function baseDaReforma(
  ls: LancamentoDre[], ultimaCompetencia: string, personalizadas?: CategoriaPersonalizada[],
): { vendas: number; compras: number } {
  const janela = ls.filter(dozeCompetencias(ultimaCompetencia));
  return {
    vendas: reais(somarCentavos(janela.filter((l) => ehReceitaBruta(l, personalizadas)))),
    compras: reais(somarCentavos(janela.filter(
      (l) => l.status === 'paga' && ehDespesaDosGrupos(l, GRUPOS_COM_CREDITO, personalizadas),
    ))),
  };
}

/** `devido` negativo é saldo credor. */
export function simularReforma(
  aliquotas: { cbs: number; ibs: number }, base: { vendas: number; compras: number },
): { aliquota: number; debito: number; credito: number; devido: number } {
  const aliquota = Number((aliquotas.cbs + aliquotas.ibs).toFixed(6));
  const debito = Math.round(Number((paraCentavos(base.vendas) * aliquota).toFixed(6)));
  const credito = Math.round(Number((paraCentavos(base.compras) * aliquota).toFixed(6)));
  return { aliquota, debito: reais(debito), credito: reais(credito), devido: reais(debito - credito) };
}

/** A linha de início mais recente dentro do ano, válida ou não (null sem nenhuma). */
export function parametroDaReformaNoAno(lista: ParametroFiscal[], ano: number): ParametroFiscal | null {
  let escolhido: ParametroFiscal | null = null;
  for (const p of lista) {
    if (p.chave !== 'reforma_aliquotas' || Number(p.vigencia_inicio.slice(0, 4)) !== ano) continue;
    if (!escolhido || p.vigencia_inicio > escolhido.vigencia_inicio) escolhido = p;
  }
  return escolhido;
}

/**
 * Uma linha por ano, em ordem. Se a linha mais recente do ano é inválida, o ano fica de fora: não se volta a uma
 * mais antiga.
 */
export function linhaDoTempoReforma(
  lista: ParametroFiscal[],
): { ano: number; cbs: number; ibs: number; marco: string; provisorio: boolean; fonte: string }[] {
  const porAno = new Map<number, ParametroFiscal>();
  for (const p of lista) {
    if (p.chave !== 'reforma_aliquotas') continue;
    const ano = Number(p.vigencia_inicio.slice(0, 4));
    const doAno = parametroDaReformaNoAno(lista, ano);
    if (doAno && validarParametro(doAno.chave, doAno.valor) === null) porAno.set(ano, doAno);
  }
  return [...porAno].sort(([a], [b]) => a - b).map(([ano, p]) => {
    const { cbs, ibs, marco } = p.valor as ValoresFiscais['reforma_aliquotas'];
    return { ano, cbs, ibs, marco, provisorio: p.provisorio, fonte: p.fonte };
  });
}

// ---------------------------------------------------------------------------
// Calendário
// ---------------------------------------------------------------------------

export interface ObrigacaoNoCalendario {
  chave: string;
  nome: string;
  vencimento: string;
  /** Só nas mensais: o mês anterior ao do vencimento (AAAA-MM-01). */
  competencia: string | null;
  /** Só nas anuais: o ano anterior ao do vencimento. */
  anoBase: number | null;
  pagamento: boolean;
}

/** Obrigações do regime que vencem de `hoje` a `hoje + meses`. O dia não é ajustado por feriado. */
export function calendarioFiscal(
  cal: ValoresFiscais['calendario_fiscal'], regime: Regime, hoje: string, meses = 12,
): ObrigacaoNoCalendario[] {
  const fim = somarMeses(hoje, meses);
  const mesAtual = inicioDoMes(hoje);
  const naJanela = (data: string) => data >= hoje && data <= fim;
  const itens: ObrigacaoNoCalendario[] = [];

  for (const { chave, nome, periodicidade, dia, mes, pagamento } of cal[regime] ?? []) {
    const base = { chave, nome, pagamento };
    if (periodicidade === 'mensal') {
      for (let i = 0; i <= meses; i++) {
        const doMes = somarMeses(mesAtual, i);
        const vencimento = somarMeses(doMes, 0, dia);
        if (naJanela(vencimento)) {
          itens.push({ ...base, vencimento, competencia: somarMeses(doMes, -1), anoBase: null });
        }
      }
      continue;
    }
    // Anual: só o próximo vencimento, neste ano ou no seguinte.
    const anoAtual = Number(hoje.slice(0, 4));
    for (const ano of [anoAtual, anoAtual + 1]) {
      const vencimento = somarMeses(`${ano}-${String(mes).padStart(2, '0')}-01`, 0, dia);
      if (naJanela(vencimento)) {
        itens.push({ ...base, vencimento, competencia: null, anoBase: ano - 1 });
        break;
      }
    }
  }

  return itens.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
}

/** Também é a chave que diz se a obrigação já foi lançada como conta a pagar. */
export function descricaoDaObrigacao(o: ObrigacaoNoCalendario): string {
  if (!o.competencia) return `${o.nome} — ano ${o.anoBase}`;
  return `${o.nome} — competência ${o.competencia.slice(5, 7)}/${o.competencia.slice(0, 4)}`;
}

// ---------------------------------------------------------------------------
// Distribuição de lucros
// ---------------------------------------------------------------------------

/** Distribuições do mês (pela data, pagas e pendentes) somadas por pessoa. */
export function distribuicoesNoMes(
  ls: LancamentoDre[], mes: string, regra: ValoresFiscais['dividendos_retencao'],
): { pessoa: string; total: number; acimaDoLimite: boolean; retencaoEstimada: number }[] {
  const doMes = inicioDoMes(mes);
  const porPessoa = new Map<string, { pessoa: string; centavos: number }>();
  for (const l of ls) {
    if (l.tipo !== 'despesa' || l.categoria !== 'distribuicao-lucros' || inicioDoMes(l.data) !== doMes) continue;
    const nome = l.contraparte?.trim() ?? '';
    const chave = normalizarNome(nome);
    const atual = porPessoa.get(chave) ?? { pessoa: nome || 'Sem nome', centavos: 0 };
    atual.centavos += paraCentavos(l.valor);
    porPessoa.set(chave, atual);
  }
  const limite = paraCentavos(regra.limite_mensal);
  return [...porPessoa.values()].map(({ pessoa, centavos }) => {
    const acimaDoLimite = centavos > limite;
    const retencao = acimaDoLimite ? Math.round(Number((centavos * regra.aliquota).toFixed(6))) : 0;
    return { pessoa, total: reais(centavos), acimaDoLimite, retencaoEstimada: reais(retencao) };
  });
}
