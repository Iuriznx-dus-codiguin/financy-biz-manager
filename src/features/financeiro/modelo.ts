// Lançamento unificado (receita ou despesa) usado pelas telas novas, e os mapeadores de/para as linhas do banco.
import type { LancamentoRegra } from '@/shared/lib/financeiro';
import type { LancamentoCartao } from '@/shared/lib/cartao';
import type { LancamentoCategorizado } from '@/shared/lib/orcamento';
import type { LancamentoDre } from '@/shared/lib/dre';
import type { ContaFinanceira } from '@/shared/lib/tabelasNovas';

export interface Lancamento {
  id: number;
  tipo: 'receita' | 'despesa';
  descricao: string;
  valor: number;
  categoria: string;
  categoriaPersonalizada: string | null;
  data: string;
  dataPagamento: string | null;
  competencia: string | null;
  status: 'paga' | 'pendente';
  contaId: string | null;
  /** Cliente (receita) ou fornecedor (despesa). */
  contraparte: string | null;
  formaPagamento: string;
  origem: string | null;
  parcela: { numero: number; total: number; grupo: string } | null;
  recorrente: boolean;
  tipoRecorrencia: string | null;
  statusRecorrencia: 'paga' | 'pendente' | null;
  dashboardId: string;
  contatoId: string | null;
  /** Retirada do sócio: liga a despesa da empresa à receita do perfil pessoal. */
  vinculoId: string | null;
  /** Membro da folha que originou a conta. */
  equipeMembroId: string | null;
  /** Próxima cópia da recorrência. */
  proximaData: string | null;
  /** Dia do mês que a recorrência persegue. */
  diaAncora: number | null;
}

/**
 * Pontas do "todo o período": cobrem qualquer data de lançamento. Início e Contas leem o histórico inteiro com elas
 * (saldo e parcelas futuras) e Lançamentos as usa em `periodo=todos`, com a mesma chave de cache.
 */
export const TODO_PERIODO = { inicio: '1900-01-01', fim: '2999-12-31' } as const;

export type NovoLancamento = Omit<
  Lancamento,
  'id' | 'dataPagamento' | 'origem' | 'parcela' | 'contatoId' | 'vinculoId' | 'equipeMembroId' | 'proximaData' | 'diaAncora'
> & {
  parcelas?: number;
  /** Ausente = não mexe; null = sem contato escolhido (o banco religa pelo nome). */
  contatoId?: string | null;
  /** Próxima cópia da recorrência (o banco gera a partir dela). Ausente = não mexe; null = encerra a recorrência. */
  proximaData?: string | null;
};

type Linha = Record<string, unknown>;

const texto = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));

function deLinha(linha: Linha, tipo: Lancamento['tipo'], campoContraparte: 'cliente' | 'fornecedor'): Lancamento {
  const grupo = texto(linha.grupo_parcelamento);
  const numero = Number(linha.parcela_numero);
  const total = Number(linha.parcela_total);
  const statusRecorrencia = linha.status_recorrencia;
  const diaAncora = Number((linha.configuracao_recorrencia as { dia_ancora?: unknown } | null | undefined)?.dia_ancora);
  return {
    id: Number(linha.id),
    tipo,
    descricao: String(linha.descricao ?? ''),
    valor: Number(linha.valor),
    categoria: String(linha.categoria ?? ''),
    categoriaPersonalizada: texto(linha.categoria_personalizada),
    data: String(linha.data),
    dataPagamento: texto(linha.data_pagamento),
    competencia: texto(linha.competencia),
    status: linha.status === 'pendente' ? 'pendente' : 'paga',
    contaId: texto(linha.conta_id),
    contraparte: texto(linha[campoContraparte]),
    formaPagamento: String(linha.forma_pagamento ?? ''),
    origem: texto(linha.origem),
    parcela: grupo && numero > 0 && total > 0 ? { numero, total, grupo } : null,
    recorrente: linha.recorrente === true,
    tipoRecorrencia: texto(linha.tipo_recorrencia),
    statusRecorrencia: statusRecorrencia === 'paga' || statusRecorrencia === 'pendente' ? statusRecorrencia : null,
    dashboardId: String(linha.dashboard_id ?? ''),
    contatoId: texto(linha.contato_id),
    vinculoId: texto(linha.vinculo_id),
    equipeMembroId: texto(linha.equipe_membro_id),
    proximaData: texto(linha.proxima_data),
    diaAncora: diaAncora > 0 ? diaAncora : null,
  };
}

export const deLinhaReceita = (linha: Linha): Lancamento => deLinha(linha, 'receita', 'cliente');
export const deLinhaDespesa = (linha: Linha): Lancamento => deLinha(linha, 'despesa', 'fornecedor');

/**
 * Linha para insert/update. Não envia `id`, `origem`, `data_pagamento` nem as colunas de parcela (o gatilho e as
 * RPCs cuidam delas); conta e competência só vão quando informadas (nulas, o gatilho usa a principal e o mês da data).
 */
export function paraLinha(l: NovoLancamento): Linha {
  const linha: Linha = {
    descricao: l.descricao,
    valor: l.valor,
    categoria: l.categoria,
    categoria_personalizada: l.categoriaPersonalizada,
    data: l.data,
    status: l.status,
    forma_pagamento: l.formaPagamento,
    dashboard_id: l.dashboardId,
    recorrente: l.recorrente,
    tipo_recorrencia: l.tipoRecorrencia,
    [l.tipo === 'receita' ? 'cliente' : 'fornecedor']: l.contraparte,
  };
  if (l.contaId) linha.conta_id = l.contaId;
  if (l.competencia) linha.competencia = l.competencia;
  if (l.recorrente) linha.status_recorrencia = l.statusRecorrencia;
  if (l.proximaData !== undefined) linha.proxima_data = l.proximaData;
  if (l.contatoId !== undefined) linha.contato_id = l.contatoId;
  return linha;
}

/** Valores iniciais do formulário para editar um lançamento. */
export function paraFormulario(l: Lancamento): Partial<NovoLancamento> & { id: number } {
  return {
    id: l.id, tipo: l.tipo, descricao: l.descricao, valor: l.valor, categoria: l.categoria,
    categoriaPersonalizada: l.categoriaPersonalizada, data: l.data, competencia: l.competencia, status: l.status,
    contaId: l.contaId, contraparte: l.contraparte, contatoId: l.contatoId, formaPagamento: l.formaPagamento, recorrente: l.recorrente,
    tipoRecorrencia: l.tipoRecorrencia, statusRecorrencia: l.statusRecorrencia,
  };
}

/** Cartão → cartão de crédito, dinheiro → dinheiro, o resto (ou sem conta) → pix. */
export function formaPagamentoPadrao(conta: Pick<ContaFinanceira, 'tipo'> | null): string {
  if (conta?.tipo === 'cartao_credito') return 'cartao_credito';
  if (conta?.tipo === 'dinheiro') return 'dinheiro';
  return 'pix';
}

/**
 * Situação gravada numa conta: no cartão é sempre paga (spec §5.3 — a compra já aconteceu e entra na fatura pela
 * data; a fatura é que fica em aberto). Fora do cartão, vale a escolhida.
 */
export function statusNaConta(conta: Pick<ContaFinanceira, 'tipo'> | null, status: Lancamento['status']): Lancamento['status'] {
  return conta?.tipo === 'cartao_credito' ? 'paga' : status;
}

export function paraRegra(l: Lancamento): LancamentoRegra {
  return {
    tipo: l.tipo,
    valor: l.valor,
    status: l.status,
    data: l.data,
    data_pagamento: l.dataPagamento,
    competencia: l.competencia,
    conta_id: l.contaId,
  };
}

/** Entrada das regras de orçamento e relatórios: a da regra única mais o slug e a personalizada. */
export function paraRegraCategorizada(l: Lancamento): LancamentoCategorizado {
  return { ...paraRegra(l), categoria: l.categoria, categoria_personalizada: l.categoriaPersonalizada || null };
}

/** Entrada da DRE e das regras fiscais: a categorizada mais o id e o cliente/fornecedor. */
export function paraLancamentoDre(l: Lancamento): LancamentoDre {
  return { ...paraRegraCategorizada(l), id: l.id, contraparte: l.contraparte };
}

export function paraLancamentoCartao(l: Lancamento): LancamentoCartao {
  return {
    tipo: l.tipo,
    valor: l.valor,
    data: l.data,
    competencia: l.competencia,
    parcela_total: l.parcela?.total ?? null,
  };
}
