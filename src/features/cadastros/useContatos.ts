// Clientes e fornecedores do perfil atual (React Query).
import { useMutation, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { paraErro } from '@/features/contas/useContas';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useConsultaOpcional } from '@/shared/lib/consultaOpcional';
import { buscarTodas } from '@/shared/lib/paginacao';
import { tabelaNova } from '@/shared/lib/tabelasNovas';
import { deLinhaContato, type Contato } from './modelo';

type Linha = Record<string, unknown>;

/** Com `ativo` falso nada é lido (o perfil pessoal não usa contatos). */
export function useContatos(ativo = true): UseQueryResult<Contato[]> & { indisponivel: boolean } {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useConsultaOpcional<Contato[]>({
    queryKey: ['contatos', dashboardId],
    enabled: ativo && !!dashboardId,
    vazio: [],
    ler: async () => {
      try {
        const linhas = await buscarTodas<Linha>((de, ate) =>
          tabelaNova('contatos')
            .select('*')
            .eq('dashboard_id', dashboardId as string)
            .order('nome', { ascending: true })
            .order('id', { ascending: true })
            .range(de, ate));
        return { data: linhas.map(deLinhaContato), error: null };
      } catch (erro) {
        return { data: [], error: erro };
      }
    },
  });
}

/** Sem `id`, cria no perfil atual. Devolve o contato gravado (o banco apara o nome). */
export function useSalvarContato(): UseMutationResult<Contato, Error, Omit<Contato, 'id'> & { id?: string }> {
  const { user } = useAuth();
  const { currentDashboard } = useDashboard();
  const queryClient = useQueryClient();
  const dashboardId = currentDashboard?.id;
  return useMutation({
    mutationFn: async ({ id, nome, tipo, documento, email, telefone }) => {
      const campos = { nome, tipo, documento: documento || null, email: email || null, telefone: telefone || null };
      const gravacao = id
        ? tabelaNova('contatos').update(campos).eq('id', id)
        : tabelaNova('contatos').insert({ ...campos, user_id: user?.id, dashboard_id: dashboardId });
      const { data, error } = await gravacao.select().single();
      if (error) throw paraErro(error);
      return deLinhaContato(data as Linha);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['contatos', dashboardId] }),
  });
}

export function useExcluirContato(): UseMutationResult<void, Error, string> {
  const { currentDashboard } = useDashboard();
  const queryClient = useQueryClient();
  const dashboardId = currentDashboard?.id;
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await tabelaNova('contatos').delete().eq('id', id);
      if (error) throw paraErro(error);
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['contatos', dashboardId] }),
        // O banco tira o vínculo dos lançamentos do contato excluído.
        queryClient.invalidateQueries({ queryKey: ['lancamentos', dashboardId] }),
      ]);
    },
  });
}
