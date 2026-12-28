// Contas, cartões e transferências do perfil atual (React Query). As mutações atualizam também as telas antigas.
import { useMutation, useQuery, useQueryClient, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { useAppContext } from '@/features/financeiro/AppContext';
import { mensagemDeErro } from '@/shared/lib/erros';
import type { TipoConta } from '@/shared/lib/financeiro';
import { rpcNova } from '@/shared/lib/rpcNovas';
import { tabelaNova, type ContaFinanceira, type Transferencia } from '@/shared/lib/tabelasNovas';

type Linha = Record<string, unknown>;

/** Erro do banco → Error com a mensagem pronta para o usuário (o erro original fica em `causa`). */
export function paraErro(erro: unknown): Error {
  return Object.assign(new Error(mensagemDeErro(erro)), { causa: erro });
}

const numero = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export function deLinhaConta(l: Linha): ContaFinanceira {
  return {
    id: String(l.id),
    user_id: String(l.user_id),
    dashboard_id: String(l.dashboard_id),
    nome: String(l.nome),
    tipo: l.tipo as TipoConta,
    saldo_inicial: Number(l.saldo_inicial ?? 0),
    data_saldo_inicial: (l.data_saldo_inicial as string | null) ?? null,
    principal: l.principal === true,
    arquivada: l.arquivada === true,
    cor: (l.cor as string | null) ?? null,
    icone: (l.icone as string | null) ?? null,
    limite: numero(l.limite),
    dia_fechamento: numero(l.dia_fechamento),
    dia_vencimento: numero(l.dia_vencimento),
    conta_pagamento_id: (l.conta_pagamento_id as string | null) ?? null,
  };
}

export function deLinhaTransferencia(l: Linha): Transferencia {
  return {
    id: String(l.id),
    dashboard_id: String(l.dashboard_id),
    conta_origem_id: String(l.conta_origem_id),
    conta_destino_id: String(l.conta_destino_id),
    valor: Number(l.valor),
    data: String(l.data),
    descricao: (l.descricao as string | null) ?? null,
    tipo: l.tipo as Transferencia['tipo'],
  };
}

/**
 * Depois de qualquer mutação: refaz as listas novas e as telas antigas (AppContext). A gravação já aconteceu, então
 * falha ao recarregar as telas antigas não vira erro da mutação.
 */
export function useAposMutacao(): () => Promise<void> {
  const queryClient = useQueryClient();
  const { currentDashboard } = useDashboard();
  const { carregarDados } = useAppContext();
  const dashboardId = currentDashboard?.id;
  return async () => {
    await Promise.all([
      // Sem o perfil: a retirada do sócio grava, edita e apaga lançamentos também no perfil pessoal.
      queryClient.invalidateQueries({ queryKey: ['lancamentos'] }),
      queryClient.invalidateQueries({ queryKey: ['contas', dashboardId] }),
      queryClient.invalidateQueries({ queryKey: ['transferencias', dashboardId] }),
      queryClient.invalidateQueries({ queryKey: ['orcamentos', dashboardId] }),
      queryClient.invalidateQueries({ queryKey: ['objetivos', dashboardId] }),
      queryClient.invalidateQueries({ queryKey: ['aportes', dashboardId] }),
      // O banco cria o contato pelo nome digitado no lançamento.
      queryClient.invalidateQueries({ queryKey: ['contatos', dashboardId] }),
      (async () => {
        try {
          await carregarDados();
        } catch (erro) {
          console.warn('Gravado, mas não foi possível recarregar os dados:', erro);
        }
      })(),
    ]);
  };
}

export function useContas(): UseQueryResult<ContaFinanceira[]> {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useQuery({
    queryKey: ['contas', dashboardId],
    enabled: !!dashboardId,
    queryFn: async () => {
      const { data, error } = await tabelaNova('contas_financeiras')
        .select('*')
        .eq('dashboard_id', dashboardId as string)
        .order('principal', { ascending: false })
        .order('nome', { ascending: true });
      if (error) throw paraErro(error);
      return (data ?? []).map((l) => deLinhaConta(l as Linha));
    },
  });
}

export function useTransferencias(intervalo?: { inicio: string; fim: string }): UseQueryResult<Transferencia[]> {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useQuery({
    queryKey: ['transferencias', dashboardId, intervalo?.inicio ?? null, intervalo?.fim ?? null],
    enabled: !!dashboardId,
    queryFn: async () => {
      let consulta = tabelaNova('transferencias').select('*').eq('dashboard_id', dashboardId as string);
      if (intervalo) consulta = consulta.gte('data', intervalo.inicio).lte('data', intervalo.fim);
      const { data, error } = await consulta.order('data', { ascending: false });
      if (error) throw paraErro(error);
      return (data ?? []).map((l) => deLinhaTransferencia(l as Linha));
    },
  });
}

export function useSalvarConta(): UseMutationResult<void, Error, Partial<ContaFinanceira> & { nome: string; tipo: TipoConta }> {
  const { user } = useAuth();
  const { currentDashboard } = useDashboard();
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async (conta) => {
      const { id, user_id: _usuario, dashboard_id: _perfil, ...campos } = conta;
      void _usuario; void _perfil;
      const { error } = id
        ? await tabelaNova('contas_financeiras').update(campos).eq('id', id)
        : await tabelaNova('contas_financeiras').insert({ ...campos, user_id: user?.id, dashboard_id: currentDashboard?.id });
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

export function useArquivarConta(): UseMutationResult<void, Error, { id: string; arquivada: boolean }> {
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async ({ id, arquivada }) => {
      const { error } = await tabelaNova('contas_financeiras').update({ arquivada }).eq('id', id);
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

export function useExcluirConta(): UseMutationResult<void, Error, string> {
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async (id) => {
      const { error } = await tabelaNova('contas_financeiras').delete().eq('id', id);
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

export function useCriarTransferencia(): UseMutationResult<void, Error, Omit<Transferencia, 'id' | 'dashboard_id' | 'tipo'>> {
  const { user } = useAuth();
  const { currentDashboard } = useDashboard();
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async (transferencia) => {
      const { error } = await tabelaNova('transferencias').insert({
        ...transferencia, user_id: user?.id, dashboard_id: currentDashboard?.id, tipo: 'transferencia',
      });
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

export function usePagarFatura(): UseMutationResult<void, Error, { cartaoId: string; contaOrigemId: string; valor: number; data: string }> {
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async ({ cartaoId, contaOrigemId, valor, data }) => {
      const { error } = await rpcNova('pagar_fatura', {
        p_cartao_id: cartaoId, p_conta_origem_id: contaOrigemId, p_valor: valor, p_data: data,
      });
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}
