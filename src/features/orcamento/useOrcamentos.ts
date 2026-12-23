// Orçamentos por categoria do perfil atual (React Query). O limite vale para todo mês.
import { useMutation, useQuery, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { paraErro, useAposMutacao } from '@/features/contas/useContas';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { tabelaNova, type Orcamento } from '@/shared/lib/tabelasNovas';

type Linha = Record<string, unknown>;

export function deLinhaOrcamento(l: Linha): Orcamento {
  return {
    id: String(l.id),
    dashboard_id: String(l.dashboard_id),
    categoria: String(l.categoria),
    categoria_personalizada: (l.categoria_personalizada as string | null) ?? '',
    valor_mensal: Number(l.valor_mensal),
  };
}

export function useOrcamentos(): UseQueryResult<Orcamento[]> {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useQuery({
    queryKey: ['orcamentos', dashboardId],
    enabled: !!dashboardId,
    queryFn: async () => {
      const { data, error } = await tabelaNova('orcamentos')
        .select('*')
        .eq('dashboard_id', dashboardId as string)
        .order('categoria', { ascending: true });
      if (error) throw paraErro(error);
      return (data ?? []).map((l) => deLinhaOrcamento(l as Linha));
    },
  });
}

/** Cria ou atualiza o limite de cada categoria, numa requisição só. */
export function useSalvarOrcamentos(): UseMutationResult<void, Error, Omit<Orcamento, 'id' | 'dashboard_id'>[]> {
  const { user } = useAuth();
  const { currentDashboard } = useDashboard();
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async (orcamentos) => {
      const { error } = await tabelaNova('orcamentos').upsert(
        orcamentos.map((o) => ({
          categoria: o.categoria,
          categoria_personalizada: o.categoria_personalizada || '',
          valor_mensal: o.valor_mensal,
          user_id: user?.id,
          dashboard_id: currentDashboard?.id,
        })),
        { onConflict: 'dashboard_id,categoria,categoria_personalizada' },
      );
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

export function useExcluirOrcamento(): UseMutationResult<void, Error, string> {
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await tabelaNova('orcamentos').delete().eq('id', id);
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}
