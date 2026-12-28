// Retirada do sócio (pró-labore ou distribuição de lucros): despesa na empresa e, com perfil pessoal de destino,
// a entrada ligada nele. Excluir é por useExcluirLancamento, com o vínculo.
import { useMutation, useQueryClient, type UseMutationResult } from '@tanstack/react-query';
import { paraErro, useAposMutacao } from '@/features/contas/useContas';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { rpcNova, type RpcsNovas } from '@/shared/lib/rpcNovas';

/** Devolve o vinculo_id. */
export function useRegistrarRetirada(): UseMutationResult<string, Error, RpcsNovas['registrar_retirada']['args']> {
  const { currentDashboard } = useDashboard();
  const queryClient = useQueryClient();
  const aposMutacao = useAposMutacao();
  const dashboardId = currentDashboard?.id;
  return useMutation({
    mutationFn: async (args) => {
      const { data, error } = await rpcNova('registrar_retirada', args);
      if (error) throw paraErro(error);
      return data as string;
    },
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['folha', dashboardId] }), aposMutacao()]);
    },
  });
}
