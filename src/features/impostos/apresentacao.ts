// O que a tela de Impostos do empresarial mostra: ferramentas por regime, selo de estimativa, calendário e DAS.
import type { CategoriaPersonalizada } from '@/shared/lib/categorias';
import { formatarDataBR, inicioDoMes, somarMeses } from '@/shared/lib/datas';
import type { NovoLancamento } from '@/features/financeiro/modelo';
import { competenciaDe, type LancamentoDre } from '@/shared/lib/dre';
import {
  aliquotaEfetivaSimples, calendarioFiscal, dasMeiMensal, descricaoDaObrigacao, provisaoDas, rbt12, valorDoParametro,
  type ObrigacaoNoCalendario, type ParametroFiscal, type ParametroUsado, type PerfilFiscal,
} from '@/shared/lib/fiscal';

export const PARAMETRO_INDISPONIVEL = 'Parâmetro indisponível — avise o suporte.';

export type Ferramenta = 'teto_mei' | 'calendario' | 'das_simples' | 'fator_r' | 'reforma' | 'dividendos';

export function ferramentasDoRegime(perfil: PerfilFiscal): Ferramenta[] {
  if (perfil.regime === 'mei') return ['teto_mei', 'calendario', 'reforma', 'dividendos'];
  if (perfil.regime !== 'simples') return ['calendario', 'reforma', 'dividendos'];
  const temFatorR = perfil.anexo_simples === 'III' || perfil.anexo_simples === 'V';
  return ['calendario', 'das_simples', ...(temFatorR ? ['fator_r' as const] : []), 'reforma', 'dividendos'];
}

export function textoDoSelo(usado: ParametroUsado): string {
  const fonte = usado.fonte.replace(/\.+\s*$/, '');
  const base = `Estimativa — confirme com seu contador. Fonte: ${fonte}. Vigente desde ${formatarDataBR(usado.vigencia_inicio)}.`;
  return usado.provisorio ? `${base} Valor provisório.` : base;
}

/** Lançada = há um lançamento com exatamente a descrição e a data do vencimento. */
export function obrigacoesComSituacao(
  obrigacoes: ObrigacaoNoCalendario[], lancamentos: { descricao: string; data: string }[],
): (ObrigacaoNoCalendario & { lancada: boolean })[] {
  const lancados = new Set(lancamentos.map((l) => `${l.data}|${l.descricao}`));
  return obrigacoes.map((o) => ({ ...o, lancada: lancados.has(`${o.vencimento}|${descricaoDaObrigacao(o)}`) }));
}

/**
 * Valores iniciais do formulário ao lançar uma obrigação. A competência (quando há) é a do imposto, para ele pesar
 * na DRE no mês da receita que o gerou, e não no do vencimento.
 */
export function preenchimentoDaObrigacao(o: ObrigacaoNoCalendario, valor: number | null): Partial<NovoLancamento> {
  return {
    tipo: 'despesa',
    status: 'pendente',
    categoria: 'impostos',
    descricao: descricaoDaObrigacao(o),
    data: o.vencimento,
    ...(o.competencia && { competencia: o.competencia }),
    ...(valor !== null && { valor }),
  };
}

export interface ContextoFiscal {
  perfil: PerfilFiscal;
  parametros: ParametroFiscal[];
  lancamentos: LancamentoDre[];
  personalizadas: CategoriaPersonalizada[];
  hoje: string;
}

/** DAS do Simples da competência. null sem anexo ou sem o parâmetro; `aliquota` null acima do limite. */
export function detalheDoSimples(c: ContextoFiscal, competencia: string) {
  const anexo = c.perfil.anexo_simples;
  const parametro = anexo && valorDoParametro(c.parametros, 'simples_anexos', competencia);
  if (!anexo || !parametro) return null;
  const receita12 = rbt12(c.lancamentos, competencia, c.personalizadas);
  const aliquota = aliquotaEfetivaSimples(parametro.valor[anexo], receita12);
  // A receita de um mês só é o "RBT12" do mês seguinte calculado apenas com os lançamentos dele.
  const doMes = c.lancamentos.filter((l) => competenciaDe(l) === competencia);
  const receitaDoMes = rbt12(doMes, somarMeses(competencia, 1), c.personalizadas);
  return {
    rbt12: receita12,
    receitaDoMes,
    aliquota,
    provisao: aliquota ? provisaoDas(receitaDoMes, aliquota.efetiva) : null,
    usado: parametro.usado,
  };
}

const SEM_VALOR = { valor: null, usado: null } as const;

/** Valor estimado do DAS (MEI ou Simples) da competência; o parâmetro é o em vigor nela. */
export function dasEstimado(
  c: ContextoFiscal, competencia: string,
): { valor: number | null; usado: ParametroUsado | null } {
  if (c.perfil.regime === 'mei') {
    const parametro = valorDoParametro(c.parametros, 'das_mei', competencia);
    if (!parametro || !c.perfil.atividade_mei) return SEM_VALOR;
    return { valor: dasMeiMensal(parametro.valor, c.perfil.atividade_mei), usado: parametro.usado };
  }
  // Mês que ainda não começou não tem receita que sustente uma provisão.
  if (c.perfil.regime !== 'simples' || competencia > inicioDoMes(c.hoje)) return SEM_VALOR;
  const detalhe = detalheDoSimples(c, competencia);
  return detalhe?.provisao ? { valor: detalhe.provisao, usado: detalhe.usado } : SEM_VALOR;
}

/** MEI com atividade: alguma guia do calendário está numa competência sem `das_mei` válido. */
export function faltaParametroDoDasMei(
  perfil: PerfilFiscal, parametros: ParametroFiscal[], obrigacoes: ObrigacaoNoCalendario[],
): boolean {
  if (perfil.regime !== 'mei' || !perfil.atividade_mei) return false;
  return obrigacoes.some(
    (o) => o.pagamento && !!o.competencia && !valorDoParametro(parametros, 'das_mei', o.competencia),
  );
}

/** O primeiro DAS a vencer a partir de hoje (MEI e Simples); null sem calendário. */
export function proximaGuia(c: ContextoFiscal): (ObrigacaoNoCalendario & { competencia: string }) | null {
  const { regime } = c.perfil;
  if (regime !== 'mei' && regime !== 'simples') return null;
  const calendario = valorDoParametro(c.parametros, 'calendario_fiscal', c.hoje);
  if (!calendario) return null;
  const guia = calendarioFiscal(calendario.valor, regime, c.hoje, 2).find((o) => o.pagamento && o.competencia);
  return (guia as (ObrigacaoNoCalendario & { competencia: string }) | undefined) ?? null;
}

export function proximoDas(
  c: ContextoFiscal,
): { descricao: string; vencimento: string; valor: number | null; usado: ParametroUsado | null } | null {
  const guia = proximaGuia(c);
  if (!guia) return null;
  return { descricao: descricaoDaObrigacao(guia), vencimento: guia.vencimento, ...dasEstimado(c, guia.competencia) };
}
