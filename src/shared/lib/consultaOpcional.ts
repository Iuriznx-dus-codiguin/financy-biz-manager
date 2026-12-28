// Consulta de tabela que pode ainda não existir (front publicado antes da migração): devolve o valor vazio e marca
// `indisponivel`, sem erro na tela.
import { useQuery, type QueryKey, type UseQueryResult } from '@tanstack/react-query';
import { paraErro } from '@/features/contas/useContas';
import { ehTabelaAusente } from '@/shared/lib/erros';

export function useConsultaOpcional<T>(opcoes: {
  queryKey: QueryKey;
  enabled?: boolean;
  vazio: T;
  ler: () => Promise<{ data: T; error: unknown }>;
}): UseQueryResult<T> & { indisponivel: boolean } {
  const consulta = useQuery({
    queryKey: opcoes.queryKey,
    enabled: opcoes.enabled,
    queryFn: async () => {
      const { data, error } = await opcoes.ler();
      if (error && ehTabelaAusente(error)) return { dados: opcoes.vazio, indisponivel: true };
      if (error) throw paraErro(error);
      return { dados: data, indisponivel: false };
    },
  });
  return {
    ...consulta,
    data: consulta.data?.dados,
    indisponivel: consulta.data?.indisponivel ?? false,
  } as UseQueryResult<T> & { indisponivel: boolean };
}
