// Parâmetros fiscais (todas as chaves e vigências). Todos leem; só o admin grava (RLS).
import { useMutation, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { paraErro } from '@/features/contas/useContas';
import { useConsultaOpcional } from '@/shared/lib/consultaOpcional';
import type { ParametroFiscal } from '@/shared/lib/fiscal';
import { tabelaNova } from '@/shared/lib/tabelasNovas';

type Linha = Record<string, unknown>;
/** O id só interessa à tela do admin, para editar a linha. */
type ParametroGravado = ParametroFiscal & { id?: string };

function deLinhaParametro(l: Linha): ParametroGravado {
  return {
    id: String(l.id),
    chave: String(l.chave),
    vigencia_inicio: String(l.vigencia_inicio),
    vigencia_fim: (l.vigencia_fim as string | null) ?? null,
    valor: l.valor,
    fonte: String(l.fonte),
    provisorio: l.provisorio === true,
  };
}

export function useParametrosFiscais(ativo = true): UseQueryResult<ParametroGravado[]> & { indisponivel: boolean } {
  return useConsultaOpcional<ParametroGravado[]>({
    queryKey: ['parametros-fiscais'],
    enabled: ativo,
    vazio: [],
    ler: async () => {
      const { data, error } = await tabelaNova('parametros_fiscais')
        .select('*')
        .order('chave', { ascending: true })
        .order('vigencia_inicio', { ascending: true });
      return { data: (data ?? []).map((l) => deLinhaParametro(l as Linha)), error };
    },
  });
}

/** Com `id`, altera a linha; sem ele, cria uma vigência nova. */
export function useSalvarParametro(): UseMutationResult<void, Error, ParametroGravado> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...parametro }) => {
      // select().single(): sem permissão, o update não acha a linha e precisa virar erro, não sucesso silencioso.
      const gravacao = id
        ? tabelaNova('parametros_fiscais').update({ ...parametro }).eq('id', id)
        : tabelaNova('parametros_fiscais').insert({ ...parametro });
      const { error } = await gravacao.select().single();
      if (error) throw paraErro(error);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['parametros-fiscais'] }),
  });
}
