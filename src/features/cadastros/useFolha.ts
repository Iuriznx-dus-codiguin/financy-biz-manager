// Folha do perfil empresarial atual (tabela equipe_membros). Quem cria e ajusta a conta a pagar recorrente é o
// banco (salvar_membro_folha e o gatilho de exclusão).
import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { paraErro, useAposMutacao } from '@/features/contas/useContas';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { supabase } from '@/integrations/supabase/client';
import { rpcNova } from '@/shared/lib/rpcNovas';
import { deLinhaMembro, type MembroFolha } from './modelo';

export function useMembrosFolha(): UseQueryResult<MembroFolha[]> {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useQuery({
    queryKey: ['folha', dashboardId],
    enabled: !!dashboardId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('equipe_membros')
        .select('*')
        .eq('dashboard_id', dashboardId as string)
        .order('nome', { ascending: true });
      if (error) throw paraErro(error);
      return (data ?? []).map(deLinhaMembro);
    },
  });
}

/** A folha muda contas a pagar: refaz os lançamentos (e as telas antigas) junto. */
function useAposMudarFolha(): () => Promise<void> {
  const { currentDashboard } = useDashboard();
  const queryClient = useQueryClient();
  const aposMutacao = useAposMutacao();
  const dashboardId = currentDashboard?.id;
  return async () => {
    await Promise.all([queryClient.invalidateQueries({ queryKey: ['folha', dashboardId] }), aposMutacao()]);
  };
}

/** Sem `id`, cria. Devolve o id do membro. */
export function useSalvarMembroFolha(): UseMutationResult<string, Error, Omit<MembroFolha, 'id'> & { id?: string }> {
  const { currentDashboard } = useDashboard();
  const aposMudar = useAposMudarFolha();
  return useMutation({
    mutationFn: async (membro) => {
      const { data, error } = await rpcNova('salvar_membro_folha', {
        p_dashboard_id: currentDashboard?.id as string,
        p_id: membro.id ?? null,
        p_nome: membro.nome,
        p_tipo: membro.tipo,
        p_valor: membro.valor,
        p_periodicidade: membro.periodicidade,
        p_dia_pagamento: membro.diaPagamento,
        p_ativo: membro.ativo,
      });
      if (error) throw paraErro(error);
      return data as string;
    },
    onSuccess: aposMudar,
  });
}

export function useExcluirMembro(): UseMutationResult<void, Error, string> {
  const aposMudar = useAposMudarFolha();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await supabase.from('equipe_membros').delete().eq('id', id);
      if (error) throw paraErro(error);
    },
    onSuccess: aposMudar,
  });
}
