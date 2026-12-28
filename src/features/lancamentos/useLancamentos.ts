// Lançamentos unificados (receitas + despesas) do perfil atual, com marcar como pago e compra parcelada.
import { useMutation, useQuery, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { paraErro, useAposMutacao } from '@/features/contas/useContas';
import {
  deLinhaDespesa, deLinhaReceita, paraLinha, type Lancamento, type NovoLancamento,
} from '@/features/financeiro/modelo';
import { buscarTodas } from '@/shared/lib/paginacao';
import { rpcNova } from '@/shared/lib/rpcNovas';
import { tabelaDeLancamentos, tabelaNova } from '@/shared/lib/tabelasNovas';

type Linha = Record<string, unknown>;
type Tipo = Lancamento['tipo'];
type Intervalo = { inicio: string; fim: string };

const porDataDecrescente = (a: Lancamento, b: Lancamento) => (a.data === b.data ? b.id - a.id : a.data < b.data ? 1 : -1);

/** Lê receitas e despesas (todas as páginas) e junta numa lista só, da data mais recente para a mais antiga. */
async function buscarLancamentos(dashboardId: string, filtro: { intervalo?: Intervalo; apenasPendentes?: boolean }): Promise<Lancamento[]> {
  const ler = async (tipo: Tipo) => {
    const linhas = await buscarTodas<Linha>((de, ate) => {
      let consulta = tabelaDeLancamentos(tipo).select('*').eq('dashboard_id', dashboardId);
      if (filtro.intervalo) consulta = consulta.gte('data', filtro.intervalo.inicio).lte('data', filtro.intervalo.fim);
      if (filtro.apenasPendentes) consulta = consulta.eq('status', 'pendente');
      return consulta.order('data', { ascending: false }).order('id', { ascending: false }).range(de, ate);
    }).catch((erro) => { throw paraErro(erro); });
    return linhas.map(tipo === 'receita' ? deLinhaReceita : deLinhaDespesa);
  };
  const [receitas, despesas] = await Promise.all([ler('receita'), ler('despesa')]);
  return [...receitas, ...despesas].sort(porDataDecrescente);
}

export function useLancamentos(intervalo: Intervalo): UseQueryResult<Lancamento[]> {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useQuery({
    queryKey: ['lancamentos', dashboardId, intervalo.inicio, intervalo.fim],
    enabled: !!dashboardId,
    queryFn: () => buscarLancamentos(dashboardId as string, { intervalo }),
  });
}

/** Todos os pendentes do perfil, sem período. */
export function usePendentes(): UseQueryResult<Lancamento[]> {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useQuery({
    queryKey: ['lancamentos', dashboardId, 'pendentes'],
    enabled: !!dashboardId,
    queryFn: () => buscarLancamentos(dashboardId as string, { apenasPendentes: true }),
  });
}

/** Com `parcelas` > 1 numa despesa de cartão, usa criar_compra_parcelada; senão insert/update comum. */
export function useSalvarLancamento(): UseMutationResult<void, Error, NovoLancamento & { id?: number }> {
  const { user } = useAuth();
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async ({ id, parcelas, ...novo }) => {
      if (!id && novo.tipo === 'despesa' && (parcelas ?? 1) > 1 && novo.contaId) {
        const { data: conta, error: erroConta } = await tabelaNova('contas_financeiras')
          .select('tipo').eq('id', novo.contaId).maybeSingle();
        if (erroConta) throw paraErro(erroConta);
        if (conta?.tipo === 'cartao_credito') {
          const { error } = await rpcNova('criar_compra_parcelada', {
            p_conta_id: novo.contaId,
            p_descricao: novo.descricao,
            p_categoria: novo.categoria,
            p_valor_total: novo.valor,
            p_parcelas: parcelas as number,
            p_data: novo.data,
            p_fornecedor: novo.contraparte,
            p_categoria_personalizada: novo.categoriaPersonalizada,
          });
          if (error) throw paraErro(error);
          return;
        }
      }
      const linha = paraLinha({ ...novo });
      const { error } = id
        ? await tabelaDeLancamentos(novo.tipo).update(linha).eq('id', id)
        : await tabelaDeLancamentos(novo.tipo).insert({ ...linha, user_id: user?.id });
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

/**
 * Com `grupo`, apaga todas as parcelas da compra (a tela pergunta antes). Com `vinculo` (retirada do sócio), apaga o
 * par: a despesa da empresa e a receita do perfil pessoal.
 */
export function useExcluirLancamento(): UseMutationResult<
  void, Error, { tipo: Tipo; id: number; grupo?: string | null; vinculo?: string | null }
> {
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async ({ tipo, id, grupo, vinculo }) => {
      if (vinculo) {
        const { error } = await rpcNova('excluir_retirada', { p_vinculo_id: vinculo });
        if (error) throw paraErro(error);
        return;
      }
      const consulta = tabelaDeLancamentos(tipo).delete();
      const { error } = grupo ? await consulta.eq('grupo_parcelamento', grupo) : await consulta.eq('id', id);
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

export function useMarcarComoPago(): UseMutationResult<void, Error, { tipo: Tipo; id: number; data: string; contaId?: string }> {
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async ({ tipo, id, data, contaId }) => {
      const { error } = await rpcNova('marcar_como_pago', { p_tipo: tipo, p_id: id, p_data: data, p_conta_id: contaId ?? null });
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}

/** Só o status: o gatilho zera data_pagamento e mantém data, conta e competência. */
export function useMarcarComoPendente(): UseMutationResult<void, Error, { tipo: Tipo; id: number }> {
  const aposMutacao = useAposMutacao();
  return useMutation({
    mutationFn: async ({ tipo, id }) => {
      const { error } = await tabelaDeLancamentos(tipo).update({ status: 'pendente' }).eq('id', id);
      if (error) throw paraErro(error);
    },
    onSuccess: aposMutacao,
  });
}
