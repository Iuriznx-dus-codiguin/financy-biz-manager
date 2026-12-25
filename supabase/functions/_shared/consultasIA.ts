// Leitura do banco para as functions de IA: o perfil do usuário e os dados que as regras de resumoIA.ts e
// assistente.ts recebem. Aqui só se lê; nenhuma conta é feita.
// Tabela ou coluna nova ainda ausente (functions publicadas antes da migração) vira lista vazia com `ausente`.
import type { CategoriaPersonalizada, TipoPerfil } from './categorias.ts';
import { ErroHttp, proibido } from './http.ts';
import type { ContaParaIA } from './resumoIA.ts';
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
