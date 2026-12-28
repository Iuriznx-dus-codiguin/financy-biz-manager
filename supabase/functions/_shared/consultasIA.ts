// Leitura do banco para as functions de IA: o perfil do usuário e os dados que as regras de resumoIA.ts e
// assistente.ts recebem. Aqui só se lê; nenhuma conta é feita.
// Tabela ou coluna nova ainda ausente (functions publicadas antes da migração) vira lista vazia com `ausente`.
import type { CategoriaPersonalizada, TipoLancamento, TipoPerfil } from './categorias.ts';
import { lancamentosDoPeriodo } from './consultas.ts';
import type { DataISO } from './datas.ts';
import type { TransferenciaRegra } from './financeiro.ts';
import { ErroHttp, proibido } from './http.ts';
import type { OrcamentoRegra } from './orcamento.ts';
import type { ContaParaIA, DadosParaIA, LancamentoParaIA, ObjetivoParaIA } from './resumoIA.ts';
import type { SupabaseClient } from './supabase.ts';

const ESTRUTURA_AUSENTE = new Set(['42P01', 'PGRST205', '42703', 'PGRST204']);

/** Tabela (42P01, PGRST205) ou coluna (42703, PGRST204) que o banco ainda não tem. */
export function ehEstruturaAusente(erro: unknown): boolean {
  const codigo = erro && typeof erro === 'object' ? (erro as { code?: unknown }).code : undefined;
  return typeof codigo === 'string' && ESTRUTURA_AUSENTE.has(codigo);
}

export interface Lido<T> {
  linhas: T[];
  /** A tabela ou uma coluna lida ainda não existe no banco. */
  ausente: boolean;
}

type Resposta = { data: unknown; error: { code?: string; message: string } | null };

async function lerOpcional<T>(consulta: PromiseLike<Resposta>, nome: string): Promise<Lido<T>> {
  const { data, error } = await consulta;
  if (error) {
    if (ehEstruturaAusente(error)) return { linhas: [], ausente: true };
    throw new Error(`Erro ao consultar ${nome}: ${error.message}`);
  }
  return { linhas: (data ?? []) as T[], ausente: false };
}

type Linha = Record<string, unknown>;
const numeroOuNulo = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const textoOuNulo = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));

export async function contasDoPerfil(supabase: SupabaseClient, userId: string, dashboardId: string): Promise<Lido<ContaParaIA>> {
  const lido = await lerOpcional<Linha>(
    supabase.from('contas_financeiras')
      .select('id, nome, tipo, saldo_inicial, data_saldo_inicial, principal, arquivada, limite, dia_fechamento, dia_vencimento')
      .eq('user_id', userId).eq('dashboard_id', dashboardId)
      .order('principal', { ascending: false }).order('nome', { ascending: true }),
    'contas',
  );
  return {
    ausente: lido.ausente,
    linhas: lido.linhas.map((c) => ({
      id: String(c.id),
      nome: String(c.nome ?? ''),
      tipo: c.tipo as ContaParaIA['tipo'],
      saldo_inicial: Number(c.saldo_inicial ?? 0),
      data_saldo_inicial: textoOuNulo(c.data_saldo_inicial),
      principal: c.principal === true,
      arquivada: c.arquivada === true,
      limite: numeroOuNulo(c.limite),
      dia_fechamento: numeroOuNulo(c.dia_fechamento),
      dia_vencimento: numeroOuNulo(c.dia_vencimento),
    })),
  };
}

export async function personalizadasDoPerfil(
  supabase: SupabaseClient, userId: string, dashboardId: string,
): Promise<Lido<CategoriaPersonalizada>> {
  return lerOpcional<CategoriaPersonalizada>(
    supabase.from('categorias_personalizadas').select('nome, tipo, grupo_dre')
      .eq('user_id', userId).eq('dashboard_id', dashboardId).eq('ativo', true).order('nome'),
    'categorias personalizadas',
  );
}

/** Todo o histórico: o saldo e as faturas dependem dele (as mesmas pontas que o front usa). */
const TODO_PERIODO = { inicio: '1900-01-01', fim: '2999-12-31' };
const COLUNAS_DO_LANCAMENTO = 'id, valor, status, data, data_pagamento, competencia, conta_id, categoria, '
  + 'categoria_personalizada, descricao, parcela_total, vinculo_id';

async function lancamentosDoPerfil(
  supabase: SupabaseClient, tipo: TipoLancamento, userId: string, dashboardId: string,
): Promise<Lido<LancamentoParaIA>> {
  try {
    const linhas = await lancamentosDoPeriodo<Linha>(
      supabase, tipo === 'receita' ? 'receitas' : 'despesas', COLUNAS_DO_LANCAMENTO, { userId, dashboardId, ...TODO_PERIODO },
    );
    return {
      ausente: false,
      linhas: linhas.map((l) => ({
        id: Number(l.id),
        tipo,
        valor: Number(l.valor),
        status: l.status === 'pendente' ? 'pendente' : 'paga',
        data: String(l.data),
        data_pagamento: textoOuNulo(l.data_pagamento),
        competencia: textoOuNulo(l.competencia),
        conta_id: textoOuNulo(l.conta_id),
        categoria: String(l.categoria ?? ''),
        categoria_personalizada: textoOuNulo(l.categoria_personalizada),
        descricao: String(l.descricao ?? ''),
        parcela_total: numeroOuNulo(l.parcela_total),
        vinculo_id: textoOuNulo(l.vinculo_id),
      })),
    };
  } catch (erro) {
    if (ehEstruturaAusente(erro)) return { linhas: [], ausente: true };
    throw erro;
  }
}

const NADA: Lido<never> = { linhas: [], ausente: false };

/**
 * Tudo o que resumoParaIA e respostaDaConsulta recebem, do perfil: contas, transferências, receitas e despesas de
 * todo o período, categorias personalizadas e, no pessoal, orçamentos e objetivos. Tabela ou coluna ausente vira
 * lista vazia com `parcial: true`; outro erro sobe.
 */
export async function dadosParaIA(
  supabase: SupabaseClient, userId: string, dashboardId: string, modo: TipoPerfil, mes: DataISO, hoje: DataISO,
): Promise<DadosParaIA> {
  const pessoal = modo === 'personal';
  const doPerfil = (tabela: string, colunas: string) =>
    supabase.from(tabela).select(colunas).eq('user_id', userId).eq('dashboard_id', dashboardId);
  const [contas, transferencias, receitas, despesas, personalizadas, orcamentos, objetivos] = await Promise.all([
    contasDoPerfil(supabase, userId, dashboardId),
    lerOpcional<Linha>(doPerfil('transferencias', 'conta_origem_id, conta_destino_id, valor, data'), 'transferências'),
    lancamentosDoPerfil(supabase, 'receita', userId, dashboardId),
    lancamentosDoPerfil(supabase, 'despesa', userId, dashboardId),
    personalizadasDoPerfil(supabase, userId, dashboardId),
    pessoal ? lerOpcional<Linha>(doPerfil('orcamentos', 'categoria, categoria_personalizada, valor_mensal'), 'orçamentos') : NADA,
    pessoal ? lerOpcional<Linha>(doPerfil('metas', 'titulo, valor_meta, valor_atual, prazo'), 'objetivos') : NADA,
  ]);
  return {
    modo,
    hoje,
    mes,
    contas: contas.linhas,
    transferencias: transferencias.linhas.map((t): TransferenciaRegra => ({
      conta_origem_id: String(t.conta_origem_id),
      conta_destino_id: String(t.conta_destino_id),
      valor: Number(t.valor),
      data: String(t.data),
    })),
    lancamentos: [...receitas.linhas, ...despesas.linhas],
    personalizadas: personalizadas.linhas,
    orcamentos: orcamentos.linhas.map((o): OrcamentoRegra => ({
      categoria: String(o.categoria),
      categoria_personalizada: String(o.categoria_personalizada ?? ''),
      valor_mensal: Number(o.valor_mensal),
    })),
    objetivos: objetivos.linhas.map((o): ObjetivoParaIA => ({
      titulo: String(o.titulo ?? ''),
      valor_meta: Number(o.valor_meta),
      valor_atual: Number(o.valor_atual ?? 0),
      prazo: String(o.prazo),
    })),
    parcial: [contas, transferencias, receitas, despesas, personalizadas, orcamentos, objetivos].some((l) => l.ausente),
  };
}

/**
 * Perfil em que o usuário está: o informado (403 se não for dele) ou o principal. O modo vem do `type` gravado em
 * `user_dashboards`, nunca do corpo da requisição.
 */
export async function perfilDoUsuario(
  supabase: SupabaseClient, userId: string, dashboardId: string | null,
): Promise<{ dashboardId: string; modo: TipoPerfil }> {
  let id = dashboardId;
  if (!id) {
    const { data, error } = await supabase.rpc('get_user_main_dashboard', { p_user_id: userId });
    if (error || !data) throw new ErroHttp(500, 'PERFIL_INDISPONIVEL', 'Não foi possível identificar o perfil.');
    id = String(data);
  }
  const { data, error } = await supabase.from('user_dashboards').select('id, type')
    .eq('id', id).eq('user_id', userId).maybeSingle();
  if (error || !data) throw proibido('Dashboard não encontrado');
  return { dashboardId: String(data.id), modo: data.type === 'business' ? 'business' : 'personal' };
}
