// Filtro, agrupamento por dia e estado na URL da tela de Lançamentos. Funções puras (testadas em filtro.test.ts).
import { TODO_PERIODO, paraRegra, type Lancamento } from '@/features/financeiro/modelo';
import { JANELA_EM_DIAS } from '@/shared/lib/alertas';
import { resultadoDoPeriodo } from '@/shared/lib/financeiro';
import { deCentavos, paraCentavos } from '@/shared/lib/dinheiro';
import { ehDataISO, fimDoMes, inicioDoMes, somarDias } from '@/shared/lib/datas';

export interface FiltroLancamentos {
  tipo?: 'receita' | 'despesa';
  situacao?: 'paga' | 'pendente' | 'vencida' | 'proximos_3_dias';
  contaId?: string;
  /** Slug do catálogo ou nome da categoria personalizada. */
  categoria?: string;
  /** Início e fim do período, inclusivos (AAAA-MM-DD). No todo o período, as pontas de TODO_PERIODO. */
  inicio: string;
  fim: string;
  /** Sem limite de mês (`periodo=todos` na URL): os alertas e o "Ver todas" do Início abrem assim. */
  todoPeriodo?: boolean;
  busca?: string;
}

/** Minúsculas e sem acento, para a busca. */
const normalizar = (texto: string): string => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/**
 * Aplica o filtro. "Vencida" = pendente com data anterior a hoje; "vencem em 3 dias" = pendente de hoje a hoje+3 (a
 * janela do alerta). Lançamento sem conta pertence à principal (é para onde o banco o leva), então o filtro pela
 * principal também o inclui.
 */
export function filtrarLancamentos(
  ls: Lancamento[], f: FiltroLancamentos, hoje: string, contaPrincipalId?: string | null,
): Lancamento[] {
  const termo = f.busca ? normalizar(f.busca) : '';
  const limiteProximos = somarDias(hoje, JANELA_EM_DIAS);
  return ls.filter((l) => {
    if (l.data < f.inicio || l.data > f.fim) return false;
    if (f.tipo && l.tipo !== f.tipo) return false;
    if (f.situacao === 'paga' && l.status !== 'paga') return false;
    if (f.situacao === 'pendente' && l.status !== 'pendente') return false;
    if (f.situacao === 'vencida' && !(l.status === 'pendente' && l.data < hoje)) return false;
    if (f.situacao === 'proximos_3_dias' && !(l.status === 'pendente' && l.data >= hoje && l.data <= limiteProximos)) return false;
    if (f.contaId) {
      const conta = l.contaId ?? contaPrincipalId ?? null;
      if (conta !== f.contaId) return false;
    }
    if (f.categoria && l.categoria !== f.categoria && l.categoriaPersonalizada !== f.categoria) return false;
    if (termo) {
      const alvo = normalizar([l.descricao, l.contraparte, l.categoria, l.categoriaPersonalizada].filter(Boolean).join(' '));
      if (!alvo.includes(termo)) return false;
    }
    return true;
  });
}

export interface GrupoDoDia {
  data: string;
  itens: Lancamento[];
  /** Entradas menos saídas do dia, em centavos. */
  saldoDoDia: number;
}

/** Agrupa por data (mais recente primeiro, ou o contrário com 'asc'); dentro do dia mantém a ordem recebida. */
export function agruparPorDia(ls: Lancamento[], ordem: 'desc' | 'asc' = 'desc'): GrupoDoDia[] {
  const grupos = new Map<string, GrupoDoDia>();
  for (const l of ls) {
    const grupo = grupos.get(l.data) ?? { data: l.data, itens: [], saldoDoDia: 0 };
    grupo.itens.push(l);
    grupo.saldoDoDia += (l.tipo === 'receita' ? 1 : -1) * paraCentavos(l.valor);
    grupos.set(l.data, grupo);
  }
  const sentido = ordem === 'asc' ? -1 : 1;
  return [...grupos.values()].sort((a, b) => (a.data < b.data ? sentido : a.data > b.data ? -sentido : 0));
}

export interface ResumoDoFiltro {
  /** Receitas pagas, despesas pagas e o resultado (regra única `resultadoDoPeriodo`, spec §5.2). */
  recebido: number;
  pago: number;
  resultado: number;
  /** Pendentes à parte; nunca entram no resultado. */
  aReceber: number;
  aPagar: number;
  vencidas: number;
}

/** Resumo do que está na lista: só pagos entram no resultado; pendentes viram "a receber / a pagar". */
export function resumoDoFiltro(ls: Lancamento[], inicio: string, fim: string, hoje: string): ResumoDoFiltro {
  const { receitas, despesas, resultado } = resultadoDoPeriodo(ls.map(paraRegra), inicio, fim);
  let aReceber = 0;
  let aPagar = 0;
  let vencidas = 0;
  for (const l of ls) {
    if (l.status !== 'pendente') continue;
    if (l.tipo === 'receita') aReceber += paraCentavos(l.valor);
    else aPagar += paraCentavos(l.valor);
    if (l.data < hoje) vencidas++;
  }
  return { recebido: receitas, pago: despesas, resultado, aReceber: deCentavos(aReceber), aPagar: deCentavos(aPagar), vencidas };
}

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Lê o filtro da URL (`tipo`, `situacao`, `conta`, `categoria`, `busca`, `mes=AAAA-MM` ou `periodo=todos`); sem
 * período, o mês de hoje. `periodo=todos` prevalece sobre `mes`.
 */
export function filtroDaUrl(params: URLSearchParams, hoje: string): FiltroLancamentos {
  let f: FiltroLancamentos;
  if (params.get('periodo') === 'todos') {
    f = { inicio: TODO_PERIODO.inicio, fim: TODO_PERIODO.fim, todoPeriodo: true };
  } else {
    const mes = params.get('mes');
    const dia1 = mes && MES.test(mes) ? `${mes}-01` : inicioDoMes(hoje);
    f = { inicio: dia1, fim: fimDoMes(dia1) };
  }
  const tipo = params.get('tipo');
  if (tipo === 'receita' || tipo === 'despesa') f.tipo = tipo;
  const situacao = params.get('situacao');
  if (situacao === 'paga' || situacao === 'pendente' || situacao === 'vencida' || situacao === 'proximos_3_dias') {
    f.situacao = situacao;
  }
  const conta = params.get('conta');
  if (conta) f.contaId = conta;
  const categoria = params.get('categoria');
  if (categoria) f.categoria = categoria;
  const busca = params.get('busca');
  if (busca?.trim()) f.busca = busca;
  return f;
}

/** Inverso de `filtroDaUrl`: o período vai como `periodo=todos` ou o mês de `inicio`; só entra o que foi filtrado. */
export function urlDoFiltro(f: FiltroLancamentos): URLSearchParams {
  const params = new URLSearchParams();
  if (f.tipo) params.set('tipo', f.tipo);
  if (f.situacao) params.set('situacao', f.situacao);
  if (f.contaId) params.set('conta', f.contaId);
  if (f.categoria) params.set('categoria', f.categoria);
  if (f.todoPeriodo) params.set('periodo', 'todos');
  else if (ehDataISO(f.inicio)) params.set('mes', f.inicio.slice(0, 7));
  if (f.busca?.trim()) params.set('busca', f.busca);
  return params;
}
