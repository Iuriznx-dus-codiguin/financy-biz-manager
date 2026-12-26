import { beforeEach, describe, expect, it, vi } from 'vitest';

const chamadas = vi.hoisted(() => ({ rpc: vi.fn(), apagar: vi.fn() }));
// Sem DOM: useMutation devolve as próprias opções, e o teste chama a mutationFn.
vi.mock('@tanstack/react-query', () => ({ useMutation: (opcoes: unknown) => opcoes, useQuery: () => ({}) }));
vi.mock('@/features/auth/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/features/dashboards/useDashboard', () => ({ useDashboard: () => ({ currentDashboard: { id: 'd1' } }) }));
vi.mock('@/features/contas/useContas', () => ({
  paraErro: (e: { message: string }) => new Error(e.message),
  useAposMutacao: () => async () => {},
}));
vi.mock('@/shared/lib/rpcNovas', () => ({ rpcNova: chamadas.rpc }));
vi.mock('@/shared/lib/tabelasNovas', () => ({
  tabelaNova: () => ({}),
  tabelaDeLancamentos: (tipo: string) => ({
    delete: () => ({
      eq: (coluna: string, valor: unknown) => { chamadas.apagar(tipo, coluna, valor); return Promise.resolve({ error: null }); },
    }),
  }),
}));

const { useExcluirLancamento } = await import('./useLancamentos');
type Entrada = Parameters<ReturnType<typeof useExcluirLancamento>['mutate']>[0];
// Não é um componente: o nome sem "use" deixa claro que aqui não há regras de hooks a seguir.
const opcoesDaExclusao = useExcluirLancamento as unknown as () => { mutationFn: (e: Entrada) => Promise<void> };
const excluir = (entrada: Entrada) => opcoesDaExclusao().mutationFn(entrada);

describe('useExcluirLancamento', () => {
  beforeEach(() => {
    chamadas.rpc.mockReset().mockResolvedValue({ data: 2, error: null });
    chamadas.apagar.mockReset();
  });

  it('com vínculo (retirada do sócio) apaga o par por excluir_retirada, sem delete direto', async () => {
    await excluir({ tipo: 'despesa', id: 7, vinculo: 'v1' });
    expect(chamadas.rpc).toHaveBeenCalledWith('excluir_retirada', { p_vinculo_id: 'v1' });
    expect(chamadas.apagar).not.toHaveBeenCalled();
  });

  it('sem vínculo apaga pelo id, como antes', async () => {
    await excluir({ tipo: 'despesa', id: 7, vinculo: null });
    expect(chamadas.apagar).toHaveBeenCalledWith('despesa', 'id', 7);
    expect(chamadas.rpc).not.toHaveBeenCalled();
  });

  it('o erro da RPC chega a quem chamou', async () => {
    chamadas.rpc.mockResolvedValue({ data: null, error: { message: 'sem acesso' } });
    await expect(excluir({ tipo: 'receita', id: 1, vinculo: 'v1' })).rejects.toThrow('sem acesso');
  });
});
