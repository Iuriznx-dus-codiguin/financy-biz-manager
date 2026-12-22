// Importação de extrato: envia as transações lidas para a área de revisão (transacoes_externas), confirma as escolhidas
// (confirmar_importacao) e ignora as demais. Todo erro lançado aqui já traz a mensagem pronta para o usuário.
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useDashboard } from '@/features/dashboards/useDashboard';
import { paraErro, useAposMutacao } from '@/features/contas/useContas';
import { ehTabelaAusente } from '@/shared/lib/erros';
import type { Json } from '@/integrations/supabase/types';
import type { TransacaoLida } from '@/shared/lib/ofx';
import { buscarTodas } from '@/shared/lib/paginacao';
import { rpcNova } from '@/shared/lib/rpcNovas';
import { tabelaNova, type TransacaoExterna } from '@/shared/lib/tabelasNovas';

type Linha = Record<string, unknown>;

/** Transação lida mais a categoria que o histórico sugeriu (já validada no catálogo do perfil). */
export type TransacaoParaEnviar = TransacaoLida & { categoriaSugerida?: string | null };

export interface ItemConfirmado {
  id: string;
  categoria: string;
  categoria_personalizada?: string | null;
  descricao?: string;
}

export interface ResultadoEnvio {
  /** Gravadas agora para revisão. */
  novas: number;
  /** Já existiam (mesmo extrato enviado antes, importadas ou ignoradas): nada foi duplicado. */
  repetidas: number;
  /** Com valor zero, que não podem ser lançadas. */
  zeradas: number;
}

/** Resumo do envio para o aviso ao usuário. */
export function textoDoEnvio(r: ResultadoEnvio): string {
  const partes = [`${r.novas} ${r.novas === 1 ? 'transação nova' : 'transações novas'} para revisar`];
  if (r.repetidas > 0) partes.push(`${r.repetidas} já ${r.repetidas === 1 ? 'enviada antes' : 'enviadas antes'} (ignorada${r.repetidas === 1 ? '' : 's'})`);
  if (r.zeradas > 0) partes.push(`${r.zeradas} com valor zero (ignorada${r.zeradas === 1 ? '' : 's'})`);
  return partes.join('; ');
}

const LOTE = 500;
const LOTE_IDS = 100; // ids em filtro `in` vão na URL

const deLinha = (l: Linha): TransacaoExterna => ({
  id: String(l.id),
  conta_id: String(l.conta_id),
  provedor: String(l.provedor),
  id_externo: String(l.id_externo),
  data: String(l.data),
  descricao: String(l.descricao),
  valor: Number(l.valor),
  status: l.status as TransacaoExterna['status'],
  categoria_sugerida: (l.categoria_sugerida as string | null) ?? null,
});

function dividir<T>(itens: readonly T[], tamanho: number): T[][] {
  const lotes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) lotes.push(itens.slice(i, i + tamanho));
  return lotes;
}

/** Pendentes de uma conta (`contaId`) ou do perfil inteiro (sem `contaId`), da data mais recente para a mais antiga. */
function usePendentesExternas(contaId: string | null, habilitado = true): UseQueryResult<TransacaoExterna[]> {
  const { currentDashboard } = useDashboard();
  const dashboardId = currentDashboard?.id;
  return useQuery({
    queryKey: ['transacoes_externas', dashboardId, 'pendentes', contaId ?? 'todas'],
    enabled: !!dashboardId && habilitado,
    queryFn: async () => {
      try {
        const linhas = await buscarTodas<Linha>((de, ate) => {
          let consulta = tabelaNova('transacoes_externas').select('*').eq('dashboard_id', dashboardId as string).eq('status', 'pendente');
          if (contaId) consulta = consulta.eq('conta_id', contaId);
          return consulta.order('data', { ascending: false }).order('id', { ascending: true }).range(de, ate);
        });
        return linhas.map(deLinha);
      } catch (erro) {
        // Front publicado antes da migração: não há o que revisar.
        if (ehTabelaAusente(erro)) return [];
        throw paraErro(erro);
      }
    },
  });
}

/** Todas as transações pendentes de revisão do perfil (para o aviso "N transações para revisar"). */
export function usePendentesDoPerfil(): UseQueryResult<TransacaoExterna[]> {
  return usePendentesExternas(null);
}

/** `carregarPendentes: false` para quem só envia/confirma e não mostra a lista (evita a consulta). */
export function useImportacao(contaId: string, carregarPendentes = true) {
  const { currentDashboard } = useDashboard();
  const queryClient = useQueryClient();
  const aposMutacao = useAposMutacao();
  const dashboardId = currentDashboard?.id;
  const pendentes = usePendentesExternas(contaId || null, carregarPendentes && !!contaId);
  const atualizarRevisao = () => queryClient.invalidateQueries({ queryKey: ['transacoes_externas', dashboardId] });

  const envio = useMutation({
    mutationFn: async ({ transacoes, provedor }: { transacoes: TransacaoParaEnviar[]; provedor: 'ofx' | 'csv' }): Promise<ResultadoEnvio> => {
      // O banco não aceita valor zero e preenche dono e perfil a partir da conta: só vão os campos abaixo.
      const validas = transacoes.filter((t) => t.valor !== 0);
      const zeradas = transacoes.length - validas.length;
      let novas = 0;
      for (const lote of dividir(validas, LOTE)) {
        const { data, error } = await tabelaNova('transacoes_externas')
          .upsert(
            lote.map((t) => ({
              conta_id: contaId, provedor, id_externo: t.idExterno, data: t.data, descricao: t.descricao,
              valor: t.valor, categoria_sugerida: t.categoriaSugerida ?? null,
            })),
            { onConflict: 'conta_id,provedor,id_externo', ignoreDuplicates: true },
          )
          .select('id'); // com ignoreDuplicates, só as linhas realmente gravadas voltam
        if (error) throw paraErro(error);
        novas += data?.length ?? 0;
      }
      return { novas, repetidas: validas.length - novas, zeradas };
    },
    onSuccess: atualizarRevisao,
  });

  const confirmacao = useMutation({
    mutationFn: async (itens: ItemConfirmado[]): Promise<number> => {
      const { data, error } = await rpcNova('confirmar_importacao', { p_itens: itens as unknown as Json });
      if (error) throw paraErro(error);
      return data ?? 0;
    },
    onSuccess: async () => { await Promise.all([atualizarRevisao(), aposMutacao()]); },
  });

  const ignorando = useMutation({
    mutationFn: async (ids: string[]): Promise<void> => {
      for (const lote of dividir(ids, LOTE_IDS)) {
        const { error } = await tabelaNova('transacoes_externas')
          .update({ status: 'ignorada' }).in('id', lote).eq('conta_id', contaId).eq('status', 'pendente');
        if (error) throw paraErro(error);
      }
    },
    onSuccess: atualizarRevisao,
  });

  return {
    pendentes,
    enviar: (transacoes: TransacaoParaEnviar[], provedor: 'ofx' | 'csv') => envio.mutateAsync({ transacoes, provedor }),
    confirmar: (itens: ItemConfirmado[]) => confirmacao.mutateAsync(itens),
    ignorar: (ids: string[]) => ignorando.mutateAsync(ids),
    ocupado: envio.isPending || confirmacao.isPending || ignorando.isPending,
  };
}
