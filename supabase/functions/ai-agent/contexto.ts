// Contexto financeiro enviado ao modelo (cache de 10 min em ai_context_cache): o resumo do perfil pelas mesmas
// regras das telas (perfilDoUsuario → dadosParaIA → resumoParaIA). Impostos avulsos e folha não entram (spec §5.2).
import type { CategoriaPersonalizada, TipoPerfil } from '../_shared/categorias.ts';
import { dadosParaIA } from '../_shared/consultasIA.ts';
import { hojeISO, inicioDoMes } from '../_shared/datas.ts';
import { type ResumoParaIA, resumoParaIA } from '../_shared/resumoIA.ts';
import type { SupabaseClient } from '../_shared/supabase.ts';

/** Sobe quando o formato muda: entrada de outra versão no cache é ignorada e recalculada. */
const VERSAO = 2;

export interface ContextoFinanceiro {
  versao: typeof VERSAO;
  nomePreferido: string;
  hoje: string;
  resumo: ResumoParaIA;
  /** Para as categorias sugeridas no prompt. */
  personalizadas: CategoriaPersonalizada[];
}

async function montarContexto(
  supabase: SupabaseClient, userId: string, dashboardId: string, modo: TipoPerfil,
): Promise<ContextoFinanceiro> {
  const hoje = hojeISO();
  const [dados, onboarding] = await Promise.all([
    dadosParaIA(supabase, userId, dashboardId, modo, inicioDoMes(hoje), hoje),
    supabase.from('onboarding_data').select('nome_preferido').eq('user_id', userId).maybeSingle(),
  ]);
  return {
    versao: VERSAO,
    nomePreferido: (onboarding.data?.nome_preferido as string) || '',
    hoje,
    resumo: resumoParaIA(dados),
    personalizadas: dados.personalizadas,
  };
}

function valido(guardado: unknown, modo: TipoPerfil): guardado is ContextoFinanceiro {
  const c = guardado as Partial<ContextoFinanceiro> | null;
  return !!c && c.versao === VERSAO && c.hoje === hojeISO() && c.resumo?.modo === modo;
}

export async function contextoComCache(supabase: SupabaseClient, userId: string, dashboardId: string, modo: TipoPerfil) {
  const { data: cache } = await supabase
    .from('ai_context_cache')
    .select('context_data')
    .eq('user_id', userId)
    .eq('dashboard_id', dashboardId)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  if (valido(cache?.context_data, modo)) return cache.context_data;

  const contexto = await montarContexto(supabase, userId, dashboardId, modo);
  await supabase.from('ai_context_cache').upsert(
    { user_id: userId, dashboard_id: dashboardId, context_data: contexto, expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() },
    { onConflict: 'user_id,dashboard_id' },
  );
  return contexto;
}

export async function invalidarContexto(supabase: SupabaseClient, userId: string, dashboardId: string) {
  await supabase.from('ai_context_cache').delete().eq('user_id', userId).eq('dashboard_id', dashboardId);
}
