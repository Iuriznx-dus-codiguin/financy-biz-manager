// Objetivos (tabela metas) e aportes do perfil atual (React Query). valor_atual, progresso e status são mantidos
// pelo banco e nunca são enviados daqui.
import { useMutation, useQuery, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { paraErro, useAposMutacao } from '@/features/contas/useContas';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert, TablesUpdate } from '@/integrations/supabase/types';
import { buscarTodas } from '@/shared/lib/paginacao';
import { rpcNova } from '@/shared/lib/rpcNovas';
import { tabelaNova, type AporteObjetivo } from '@/shared/lib/tabelasNovas';

type Linha = Record<string, unknown>;

export interface Objetivo {
  id: string;
  titulo: string;
  valor_meta: number;
  valor_atual: number;
  prazo: string;
  conta_id: string | null;
  created_at: string;
}

export function deLinhaObjetivo(l: Linha): Objetivo {
  return {
    id: String(l.id),
    titulo: String(l.titulo),
    valor_meta: Number(l.valor_meta),
    valor_atual: Number(l.valor_atual ?? 0),
    prazo: String(l.prazo),
    conta_id: (l.conta_id as string | null) ?? null,
    created_at: String(l.created_at),
  };
}

export function deLinhaAporte(l: Linha): AporteObjetivo {
  return {
    id: String(l.id),
    meta_id: String(l.meta_id),
    valor: Number(l.valor),
    data: String(l.data),
    transferencia_id: (l.transferencia_id as string | null) ?? null,
  };
}

export function useObjetivos(): UseQueryResult<Objetivo[]> {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useQuery({
    queryKey: ['objetivos', dashboardId],
    enabled: !!dashboardId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('metas')
        .select('*')
        .eq('dashboard_id', dashboardId as string)
        .order('prazo', { ascending: true });
      if (error) throw paraErro(error);
      return (data ?? []).map((l) => deLinhaObjetivo(l as Linha));
    },
  });
}

/** Todos os aportes do perfil numa leitura, do mais recente para o mais antigo. */
export function useAportes(): UseQueryResult<AporteObjetivo[]> {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useQuery({
    queryKey: ['aportes', dashboardId],
    enabled: !!dashboardId,
    queryFn: async () => {
      try {
        const linhas = await buscarTodas<Linha>((de, ate) =>
          tabelaNova('metas_aportes')
            .select('*')
            .eq('dashboard_id', dashboardId as string)
            .order('data', { ascending: false })
            .order('id', { ascending: false })
            .range(de, ate) as unknown as PromiseLike<{ data: Linha[] | null; error: null }>,
        );
        return linhas.map(deLinhaAporte);
      } catch (erro) {
        throw paraErro(erro);
      }
    },
  });
}

export function useSalvarObjetivo(): UseMutationResult<void, Error, Omit<Objetivo, 'id' | 'valor_atual' | 'created_at'> & { id?: string }> {
  const { user } = useAuth();
  const { currentDashboard } = useDashboard();
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async ({ id, titulo, valor_meta, prazo, conta_id }) => {
      // conta_id ainda não está em types.ts, daí as conversões de tipo.
      const campos = { titulo, valor_meta, prazo };
      const { error } = id
        ? await supabase.from('metas').update({ ...campos, conta_id } as TablesUpdate<'metas'>).eq('id', id)
        : await supabase.from('metas').insert({
            ...campos,
            // Sem conta, a coluna nem vai: criar objetivo funciona antes da migração.
            ...(conta_id ? { conta_id } : {}),
            // Obrigatória no banco e sem campo na tela nova; na edição, a que já existe é mantida.
            categoria: 'Financeira',
            user_id: user?.id as string,
            dashboard_id: currentDashboard?.id,
          } as TablesInsert<'metas'>);
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

/** Os aportes vão junto; as transferências já feitas ficam. */
export function useExcluirObjetivo(): UseMutationResult<void, Error, string> {
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('metas').delete().eq('id', id);
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

/** Valor positivo é aporte, negativo é resgate. */
export function useRegistrarAporte(): UseMutationResult<void, Error, { metaId: string; valor: number; data: string; contaOrigemId?: string | null }> {
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async ({ metaId, valor, data, contaOrigemId }) => {
      const { error } = await rpcNova('registrar_aporte', {
        p_meta_id: metaId, p_valor: valor, p_data: data, p_conta_origem_id: contaOrigemId ?? null,
      });
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

/** O banco apaga a transferência vinculada. */
export function useExcluirAporte(): UseMutationResult<void, Error, string> {
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await tabelaNova('metas_aportes').delete().eq('id', id);
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}
