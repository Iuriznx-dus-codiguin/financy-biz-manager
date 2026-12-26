// Perfil fiscal do perfil empresarial atual (React Query). No máximo um por perfil.
import { useMutation, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { paraErro } from '@/features/contas/useContas';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useConsultaOpcional } from '@/shared/lib/consultaOpcional';
import type { PerfilFiscal } from '@/shared/lib/fiscal';
import { tabelaNova } from '@/shared/lib/tabelasNovas';

type Linha = Record<string, unknown>;

function deLinhaPerfilFiscal(l: Linha): PerfilFiscal {
  return {
    regime: l.regime as PerfilFiscal['regime'],
    anexo_simples: (l.anexo_simples as PerfilFiscal['anexo_simples']) ?? null,
    atividade_mei: (l.atividade_mei as PerfilFiscal['atividade_mei']) ?? null,
    uf: (l.uf as string | null) ?? null,
    inicio_atividade: (l.inicio_atividade as string | null) ?? null,
  };
}

/** `data` é null quando o perfil ainda não preencheu. `ativo` falso não lê nada. */
export function usePerfilFiscal(ativo = true): UseQueryResult<PerfilFiscal | null> & { indisponivel: boolean } {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useConsultaOpcional<PerfilFiscal | null>({
    queryKey: ['perfil-fiscal', dashboardId],
    enabled: ativo && !!dashboardId,
    vazio: null,
    ler: async () => {
      const { data, error } = await tabelaNova('perfil_fiscal')
        .select('*')
        .eq('dashboard_id', dashboardId as string)
        .maybeSingle();
      return { data: data ? deLinhaPerfilFiscal(data as Linha) : null, error };
    },
  });
}

export function useSalvarPerfilFiscal(): UseMutationResult<void, Error, PerfilFiscal> {
  const { user } = useAuth();
  const { currentDashboard } = useDashboard();
  const queryClient = useQueryClient();
  const dashboardId = currentDashboard?.id;
  return useMutation({
    mutationFn: async (perfil) => {
      const { error } = await tabelaNova('perfil_fiscal').upsert(
        { ...perfil, dashboard_id: dashboardId, user_id: user?.id },
        { onConflict: 'dashboard_id' },
      );
      if (error) throw paraErro(error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['perfil-fiscal', dashboardId] }),
  });
}
