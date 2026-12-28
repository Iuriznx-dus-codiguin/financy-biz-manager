// A lista de categorias no cache do React Query depois de uma gravação.
import type { QueryClient, QueryKey } from '@tanstack/react-query';

/**
 * Altera a lista já lida e relê (o banco devolve em ordem de nome). Sem lista (a leitura falhou ou não terminou),
 * não grava nada: uma lista só com a categoria nova valeria como completa e as outras sumiriam, inclusive dos
 * cálculos da DRE, do teto do MEI e do Fator R. A promessa termina quando a releitura acaba, com ou sem sucesso.
 */
export async function alterarListaNoCache<T>(
  cliente: QueryClient, chave: QueryKey, alterar: (lista: T[]) => T[],
): Promise<void> {
  // Uma leitura iniciada antes da gravação não pode valer.
  await cliente.cancelQueries({ queryKey: chave, exact: true });
  cliente.setQueryData<T[]>(chave, (lista) => lista && alterar(lista));
  await cliente.invalidateQueries({ queryKey: chave, exact: true });
}
